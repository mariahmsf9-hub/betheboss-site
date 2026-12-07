import assert from 'node:assert/strict';
import test from 'node:test';
import {handleZero,runZeroRetention} from './worker.mjs';
import siteWorker from '../site-worker.mjs';

const host='https://bethebossapp.com.br';
const env={
  BTB_ZERO_ENABLED:'true',
  BTB_ZERO_HOST:'bethebossapp.com.br',
  BTB_ZERO_URL:'https://geibmkgqhjrzuarfvlzu.supabase.co',
  BTB_ZERO_PUBLIC_KEY:'public-fixture',
  BTB_ZERO_SERVER_KEY:'server-fixture',
  BTB_ZERO_RATE_SECRET:'rate-fixture',
  BTB_ZERO_RESEND_KEY:'resend-fixture',
  BTB_ZERO_RESEND_FROM:'BETHEBOSS <from@example.invalid>',
};
const id='10000000-2000-4000-8000-000000000001';
const application={session:id,email:'synthetic@example.invalid',instagram:'tester.demo',full_name:'Operador Sintetico',adult:true,privacy:true};
function post(path,data,{origin=host,cookie=''}={}) {
  const url=new URL('/api/zero/'+path,host);
  return handleZero(new Request(url,{method:'POST',headers:{Origin:origin,Cookie:cookie,
    'CF-Connecting-IP':'192.0.2.7','Content-Type':'application/json'},body:JSON.stringify(data)}),env,url);
}

test('hosted form works without a challenge and keeps origin, server validation and rate limits',async t=>{
  const intercepted=t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.match(url,/\/rest\/v1\/rpc\/btb_zero_register_beta_021$/);
    const data=JSON.parse(options.body);
    assert.equal(data.p_email,application.email);
    assert.equal(data.p_instagram,intercepted.mock.callCount()===0 ? 'tester.demo' : '');
    assert.match(data.p_client,/^[0-9a-f]{64}$/);
    const accepted=intercepted.mock.callCount()<2;
    return Response.json({accepted,created:accepted});
  });
  const registered=await post('request',{...application,instagram:'  @Tester.DEMO  '});
  assert.equal(registered.status,200);
  assert.equal((await registered.json()).created,true);
  const {instagram:ignored,...withoutInstagram}=application;
  assert.equal((await post('request',withoutInstagram)).status,200);
  for (const instagram of ['..', 'tester..demo', 'demo.', '@@demo', 'https://instagram.com/demo', 'a'.repeat(31)]) {
    assert.equal((await post('request',{...application,instagram})).status,400);
  }
  assert.equal((await post('request',withoutInstagram)).status,429);
  assert.equal((await post('request',{...application,adult:false})).status,400);
  assert.equal((await post('request',application,{origin:'https://example.invalid'})).status,403);
  assert.equal((await post('request',{...application,ignored:'x'.repeat(4200)})).status,413);
  assert.equal((await post('request',{...application,website:'robot'})).status,200);
  assert.equal(intercepted.mock.callCount(),3);
});

test('authorization email is sent only after database approval and records a provider receipt',async t=>{
  let approved=false;
  const calls=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    const body=JSON.parse(options.body);
    calls.push(url);
    if(url.endsWith('/btb_zero_manage')){
      assert.equal(body.p_action,'mail');
      assert.deepEqual(body.p_ids,[id]);
      return approved ? Response.json({email:application.email}) : Response.json({}, {status:403});
    }
    if(url==='https://api.resend.com/emails'){
      assert.deepEqual(body.to,[application.email]);
      assert.equal(options.headers['Idempotency-Key'],'betheboss-operacao-zero/'+id);
      assert.match(body.text,/https:\/\/play\.google\.com\/apps\/testing\/com\.betheboss\.app/);
      assert.equal(body.subject,'BETHEBOSS — Seu alistamento foi autorizado!');
      assert.match(body.html,/href="https:\/\/play\.google\.com\/apps\/testing\/com\.betheboss\.app"/);
      assert.doesNotMatch(body.html,/>https:\/\/play\.google\.com/);
      assert.match(body.html,/comercial-media\/logo-oficial\.png/);
      for (const content of [body.html,body.text]) {
        assert.match(content,/acesso antecipado ao BETHEBOSS pelo teste fechado da Google Play\./);
        assert.match(content,/Realize seu cadastro utilizando o e-mail autorizado\./);
        assert.match(content,/Sua evolução começa agora\./);
        assert.doesNotMatch(content,/30 dias|fundadores/i);
      }
      return Response.json({id:'simulated-provider-receipt'});
    }
    assert.match(url,/\/btb_zero_mail_done$/);
    assert.deepEqual(body,{p_id:id,p_receipt:'simulated-provider-receipt'});
    return new Response(null,{status:204});
  });
  const credentials={cookie:'btb_zero_session=jwt-fixture'};
  assert.equal((await post('send',{id})).status,401);
  assert.equal((await post('send',{id},credentials)).status,403);
  assert.equal(calls.length,1);
  approved=true;
  assert.equal((await post('send',{id},credentials)).status,200);
  assert.equal(calls.length,4);
});

test('daily retention uses only the production-configured database, including while the form is paused',async t=>{
  const intercepted=t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(url,env.BTB_ZERO_URL+'/rest/v1/rpc/btb_zero_expire');
    return Response.json({});
  });
  await runZeroRetention({...env,BTB_ZERO_URL:'https://hmpahntzlqtegfhqmgbq.supabase.co'});
  assert.equal(intercepted.mock.callCount(),0);
  await runZeroRetention({...env,BTB_ZERO_ENABLED:'false'});
  assert.equal(intercepted.mock.callCount(),1);
});

test('private rollout keeps the admin shell available and the public acquisition closed',async()=>{
  const config={...env,BTB_ZERO_ENABLED:'admin',
    ASSETS:{async fetch(){return new Response('page <!-- operacao-zero:start -->link<!-- operacao-zero:end -->');}}};
  const get=path=>siteWorker.fetch(new Request(host+path),config);
  assert.equal((await get('/admin')).status,200);
  assert.equal((await get('/alistamento')).status,404);
  assert.equal((await get('/api/zero/config')).status,503);
  assert.equal(await (await get('/')).text(),'page ');
});

test('rejected credentials explain which password to use without exposing Auth details',async t=>{
  const calls=t.mock.method(globalThis,'fetch',async url=>{
    assert.match(url,/\/auth\/v1\/token\?grant_type=password$/);
    return Response.json({error_code:'invalid_credentials',msg:'internal-fixture'}, {status:400});
  });
  const response=await post('auth/login',{email:application.email,password:'isolated-password-fixture'});
  assert.equal(response.status,400);
  assert.equal(response.headers.get('Set-Cookie'),null);
  const payload=await response.json();
  assert.match(payload.error,/mesmos dados com que você entra no aplicativo/);
  assert.doesNotMatch(JSON.stringify(payload),/invalid_credentials|internal-fixture/);
  assert.equal(calls.mock.callCount(),1);
});

test('an incorrect TOTP code gives retry guidance and never issues an elevated session',async t=>{
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.endsWith('btb_zero_admin_identity')) return Response.json(true);
    if(url.endsWith('/challenge')) return Response.json({id});
    assert.match(url,/\/verify$/);
    return Response.json({error_code:'mfa_verification_failed',msg:'internal-fixture'},{status:422});
  });
  const response=await post('auth/verify',{factor:id,code:'111111'},{cookie:'btb_zero_session=jwt-fixture'});
  assert.equal(response.status,422);
  assert.equal(response.headers.get('Set-Cookie'),null);
  assert.match((await response.json()).error,/Código incorreto/);
});

test('recovery uses the fixed official destination and never exposes provider results or issues a session',async t=>{
  const responses=[200,400,429,500];
  const sent=t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(String(url),env.BTB_ZERO_URL+'/auth/v1/recover?redirect_to='+encodeURIComponent(host+'/auth/recuperacao'));
    assert.deepEqual(JSON.parse(options.body),{email:application.email});
    assert.equal(options.headers.apikey,env.BTB_ZERO_PUBLIC_KEY);
    return Response.json({message:'private-provider-detail'}, {status:responses.shift()});
  });
  for(let result=0;result<4;result++){
    const response=await post('auth/recover',{email:application.email.toUpperCase(),redirect_to:'https://example.invalid'});
    assert.equal(response.status,200);
    assert.equal(response.headers.get('Set-Cookie'),null);
    assert.deepEqual(await response.json(),{ok:true});
  }
  assert.equal((await post('auth/recover',{email:'invalid'})).status,400);
  assert.equal((await post('auth/recover',{email:application.email},{origin:'https://example.invalid'})).status,403);
  assert.equal((await post('overview',{period:'today'})).status,401);
  assert.equal(sent.mock.callCount(),4);
});

test('restart replaces only the signed-in operator’s pending Central factor',async t=>{
  const cookie='btb_zero_session=fixture.'+Buffer.from(JSON.stringify({aal:'aal1'})).toString('base64url')+'.fixture';
  const pending={id,factor_type:'totp',friendly_name:'Central BETHEBOSS',status:'unverified'};
  const other={...pending,id:'20000000-2000-4000-8000-000000000002',friendly_name:'Other factor'};
  const fresh={id:other.id,totp:{secret:'fixture-secret',qr_code:'<svg></svg>'}};
  let factors=[other,pending];
  const mutations=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if (url.endsWith('/btb_zero_admin_identity')) return Response.json(true);
    if (url.endsWith('/user')) return Response.json({factors});
    if (options.method==='DELETE') {
      mutations.push(url);
      assert.ok(url.endsWith('/factors/'+id));
      return Response.json({id});
    }
    assert.ok(url.endsWith('/factors'));
    mutations.push(url);
    return Response.json(fresh);
  });
  assert.equal((await post('auth/enroll',{},{cookie})).status,409);
  assert.equal(mutations.length,0);
  const setup=await post('auth/restart',{factor:other.id},{cookie});
  assert.equal(setup.status,200);
  assert.equal(setup.headers.get('Cache-Control'),'no-store');
  assert.deepEqual(await setup.json(),{factor:other.id,secret:'fixture-secret',qr:'<svg></svg>'});
  factors=[{...pending,status:'verified'}];
  assert.equal((await post('auth/restart',{},{cookie})).status,409);
  const strongCookie=cookie.replace(cookie.split('.')[1],Buffer.from(JSON.stringify({aal:'aal2'})).toString('base64url'));
  assert.equal((await post('auth/restart',{},{cookie:strongCookie})).status,403);
  assert.equal(mutations.length,2);
});

test('an expired MFA challenge directs the operator to the next code without elevating the session',async t=>{
  t.mock.method(globalThis,'fetch',async url=>{
    if (url.endsWith('/btb_zero_admin_identity')) return Response.json(true);
    if (url.endsWith('/challenge')) return Response.json({id});
    return Response.json({error_code:'mfa_challenge_expired'},{status:422});
  });
  const response=await post('auth/verify',{factor:id,code:'123456'},{cookie:'btb_zero_session=jwt-fixture'});
  assert.equal(response.headers.get('Set-Cookie'),null);
  assert.match((await response.json()).error,/código expirou/);
});

test('marketing attribution is gated by consent and duplicates are reported as uncreated',async t=>{
  const accepted=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.match(url,/btb_zero_register_beta_021$/);
    accepted.push(JSON.parse(options.body).p_attribution);
    return Response.json({accepted:true,created:accepted.length===1});
  });
  const attribution={utm_campaign:'military_anime_001',utm_content:'despertar',utm_term:'a@example.invalid',foo:'other'};
  const first=await post('request',{...application,marketing_consent:true,attribution});
  const repeated=await post('request',{...application,marketing_consent:true,attribution:{utm_source:'different'}});
  await post('request',{...application,marketing_consent:false,attribution});
  assert.equal((await first.json()).created,true);
  assert.equal((await repeated.json()).created,false);
  assert.deepEqual(accepted,[{utm_campaign:'military_anime_001',utm_content:'despertar'},{utm_source:'different'},{}]);
});

test('intelligence requires the operator session and forwards filters and cursors to the MFA-protected RPC',async t=>{
  const called=t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.match(url,/btb_zero_intelligence$/);
    assert.equal(options.headers.Authorization,'Bearer stage-fixture');
    assert.deepEqual(JSON.parse(options.body),{p_period:'week',p_before:'2026-12-03T00:00:00Z',
      p_before_id:id,p_filter:'invited'});
    return Response.json({applications:[],campaigns:[]});
  });
  const body={period:'week',before:{created_at:'2026-12-03T00:00:00Z',id},filter:'invited'};
  assert.equal((await post('intelligence',body)).status,401);
  assert.equal((await post('intelligence',body,{cookie:'btb_zero_session=stage-fixture'})).status,200);
  assert.equal(called.mock.callCount(),1);
});

test('intelligence delivery never infers delivery from acceptance or a failed provider lookup',async t=>{
  const cookie='btb_zero_session=stage-fixture';
  let permitted=false, providerStatus=403;
  const called=t.mock.method(globalThis,'fetch',async (url,options)=>{
    if(url.endsWith('/btb_zero_invite_receipt')){
      assert.equal(options.headers.Authorization,'Bearer stage-fixture');
      return permitted ? Response.json(id) : Response.json({}, {status:403});
    }
    assert.equal(url,'https://api.resend.com/emails/'+id);
    return providerStatus===200 ? Response.json({last_event:'delivered',to:['private@example.invalid']}) :
      new Response(null,{status:providerStatus});
  });
  assert.equal((await post('intelligence/delivery',{id},{cookie})).status,403);
  assert.equal(called.mock.callCount(),1);
  permitted=true;
  assert.deepEqual(await (await post('intelligence/delivery',{id},{cookie})).json(),{status:null});
  providerStatus=200;
  assert.deepEqual(await (await post('intelligence/delivery',{id},{cookie})).json(),{status:'delivered',at:null});
});
