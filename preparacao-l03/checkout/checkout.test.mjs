import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {createSandboxHandler, minorUnits, validSignature, verifiedReceipt} from './mercado-pago.mjs';
import {inspectPrepaidPurchase} from './google-play.mjs';
import {updateStatus} from './release-manifest.mjs';

const id = '1234567';
const collector = '12345';
const orderId = 'a12a1111-2222-4333-8444-555555555555';
const requestId = 'request-test';
const secret = 'synthetic-test';
const makeSignature = (time, paymentId = id) =>
  `ts=${time},v1=${createHmac('sha256', secret)
    .update(`id:${paymentId};request-id:${requestId};ts:${time};`).digest('hex')}`;
const payment = {
  id, collector_id:collector, external_reference:orderId, live_mode:false,
  metadata:{btb_offer:'operacional_anual'}, status:'approved',
  transaction_amount:49.90, currency_id:'BRL', date_created:'2026-12-04T10:00:00Z',
  date_last_updated:'2026-12-04T10:00:05Z',
};

test('checks HMAC, notification ID, and freshness', async () => {
  const now = Date.now();
  const fields = {id, secret, requestId, now, signature:makeSignature(now)};
  assert.equal(await validSignature(fields), true);
  assert.equal(await validSignature({...fields,id:'1111111'}), false);
  assert.equal(await validSignature({...fields,signature:makeSignature(now-660_000)}), false);
});

test('maps official payment statuses and rejects spoofed attributes', () => {
  assert.equal(minorUnits(49.901), null);
  assert.equal(verifiedReceipt(payment,id,collector).p_amount_cents,4990);
  for (const [status,state] of [['pending','pending'],['rejected','declined'],
    ['charged_back','revoked'],['refunded','revoked']]) {
    assert.equal(verifiedReceipt({...payment,status},id,collector).p_state,state);
  }
  for (const fields of [{live_mode:true},{currency_id:'USD'},{metadata:{}},{collector_id:'22222'}]) {
    assert.equal(verifiedReceipt({...payment,...fields},id,collector),null);
  }
});

test('webhook consultant uses authoritative response and retries on API failure', async () => {
  const env = {
    SUPABASE_URL:'https://hmpahntzlqtegfhqmgbq.supabase.co', BTB_COMMERCIAL_ENV:'homologacao',
    MP_ACCESS_TOKEN:'TEST-synthetic', MP_WEBHOOK_SECRET:secret, MP_COLLECTOR_ID:collector,
    SUPABASE_PUBLISHABLE_KEY:'synthetic', SUPABASE_SERVICE_KEY:'sb_secret_synthetic',
  };
  const req = (signature = makeSignature(Date.now())) => new Request(
    'https://example.test/api/l03/webhooks/mercado-pago?data.id='+id,{
      method:'POST', headers:{'x-signature':signature,'x-request-id':requestId},
      body:JSON.stringify({type:'payment',data:{id},status:'rejected'}),
    });
  let received;
  const handler = createSandboxHandler(async (url, options) => {
    if (url === 'https://api.mercadopago.com/v1/payments/'+id) return Response.json(payment);
    assert.equal(url,env.SUPABASE_URL+'/rest/v1/rpc/commercial_apply_receipt');
    received=JSON.parse(options.body);
    return Response.json({});
  });
  assert.equal((await handler(req('invalid'),env)).status,401);
  assert.equal(received,undefined);
  assert.equal((await handler(req(),env)).status,200);
  assert.equal(received.p_state,'approved');
  assert.equal((await createSandboxHandler(async () => new Response('',{status:502}))(req(),env)).status,503);
  assert.equal((await handler(req(),{...env,BTB_COMMERCIAL_ENV:'producao'})).status,503);
});

test('Google contract rejects foreign tokens, wrong base plans and auto-renewing plans', () => {
  const purchase = {
    subscription:{
      testPurchase:{}, externalAccountIdentifiers:{obfuscatedExternalAccountId:'bound-to-account'},
      subscriptionState:'SUBSCRIPTION_STATE_ACTIVE', startTime:'2026-12-04T11:00:00Z',
      acknowledgementState:'ACKNOWLEDGEMENT_STATE_PENDING',
      lineItems:[{productId:'pass', offerDetails:{basePlanId:'annual-prepaid'},
        latestSuccessfulOrderId:'GPA.synthetic', prepaidPlan:{}, expiryTime:'2027-12-04T11:00:00Z'}],
    },
    order:{orderId:'GPA.synthetic', total:{currencyCode:'BRL',units:'49',nanos:900_000_000}},
    product:'pass',basePlan:'annual-prepaid',accountBinding:'bound-to-account',
    testEnvironment:true, now:Date.parse('2026-12-04T12:00:00Z'),
  };
  assert.equal(inspectPrepaidPurchase(purchase).amount,4990);
  assert.equal(inspectPrepaidPurchase(purchase).acknowledge,true);
  assert.equal(inspectPrepaidPurchase({...purchase,accountBinding:'another'}),null);
  assert.equal(inspectPrepaidPurchase({...purchase,basePlan:'wrong-plan'}),null);
  assert.equal(inspectPrepaidPurchase({...purchase,testEnvironment:false}),null);
  assert.equal(inspectPrepaidPurchase({...purchase,now:Date.parse('2028-01-01')}).state,'expired');
  purchase.subscription.lineItems[0].autoRenewingPlan={};
  assert.equal(inspectPrepaidPurchase(purchase),null);
});

test('direct manifest refuses rollback, Play, non-official origin and foreign signer', () => {
  const signer='b'.repeat(64);
  const device={channel:'direct',current:2008,pinnedSigner:signer};
  const release={
    package_name:'com.mycompany.betheboss', channel:'direct',
    version_code:2010, min_supported:2009, signer_sha256:signer,
    sha256:'a'.repeat(64), notes:'Atualização operacional',
    download_url:'https://betheboss-site.murilomcf.workers.dev/downloads/app/2010.apk',
  };
  assert.equal(updateStatus(release,device).required,true);
  assert.equal(updateStatus(release,{...device,current:2009}).required,false);
  assert.equal(updateStatus(release,{...device,current:2011}),null);
  assert.equal(updateStatus(release,{...device,channel:'play'}),null);
  assert.equal(updateStatus({...release,download_url:release.download_url.replace('.dev/','.dev.example.org/')},device),null);
  assert.equal(updateStatus({...release,signer_sha256:'c'.repeat(64)},device),null);
});
