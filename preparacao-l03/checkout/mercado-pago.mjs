const HOMOLOGATION = 'https://hmpahntzlqtegfhqmgbq.supabase.co';
const OFFER = 'operacional_anual';
const MP = 'https://api.mercadopago.com';
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const encoder = new TextEncoder();

export function minorUnits(amount) {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) return null;
  const scaled = amount * 100;
  const integer = Math.round(scaled);
  return Math.abs(scaled - integer) < 1e-6 && Number.isSafeInteger(integer) ? integer : null;
}

export async function validSignature({ id, requestId, signature, secret, now }) {
  const parts = (signature ?? '').split(',').map(part => part.trim().split('='));
  if (parts.length !== 2 || new Set(parts.map(([key]) => key)).size !== 2) return false;
  const values = Object.fromEntries(parts);
  const ts = values.ts;
  if (!secret || !/^\d{6,40}$/.test(id ?? '') || !/^[A-Za-z0-9_.-]{8,128}$/.test(requestId ?? '')
      || !/^\d{10,13}$/.test(ts ?? '') || !/^[a-f0-9]{64}$/i.test(values.v1 ?? '')) return false;
  const epoch = ts.length === 13 ? Number(ts) : Number(ts) * 1000;
  if (!Number.isSafeInteger(epoch) || Math.abs(now - epoch) > 10 * 60 * 1000) return false;
  const manifest = 'id:' + id + ';request-id:' + requestId + ';ts:' + ts + ';';
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC', hash:'SHA-256'}, false, ['verify']);
  const signed = Uint8Array.from(values.v1.match(/../g), octet => Number.parseInt(octet, 16));
  return crypto.subtle.verify('HMAC', key, signed, encoder.encode(manifest));
}

export function verifiedReceipt(data, notifiedId, collector) {
  if (String(data?.id) !== notifiedId || String(data?.collector_id) !== collector ||
      data?.live_mode !== false || !UUID.test(data?.external_reference ?? '')) return null;
  const item = data.additional_info?.items;
  const metadataMatches = data.metadata?.btb_offer === OFFER;
  if (!metadataMatches && !(Array.isArray(item) && item.length === 1 &&
      item[0].id === OFFER && Number(item[0].quantity) === 1)) return null;
  const states = {
    approved: 'approved', pending: 'pending', in_process: 'pending', authorized: 'pending',
    rejected: 'declined', cancelled: 'declined', refunded: 'revoked', charged_back: 'revoked',
  };
  const state = Object.hasOwn(states, data.status) ? states[data.status] : null;
  const amount = minorUnits(data.transaction_amount);
  if (!state || amount === null || data.currency_id !== 'BRL' ||
      !Number.isFinite(Date.parse(data.date_created)) || !Number.isFinite(Date.parse(data.date_last_updated))) return null;
  return {
    p_order:data.external_reference, p_provider:'mercado_pago', p_reference:notifiedId,
    p_state:state, p_amount_cents:amount, p_currency:'BRL',
    p_purchased_at:data.date_created, p_provider_updated_at:data.date_last_updated,
  };
}

function response(status, data) {
  return Response.json(data, {status,headers:{'Cache-Control':'no-store'}});
}

function canUseSandbox(env) {
  return env.SUPABASE_URL === HOMOLOGATION && env.BTB_COMMERCIAL_ENV === 'homologacao' &&
    typeof env.MP_ACCESS_TOKEN === 'string' && env.MP_ACCESS_TOKEN.startsWith('TEST-') &&
    /^\d{5,20}$/.test(env.MP_COLLECTOR_ID ?? '') && !!env.MP_WEBHOOK_SECRET
    && !!env.SUPABASE_PUBLISHABLE_KEY && !!env.SUPABASE_SERVICE_KEY;
}

async function jsonRequest(fetcher, url, { bearer, key, body } = {}) {
  const headers = {'Accept':'application/json'};
  if (bearer) headers.Authorization = 'Bearer ' + bearer;
  if (key) headers.apikey = key;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const result = await fetcher(url, {
    method: body === undefined ? 'GET' : 'POST', headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect:'error',
  });
  if (!result.ok) throw new Error('upstream request failed');
  return result.json();
}

export function createSandboxHandler(fetcher = fetch) {
  return async (request, env) => {
    if (!canUseSandbox(env)) return response(503,{error:'checkout_unavailable'});
    const url = new URL(request.url);
    if (request.method !== 'POST') return response(405,{error:'method_not_allowed'});
    try {
      if (url.pathname === '/api/l03/checkout/mercado-pago') {
        const bearer = /^Bearer ([A-Za-z0-9_.-]+)$/.exec(request.headers.get('authorization') ?? '')?.[1];
        if (!bearer) return response(401,{error:'login_required'});
        const requestId = request.headers.get('idempotency-key');
        if (!UUID.test(requestId ?? '')) return response(400,{error:'invalid_request'});
        let user;
        try {
          user=await jsonRequest(fetcher,HOMOLOGATION+'/auth/v1/user',{bearer,key:env.SUPABASE_PUBLISHABLE_KEY});
        } catch {
          return response(401,{error:'login_required'});
        }
        if (!user?.id || !user.email_confirmed_at) return response(403,{error:'verified_email_required'});
        const order=await jsonRequest(fetcher,HOMOLOGATION+'/rest/v1/rpc/commercial_create_order',{
          bearer,key:env.SUPABASE_PUBLISHABLE_KEY,body:{p_provider:'mercado_pago',p_request:requestId},
        });
        if (order?.status!=='pending' || order.offer!==OFFER || !UUID.test(order.order_id ?? '') ||
          !Number.isInteger(order.amount_cents) || order.amount_cents<1 || order.currency!=='BRL') {
          return response(409,{error:'checkout_unavailable'});
        }
        const origin=new URL(env.BTB_SANDBOX_ORIGIN ?? 'https://invalid.invalid');
        if (origin.protocol!=='https:' || origin.origin!==url.origin ||
            origin.hostname==='betheboss-site.murilomcf.workers.dev') return response(503,{error:'sandbox_origin_unavailable'});
        const returnUrl=origin.origin+'/compra/retorno';
        const preference=await jsonRequest(fetcher,MP+'/checkout/preferences',{
          bearer:env.MP_ACCESS_TOKEN,
          body:{
            items:[{id:OFFER,title:'Passe Operacional Anual BETHEBOSS',quantity:1,
              unit_price:order.amount_cents/100,currency_id:'BRL'}],
            external_reference:order.order_id, metadata:{btb_offer:OFFER},
            notification_url:origin.origin+'/api/l03/webhooks/mercado-pago',
            back_urls:{success:returnUrl,pending:returnUrl,failure:returnUrl},
            payment_methods:{installments:12},
          },
        });
        const checkout=new URL(preference?.sandbox_init_point ?? 'https://invalid.invalid');
        if (checkout.protocol!=='https:' || !/^sandbox\.mercadopago\.com(?:\.br)?$/.test(checkout.hostname)) {
          return response(503,{error:'sandbox_checkout_unavailable'});
        }
        return response(200,{checkout_url:checkout.href,order_id:order.order_id});
      }
      if (url.pathname === '/api/l03/webhooks/mercado-pago') {
        const id=url.searchParams.get('data.id');
        const ok=await validSignature({id,requestId:request.headers.get('x-request-id'),
          signature:request.headers.get('x-signature'),secret:env.MP_WEBHOOK_SECRET,now:Date.now()});
        if (!ok) return response(401,{error:'invalid_signature'});
        const event=await request.json();
        if (event?.type!=='payment' || String(event?.data?.id)!==id) return response(400,{error:'unsupported_event'});
        const payment=await jsonRequest(fetcher,MP+'/v1/payments/'+id,{bearer:env.MP_ACCESS_TOKEN});
        const receipt=verifiedReceipt(payment,id,env.MP_COLLECTOR_ID);
        if (!receipt) return response(422,{error:'unverified_payment'});
        const service=env.SUPABASE_SERVICE_KEY;
        await jsonRequest(fetcher,HOMOLOGATION+'/rest/v1/rpc/commercial_apply_receipt',{
          key:service,bearer:service.startsWith('sb_secret_')?undefined:service,body:receipt,
        });
        return response(200,{acknowledged:true});
      }
      return response(404,{error:'not_found'});
    } catch {
      // Retryable status and no upstream payloads, user data or credentials in logs.
      return response(503,{error:'retry_later'});
    }
  };
}
export default {fetch:createSandboxHandler()};
