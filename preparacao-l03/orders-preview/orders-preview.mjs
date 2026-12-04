const HOMOLOG = 'https://hmpahntzlqtegfhqmgbq.supabase.co';
const PUBLIC_SITE = 'https://betheboss-site.murilomcf.workers.dev';
const ORDER = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const CHECKOUT = /^https:\/\/www\.mercadopago\.com\.br\/checkout\/v1\/redirect\?order_id=ORDTST[0-9A-Z]{20,40}$/;
const PAYMENT = new Set(['pending', 'approved', 'declined', 'revoked']);
const PASS = new Set(['scheduled', 'active', 'expired', 'revoked']);

function reply(status, body) {
  return Response.json(body, {
    status,
    headers: {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'},
  });
}

// Install only in an authenticated preview Worker. Checkout remains disabled
// until both this Worker and the homologation backend are explicitly enabled.
export function createOrdersPreview(fetcher = fetch) {
  return async (request, env) => {
    const url = new URL(request.url);
    const create = url.pathname === '/api/l03/checkout/orders';
    const status = url.pathname === '/api/l03/checkout/status';
    const config = url.pathname === '/api/l03/checkout/preview-config';
    if (!create && !status && !config) return reply(404, {status: 'not_found'});
    if (env.BTB_CHECKOUT_PREVIEW !== 'true' || url.protocol !== 'https:' ||
        url.origin === PUBLIC_SITE || url.origin !== env.BTB_CHECKOUT_PREVIEW_ORIGIN ||
        !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(env.SUPABASE_PUBLISHABLE_KEY ?? '')) return reply(404, {status: 'not_found'});
    if (config && request.method === 'GET') {
      return reply(200, {project: HOMOLOG, publishableKey: env.SUPABASE_PUBLISHABLE_KEY});
    }
    if (request.method !== 'POST') return reply(405, {status: 'method_not_allowed'});
    if (request.headers.get('origin') !== url.origin) return reply(403, {status: 'invalid_origin'});
    const authorization = request.headers.get('authorization');
    if (!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(authorization ?? '')) {
      return reply(401, {status: 'login_required'});
    }
    const headers = {
      authorization, apikey: env.SUPABASE_PUBLISHABLE_KEY,
      'content-type': 'application/json', accept: 'application/json',
    };
    if (create) {
      const key = request.headers.get('idempotency-key');
      if (!ORDER.test(key ?? '')) return reply(400, {status: 'invalid_idempotency_key'});
      headers['idempotency-key'] = key;
    }
    try {
      const path = create ? '/functions/v1/btb-mercado-pago/orders' :
        '/rest/v1/rpc/commercial_access_status';
      const result = await fetcher(HOMOLOG + path, {
        headers, method: 'POST', body: '{}', redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });
      if (result.status === 401) return reply(401, {status: 'login_required'});
      if (result.status === 403) return reply(403, {status: 'verified_email_required'});
      if (!result.ok) return reply(503, {status: 'checkout_unavailable'});
      const data = await result.json();
      if (create) {
        if (data?.status !== 'pending' || !ORDER.test(data.order_id ?? '') ||
            !CHECKOUT.test(data.checkout_url ?? '')) return reply(502, {status: 'unexpected_checkout'});
        return reply(200, {status: 'pending', order_id: data.order_id, checkout_url: data.checkout_url});
      }
      return reply(200, {
        payment: PAYMENT.has(data?.last_payment?.state) ? data.last_payment.state : null,
        pass: PASS.has(data?.pass?.state) ? data.pass.state : null,
        expiresAt: typeof data?.pass?.expires_at === 'string' ? data.pass.expires_at : null,
      });
    } catch {
      return reply(503, {status: 'checkout_unavailable'});
    }
  };
}

export default {fetch: createOrdersPreview()};
