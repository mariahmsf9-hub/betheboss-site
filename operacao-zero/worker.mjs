import {authorizationEmail} from './authorization-email.mjs';

const staging = 'https://hmpahntzlqtegfhqmgbq.supabase.co';
const production = 'https://geibmkgqhjrzuarfvlzu.supabase.co';
const centralFactorName = 'Central BETHEBOSS';
const centralTotp = item => item.factor_type==='totp' && item.friendly_name===centralFactorName;
const play = 'https://play.google.com/apps/testing/com.betheboss.app';
const emailPattern = /^[a-z0-9][a-z0-9._+%-]*@[a-z0-9.-]+\.[a-z]{2,}$/i;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const privateHeaders = {'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
const json = (body, status=200) => Response.json(body,{status,headers:privateHeaders});
const error = (status, message) => Object.assign(new Error(message),{status});
function sessionResponse(body,token,local) {
  const response=json(body);
  const secure=local ? '' : '; Secure';
  response.headers.set('Set-Cookie','btb_zero_session='+token+
    '; Path=/api/zero; HttpOnly; SameSite=Strict'+secure+(token ? '' : '; Max-Age=0'));
  return response;
}

function authFailureMessage(path,code) {
  switch(code) {
    case 'invalid_credentials':
      return 'E-mail ou senha do BETHEBOSS não conferem. Use os mesmos dados com que você entra no aplicativo.';
    case 'email_not_confirmed':
      return 'Confirme o e-mail da conta BETHEBOSS antes de acessar a Central.';
    case 'user_banned':
      return 'O acesso com esta conta está indisponível. Entre em contato com o suporte.';
    case 'mfa_verification_failed':
      return 'Código incorreto. Informe o código de seis dígitos exibido agora no seu aplicativo autenticador. Se o erro persistir, ative a data e a hora automáticas no celular e use a entrada mais recente do BETHEBOSS.';
    case 'mfa_challenge_expired':
      return 'O código expirou. Informe o novo código do autenticador e tente novamente.';
    case 'mfa_factor_not_found':
      return 'Esta configuração não está mais ativa. Entre novamente para usar o autenticador atual.';
    case 'session_not_found':
    case 'bad_jwt':
      return 'Sua verificação terminou. Recarregue a página e entre novamente.';
    case 'mfa_ip_address_mismatch':
      return 'Use a mesma conexão do início ao fim da verificação. Recarregue a página e entre novamente.';
    case 'mfa_factor_name_conflict':
    case 'too_many_enrolled_mfa_factors':
      return 'Já existe uma configuração pendente ou o limite de autenticadores foi atingido. Reabra a configuração da Central ou use seu autenticador cadastrado.';
    case 'insufficient_aal':
      return 'Confirme o código do seu autenticador já cadastrado para continuar.';
    default:
      return path.includes('/factors') ? 'A verificação em duas etapas está indisponível. Tente novamente em instantes.' :
        'O login da Central está indisponível. Tente novamente em instantes.';
  }
}

async function backend(env, path, body, bearer, method='POST') {
  const key = bearer ? env.BTB_ZERO_PUBLIC_KEY : env.BTB_ZERO_SERVER_KEY;
  if (!key) throw error(503,'Serviço ainda indisponível.');
  const response = await fetch(env.BTB_ZERO_URL + path, {
    method, headers:{apikey:key, ...(bearer || /^eyJ/.test(key) ? {Authorization:bearer || 'Bearer '+key} : {}),
      'Content-Type':'application/json'},
    body:method==='GET' ? undefined : JSON.stringify(body),
    signal:AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    if (response.status===409 && path.endsWith('/btb_zero_manage') && body?.p_action==='approve') {
      const details=await response.json().catch(()=>null);
      if (details?.message==='beta_021_full') throw error(409,'Não há vagas suficientes para aprovar esta seleção do Beta. Nenhuma solicitação do lote foi aprovada.');
    }
    const authPath = path.startsWith('/auth/v1/');
    const status = [400,401,403,429].includes(response.status) || (authPath && [404,422].includes(response.status)) ? response.status : 503;
    if (status===429) throw error(status,'Aguarde alguns minutos e tente novamente.');
    if (authPath) {
      const details=await response.json().catch(()=>null);
      const code=details?.error_code ?? details?.code;
      throw Object.assign(error(status,authFailureMessage(path,code)),{authCode:code});
    }
    throw error(status,
      status===403 ? 'Operação indisponível ou acesso não autorizado.' : 'Não foi possível concluir a operação.');
  }
  const payload = await response.text();
  return payload ? JSON.parse(payload) : null;
}
const rpc = (env,name,body,bearer) => backend(env,'/rest/v1/rpc/btb_zero_'+name,body,bearer);
const auth = (env,path,body,token,method) => backend(env,'/auth/v1/'+path,body,
  'Bearer '+(token || env.BTB_ZERO_PUBLIC_KEY),method);
const emailOf = data => String(data ?? '').trim().toLowerCase();
async function requestRecovery(env,data) {
  const email=emailOf(data.email);
  if (email.length>254 || !emailPattern.test(email)) throw error(400,'Informe um e-mail válido.');
  const unavailable='O serviço de recuperação está temporariamente indisponível. Tente novamente em instantes.';
  const site=env.BTB_ZERO_URL===production ? 'bethebossapp.com.br' : env.BTB_ZERO_HOST;
  const destination=encodeURIComponent('https://'+site+'/auth/recuperacao');
  try {
    await auth(env,'recover?redirect_to='+destination,{email});
  } catch (problem) {
    // Provider mail failures and per-address limits can depend on whether an account exists.
    if (!problem.status) throw error(503,unavailable);
  }
  return json({ok:true});
}

function instagramOf(data) {
  const username=typeof data==='string' ? data.trim().replace(/^@/,'') : '';
  return username.length<=30 && /^[a-z0-9_]+(?:\.[a-z0-9_]+)*$/i.test(username) ? username.toLowerCase() : null;
}

export function playCsv(existing, approved, newList) {
  if (typeof existing !== 'string' || existing.length>600000) throw error(400,'Lista inválida.');
  const before = existing.replace(/^\uFEFF/,'').split(/[\s,;]+/).filter(Boolean).map(emailOf);
  if (!before.length && newList !== true) throw error(400,'Cole a lista atual da Play ou confirme que a lista é nova.');
  const addresses = [...new Set([...before,...approved.map(emailOf)])].sort();
  if (!addresses.length || addresses.length>2000 || addresses.some(value=>value.length>254 || !emailPattern.test(value))) {
    throw error(400,'Use somente e-mails válidos. A lista aceita até 2.000 endereços.');
  }
  return addresses.join('\n')+'\n';
}

async function readBody(request,limit) {
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) throw error(415,'Formato inválido.');
  const reader = request.body?.getReader();
  if (!reader) throw error(400,'Dados ausentes.');
  const decoder = new TextDecoder();
  let text='', size=0;
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if (done) break;
      size+=value.byteLength;
      if (size>limit) throw error(413,'Dados acima do limite.');
      text+=decoder.decode(value,{stream:true});
    }
    const data=JSON.parse(text+decoder.decode());
    if (!data || Array.isArray(data) || typeof data!=='object') throw Error();
    return data;
  } catch (problem) {
    await reader.cancel();
    throw error(problem.status || 400,'Não foi possível ler os dados.');
  }
}

async function clientKey(request,env,local) {
  const ip = request.headers.get('CF-Connecting-IP') || (local ? 'preview' : '');
  if (!ip || !env.BTB_ZERO_RATE_SECRET) throw error(503,'Serviço ainda indisponível.');
  const encoder=new TextEncoder();
  const key=await crypto.subtle.importKey('raw',encoder.encode(env.BTB_ZERO_RATE_SECRET),
    {name:'HMAC',hash:'SHA-256'},false,['sign']);
  const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Bahia'}).format(new Date());
  const bytes=await crypto.subtle.sign('HMAC',key,encoder.encode(day+':'+ip));
  return Array.from(new Uint8Array(bytes), byte=>byte.toString(16).padStart(2,'0')).join('');
}

async function submit(request,env,local,data,kind) {
  if (!uuidPattern.test(data.session)) throw error(400,'Sessão inválida.');
  if (kind==='request') {
    if (data.website) return json({ok:true});
    const email=emailOf(data.email);
    const instagramInput=data.instagram ?? '';
    const instagram=typeof instagramInput==='string' && !instagramInput.trim() ? '' : instagramOf(instagramInput);
    const rawName=typeof data.full_name==='string' ? data.full_name : '';
    const fullName=rawName.trim().replace(/\s+/gu,' ');
    if (fullName.length<2 || fullName.length>120 || !/\p{L}/u.test(fullName) || /\p{C}/u.test(rawName)) {
      throw error(400,'Informe seu nome completo.');
    }
    if (instagram===null) throw error(400,'Deixe o Instagram em branco ou informe um usuário válido, sem colar o link do perfil.');
    if (!emailPattern.test(email) || email.length>254 ||
        data.adult!==true || data.privacy!==true) throw error(400,'Confira os campos e as confirmações.');
    if (local && !email.endsWith('@example.invalid')) throw error(400,'Na prévia, use um e-mail fictício @example.invalid.');
    const attribution={};
    if (data.marketing_consent===true && data.attribution && typeof data.attribution==='object') {
      for (const key of ['utm_source','utm_medium','utm_campaign','utm_content','utm_term']) {
        const value=data.attribution[key];
        if (typeof value==='string' && /^[A-Za-z0-9_.-]{1,96}$/.test(value)) attribution[key]=value;
      }
    }
    const registered=await rpc(env,'register_beta_021',{p_client:await clientKey(request,env,local),p_session:data.session,
      p_email:email,p_instagram:instagram,p_adult:true,p_privacy:true,p_attribution:attribution,p_full_name:fullName});
    if (registered?.closed===true) throw error(409,'Todas as vagas desta turma do Beta já foram preenchidas.');
    if (!registered?.accepted) throw error(429,'Limite temporário. Tente mais tarde.');
    return json({ok:true,created:registered.created===true});
  }
  if (!await rpc(env,'public',{p_kind:kind,p_client:await clientKey(request,env,local),
    p_session:data.session})) throw error(429,'Limite temporário. Tente mais tarde.');
  return json({ok:true});
}

function isFirstFactorSession(token) {
  try {
    const claims=JSON.parse(atob(token.split('.')[1].replaceAll('-','+').replaceAll('_','/')));
    return claims.aal==='aal1';
  } catch { return false; }
}

async function operatorAuth(env,action,data,bearer,local) {
  if (action==='login') {
    if (!emailPattern.test(emailOf(data.email)) || typeof data.password!=='string' || data.password.length>200) {
      throw error(400,'Confira suas credenciais.');
    }
    const session=await auth(env,'token?grant_type=password',{email:emailOf(data.email),password:data.password});
    if (!await rpc(env,'admin_identity',{},'Bearer '+session.access_token)) {
      throw error(403,'Conta sem acesso administrativo.');
    }
    const factors=(await auth(env,'user',undefined,session.access_token,'GET')).factors ?? [];
    return sessionResponse({
      factor:factors.find(item=>item.factor_type==='totp' && item.status==='verified')?.id ?? null,
      pending:factors.some(item=>centralTotp(item) && item.status==='unverified'),
    },session.access_token,local);
  }
  if (!await rpc(env,'admin_identity',{},bearer)) throw error(403,'Conta sem acesso administrativo.');
  if (action==='enroll' || action==='restart') {
    const token=bearer.slice(7);
    if (!isFirstFactorSession(token)) throw error(403,'Entre novamente para iniciar a configuração.');
    const {factors=[]}=await auth(env,'user',undefined,token,'GET');
    if (factors.some(item=>item.status==='verified')) {
      throw error(409,'Já existe um autenticador verificado. Entre novamente e use o código dele.');
    }
    const pending=factors.find(item=>centralTotp(item) && item.status==='unverified');
    if (pending && action!=='restart') {
      throw error(409,'Há uma configuração pendente. Selecione Reiniciar configuração para gerar uma nova chave.');
    }
    if (pending) {
      try {
        // Supabase also refuses to remove a verified factor from this AAL1 session.
        await auth(env,'factors/'+pending.id,{},token,'DELETE');
      } catch (problem) {
        if (problem.authCode!=='mfa_factor_not_found') throw problem;
      }
    }
    const factor=await auth(env,'factors',{factor_type:'totp',friendly_name:centralFactorName,issuer:'BETHEBOSS'},token);
    return json({factor:factor.id,secret:factor.totp.secret,qr:factor.totp.qr_code});
  }
  if (action==='verify' && uuidPattern.test(data.factor) && /^\d{6}$/.test(data.code)) {
    const route='factors/'+data.factor;
    const challenge=await auth(env,route+'/challenge',{},bearer.slice(7));
    const verified=await auth(env,route+'/verify',{challenge_id:challenge.id,code:data.code},bearer.slice(7));
    return sessionResponse({ok:true},verified.access_token,local);
  }
  throw error(400,'Confira a verificação.');
}

async function sendAuthorization(env,bearer,id,local) {
  if (local || !env.BTB_ZERO_RESEND_KEY || !env.BTB_ZERO_RESEND_FROM) {
    throw error(503,'Envio de e-mails indisponível neste ambiente.');
  }
  if (!uuidPattern.test(id)) throw error(400,'Seleção inválida.');
  const {email}=await rpc(env,'manage',{p_action:'mail',p_ids:[id]},bearer);
  const sent=await fetch('https://api.resend.com/emails',{
    method:'POST',headers:{Authorization:'Bearer '+env.BTB_ZERO_RESEND_KEY,'Content-Type':'application/json',
      'Idempotency-Key':'betheboss-operacao-zero/'+id},
    body:JSON.stringify({from:env.BTB_ZERO_RESEND_FROM,to:[email],...authorizationEmail(play)}),
    signal:AbortSignal.timeout(10000),
  });
  if (!sent.ok) throw error(503,'Envio não confirmado pelo provedor. Tente novamente.');
  const receipt=await sent.json();
  if (!receipt.id) throw error(503,'Envio não confirmado pelo provedor.');
  await rpc(env,'mail_done',{p_id:id,p_receipt:receipt.id});
  return json({ok:true});
}

export async function handleZero(request,env,url) {
  try {
    const local=url.hostname==='127.0.0.1' && env.BTB_ZERO_URL===staging;
    const hosted=url.protocol==='https:' && url.hostname===env.BTB_ZERO_HOST
      && (env.BTB_ZERO_URL===staging || (env.BTB_ZERO_URL===production && url.hostname==='bethebossapp.com.br'));
    const route=url.pathname.slice('/api/zero/'.length);
    const publicRoute=['request','visit','play'].includes(route);
    const enabled=env.BTB_ZERO_ENABLED==='true' ||
      (env.BTB_ZERO_ENABLED==='admin' && !publicRoute && route!=='config');
    if (!enabled || (!local&&!hosted) || !env.BTB_ZERO_PUBLIC_KEY) {
      throw error(503,'Central ainda indisponível.');
    }
    if (route==='config' && request.method==='GET') {
      const open=await rpc(env,'beta_021_open',{});
      return json({preview:local,open:open===true});
    }
    if (request.method!=='POST' || request.headers.get('Origin')!==url.origin) throw error(403,'Origem não autorizada.');
    const data=await readBody(request,route==='export' ? 650000 : publicRoute ? 4096 : 16384);
    if (publicRoute) return await submit(request,env,local,data,route);
    const cookie=request.headers.get('Cookie')?.match(/(?:^|;\s*)btb_zero_session=([A-Za-z0-9._-]+)/)?.[1];
    const bearer=cookie ? 'Bearer '+cookie : '';
    if (route==='auth/logout') return sessionResponse({ok:true},'',local);
    if (route==='auth/recover') return await requestRecovery(env,data);
    if (route==='auth/login') return await operatorAuth(env,'login',data,bearer,local);
    if (!/^Bearer [A-Za-z0-9._-]+$/.test(bearer)) throw error(401,'Entre para continuar.');
    if (route.startsWith('auth/')) return await operatorAuth(env,route.slice(5),data,bearer,local);
    if (route==='overview') {
      const overview=await rpc(env,'overview',{p_period:data.period,p_before:data.before||null},bearer);
      const ids=overview.applications.map(item=>item.id);
      const names=ids.length ? await rpc(env,'beta_021_names',{p_ids:ids},bearer) : {};
      for (const item of overview.applications) item.full_name=names[item.id] ?? null;
      try {
        const tracking=await rpc(env,'campaigns',{p_period:data.period,p_ids:ids},bearer);
        for (const item of overview.applications) item.attribution=tracking.attribution[item.id] ?? null;
        overview.campaigns=tracking.campaigns;
      } catch { overview.campaigns=null; }
      return json(overview);
    }
    if (route==='intelligence') {
      return json(await rpc(env,'intelligence',{p_period:data.period,p_before:data.before?.created_at ?? null,
        p_before_id:data.before?.id ?? null,p_filter:data.filter ?? 'all'},bearer));
    }
    if (route==='intelligence/campaign') {
      await rpc(env,'save_campaign',{p_mapping:data},bearer);
      return json({ok:true});
    }
    if (route==='intelligence/classification') {
      await rpc(env,'set_commercial_label',{p_email:emailOf(data.email),p_label:data.label},bearer);
      return json({ok:true});
    }
    if (route==='intelligence/delivery') {
      if (!uuidPattern.test(data.id)) throw error(400,'Seleção inválida.');
      const receipt=await rpc(env,'invite_receipt',{p_id:data.id},bearer);
      if (!uuidPattern.test(receipt) || !env.BTB_ZERO_RESEND_KEY) return json({status:null});
      try {
        const delivery=await fetch('https://api.resend.com/emails/'+receipt,{
          headers:{Authorization:'Bearer '+env.BTB_ZERO_RESEND_KEY},signal:AbortSignal.timeout(6000),
        });
        if (!delivery.ok) return json({status:null});
        const result=await delivery.json();
        const visible=['delivered','sent','queued','delivery_delayed','bounced','failed','complained'];
        return json({status:visible.includes(result.last_event) ? result.last_event : null,
          at:typeof result.last_event_at==='string' && Number.isFinite(Date.parse(result.last_event_at))
            ? result.last_event_at : null});
      } catch { return json({status:null}); }
    }
    if (route==='send') return await sendAuthorization(env,bearer,data.id,local);
    if (route==='export') {
      const addresses=await rpc(env,'manage',{p_action:'export'},bearer);
      return new Response(playCsv(data.existing,addresses,data.newList),{headers:{...privateHeaders,
        'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="betheboss-play-testadores.csv"'}});
    }
    if (route==='manage' && ['approve','play','manual'].includes(data.action)) {
      const instagram=instagramOf(data.instagram);
      if (data.action==='manual' && String(data.instagram ?? '').trim() && !instagram) {
        throw error(400,'Informe um usuário válido do Instagram ou deixe o campo em branco.');
      }
      return json(await rpc(env,'manage',{p_action:data.action,p_ids:data.ids||[],
        p_email:emailOf(data.email),p_instagram:instagram ?? ''},bearer));
    }
    throw error(404,'Operação indisponível.');
  } catch (problem) {
    return json({error:problem.status ? problem.message : 'Serviço temporariamente indisponível.'},problem.status || 503);
  }
}

export async function runZeroRetention(env) {
  if (env.BTB_ZERO_HOST==='bethebossapp.com.br' && env.BTB_ZERO_URL===production) {
    await rpc(env,'expire',{});
  }
}
