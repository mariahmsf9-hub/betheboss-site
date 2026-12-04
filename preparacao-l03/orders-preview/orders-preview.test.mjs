import test from 'node:test';
import assert from 'node:assert/strict';
import {createOrdersPreview} from './orders-preview.mjs';

const preview = 'https://beta-checkout.example.test';
const key = 'a12a1111-2222-4333-8444-555555555555';
const env = {BTB_CHECKOUT_PREVIEW: 'true', BTB_CHECKOUT_PREVIEW_ORIGIN: preview, SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test'};
const checkout = 'https://www.mercadopago.com.br/checkout/v1/redirect?order_id=ORDTST01KS5AJ6HTK2HRQ3XJ3C2JCKP9';

function request(path, {base = preview, origin = base, authorization = 'Bearer fake.test.jwt', idempotency = key} = {}) {
  return new Request(base + '/api/l03/checkout/' + path, {
    method: 'POST',
    headers: {origin, authorization, 'idempotency-key': idempotency},
  });
}

test('preview stays off on the published site and rejects cross-origin and missing user sessions', async () => {
  const handler = createOrdersPreview(async () => assert.fail('unexpected upstream call'));
  const published = 'https://betheboss-site.murilomcf.workers.dev';
  assert.equal((await handler(request('orders', {base: published}), {...env, BTB_CHECKOUT_PREVIEW_ORIGIN: published})).status, 404);
  assert.equal((await handler(request('orders'), {...env, BTB_CHECKOUT_PREVIEW: 'false'})).status, 404);
  assert.equal((await handler(request('orders', {origin: 'https://untrusted.invalid'}), env)).status, 403);
  assert.equal((await handler(request('orders', {authorization: ''}), env)).status, 401);
  assert.equal((await handler(request('orders', {idempotency: ''}), env)).status, 400);
});

test('forwards only a session and stable attempt key, and accepts only a test checkout', async () => {
  for (const candidate of [checkout, checkout.replace('ORDTST', 'ORD')]) {
    const handler = createOrdersPreview(async (url, options) => {
      assert.equal(url, 'https://hmpahntzlqtegfhqmgbq.supabase.co/functions/v1/btb-mercado-pago/orders');
      assert.equal(options.headers['idempotency-key'], key);
      assert.equal(options.headers.authorization, 'Bearer fake.test.jwt');
      assert.equal(options.body, '{}');
      return Response.json({status: 'pending', order_id: key, checkout_url: candidate});
    });
    assert.equal((await handler(request('orders'), env)).status, candidate === checkout ? 200 : 502);
  }
});

test('return flow reads only Supabase account status, regardless of forged query parameters', async () => {
  const handler = createOrdersPreview(async (url, options) => {
    assert.match(url, /\/rpc\/commercial_access_status$/);
    assert.equal(options.body, '{}');
    return Response.json({last_payment: {state: 'pending'}, pass: {state: 'active', kind: 'founder'}, internal: 'omit'});
  });
  const response = await handler(request('status?payment=approved&grant=true'), env);
  assert.deepEqual(await response.json(), {payment: 'pending', pass: 'active', expiresAt: null});
});

test('preview configuration exposes only the publishable sandbox key', async () => {
  const handler = createOrdersPreview(async () => assert.fail('unexpected upstream call'));
  const req = new Request(preview + '/api/l03/checkout/preview-config');
  const result = await handler(req, {...env, SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test'});
  assert.deepEqual(await result.json(), {
    project:'https://hmpahntzlqtegfhqmgbq.supabase.co', publishableKey:'sb_publishable_test',
  });
  assert.equal((await handler(req, {...env, SUPABASE_PUBLISHABLE_KEY: 'sb_secret_test'})).status, 404);
});
