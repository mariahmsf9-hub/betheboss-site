import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile, mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import worker from '../auth/worker.mjs';

const require = createRequire(import.meta.url);
const {chromium} = require(process.env.BTB_PLAYWRIGHT_MODULE || 'playwright');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const backend = 'https://hmpahntzlqtegfhqmgbq.supabase.co';
const mime = {html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',mjs:'text/javascript; charset=utf-8',png:'image/png'};
const env = {
  BTB_AUTH_SUPABASE_URL: backend,
  BTB_AUTH_PUBLISHABLE_KEY: 'sb_publishable_fixture_only',
  ASSETS: { async fetch(request) {
    const path = new URL(request.url).pathname;
    const supported = ['/auth/index.html','/auth/auth.mjs','/auth/auth.css','/comercial-media/logo-oficial.png'];
    if (!supported.includes(path)) return new Response(null,{status:404});
    return new Response(await readFile(join(root,path)),{headers:{'Content-Type':mime[path.split('.').at(-1)]}});
  } },
};

let result = await worker.fetch(new Request('https://bethebossapp.com.br/auth/config'), env);
assert.equal(result.status,503);
result = await worker.fetch(new Request('https://other.example/auth/config'), env);
assert.equal(result.status,503);
result = await worker.fetch(new Request('http://127.0.0.1/auth/config',{method:'POST'}), env);
assert.equal(result.status,405);
result = await worker.fetch(new Request('http://127.0.0.1/auth/convite'), env);
assert.match(result.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/);
assert.equal(result.headers.get('Referrer-Policy'),'no-referrer');

const server = createServer(async (req,res) => {
  const request = new Request('http://127.0.0.1'+req.url,{method:req.method});
  const response = req.url === '/comercial-media/logo-oficial.png' ? await env.ASSETS.fetch(request) : await worker.fetch(request,env);
  res.writeHead(response.status,Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const capture = process.env.BTB_AUTH_CAPTURES;
if (capture) await mkdir(capture,{recursive:true});
let browser;
try {
  browser = await chromium.launch({headless:true,channel:'chrome'});
  for (const width of [320,390,1440]) {
    const page = await browser.newPage({
      viewport:{width,height:800},
      userAgent: width === 390 ? 'Mozilla/5.0 (Linux; Android 15) Chrome/133.0 Mobile Safari/537.36' : undefined,
    });
    const apiCalls = [];
    let deny = false;
    let pending = false;
    await page.route(backend+'/**',async route => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (request.method() === 'OPTIONS') {
        return route.fulfill({status:204,headers:{
          'access-control-allow-origin':'*',
          'access-control-allow-headers':'apikey,authorization,content-type',
          'access-control-allow-methods':'GET,POST,PUT,OPTIONS',
        }});
      }
      const headers = {'access-control-allow-origin':'*'};
      apiCalls.push({path,body:request.postDataJSON()});
      if (path.endsWith('/verify')) {
        assert.match(request.postDataJSON().token_hash,/^a{64}$/);
        assert.deepEqual(Object.keys(request.postDataJSON()).sort(),['token_hash','type']);
        if (deny) return route.fulfill({status:403,json:{error_code:'otp_expired'},headers});
        if (pending) return route.fulfill({json:{code:'200',msg:'Other address still pending'},headers});
        return route.fulfill({json:{access_token:'fixture.jwt'},headers});
      }
      assert.equal(request.headers().authorization,'Bearer fixture.jwt');
      if (path.endsWith('/logout')) return route.fulfill({status:204,headers});
      assert.ok(path.endsWith('/user'));
      return route.fulfill({json:{id:'fixture'},headers});
    });
    const status = page.locator('#status');
    const waitStatus = text => status.filter({hasText:text}).waitFor({timeout:5000});
    const proof = 'a'.repeat(64);
    for (const [route,type,password] of [
      ['confirmacao','signup',false],['recuperacao','recovery',true],
      ['alteracao-email','email_change',false],['convite','invite',true],
    ]) {
      await page.goto(origin+'/auth/'+route+'?next=https://untrusted.invalid#token_hash='+proof);
      const button = page.locator('#verify');
      await button.waitFor({state:'visible',timeout:5000});
      assert.equal(new URL(page.url()).hash,'');
      assert.equal(new URL(page.url()).search,'');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
      assert.equal(await page.locator('.logo').evaluate(img => img.complete && img.naturalWidth > 0),true);
      const count = apiCalls.filter(call => call.path.endsWith('/verify')).length;
      if (capture && [390,1440].includes(width)) await page.screenshot({path:join(capture,route+'-'+width+'.png')});
      assert.equal(apiCalls.filter(call => call.path.endsWith('/verify')).length,count);
      await button.click();
      await page.waitForFunction(() => document.querySelector('#verify').hidden);
      assert.equal(apiCalls.filter(call => call.path.endsWith('/verify')).at(-1).body.type,type);
      if (password) {
        await waitStatus('Defina sua nova senha');
        const form = page.locator('#password-form');
        if (capture && width === 390 && type === 'recovery') await page.screenshot({path:join(capture,'nova-senha-390.png')});
        await form.locator('[name=password]').fill('Synthetica9!');
        await form.locator('[name=confirmation]').fill('Synthetica8!');
        await form.locator('button').click();
        await waitStatus('iguais');
        await form.locator('[name=confirmation]').fill('Synthetica9!');
        await form.locator('button').click();
        await waitStatus('Senha salva');
      } else await waitStatus(type === 'signup' ? 'Cadastro confirmado' : 'Alteração confirmada');
      const link = page.locator('#return');
      if (width === 390) {
        assert.equal(await link.getAttribute('href'),'intent://auth/return#Intent;scheme=betheboss-commercial;package=com.betheboss.app;end');
        if (capture && type === 'signup') await page.screenshot({path:join(capture,'confirmacao-concluida-390.png')});
      } else assert.equal(await link.isVisible(),false);
      assert.deepEqual(await page.evaluate(() => [localStorage.length,sessionStorage.length]),[0,0]);
    }
    if (width === 390) {
      deny = true;
      await page.goto(origin+'/auth/recuperacao#token_hash='+proof);
      await page.locator('#verify').click();
      await waitStatus('expirou');
      if (capture) await page.screenshot({path:join(capture,'link-expirado-390.png')});
      deny = false;
      pending = true;
      await page.goto(origin+'/auth/alteracao-email#token_hash='+proof);
      await page.locator('#verify').click();
      await waitStatus('outro endereço');
      pending = false;
      const count = apiCalls.length;
      await page.goto(origin+'/auth/recuperacao?token_hash='+proof+'#token_hash=bad');
      await waitStatus('inválido');
      assert.equal(apiCalls.length,count);
    }
    await page.close();
    console.log('PASS: callback UI, no horizontal overflow, secure handoff and form at '+width+' px');
  }
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
