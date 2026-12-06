import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import siteWorker from '../site-worker.mjs';

const require=createRequire(import.meta.url);
const automation=require(path.join(process.env.LOCALAPPDATA,'BETHEBOSS','Automacao','automacao.cjs'));
const root=fileURLToPath(new URL('..',import.meta.url));
const evidence=process.env.BTB_TEST_ARTIFACTS;
assert(evidence && process.env.BTB_TEST_PUBLIC_KEY && process.env.BTB_TEST_SERVER_KEY,'Use chaves de homologação no processo local.');
const env={
  BTB_ZERO_ENABLED:'true',
  BTB_ZERO_URL:'https://hmpahntzlqtegfhqmgbq.supabase.co',
  BTB_ZERO_PUBLIC_KEY:process.env.BTB_TEST_PUBLIC_KEY,
  BTB_ZERO_SERVER_KEY:process.env.BTB_TEST_SERVER_KEY,
  BTB_ZERO_RATE_SECRET:crypto.randomUUID(),
  ASSETS:{
    async fetch(request) {
      const asset=new URL(request.url);
      const name=path.resolve(root,'.'+decodeURIComponent(asset.pathname));
      if (!name.startsWith(path.resolve(root)+path.sep)) return new Response(null,{status:404});
      const type={'html':'text/html; charset=utf-8','css':'text/css','js':'application/javascript',
        'webp':'image/webp','png':'image/png','ttf':'font/ttf'}[name.split('.').pop()]||'application/octet-stream';
      try {
        return new Response(await fs.readFile(name),{headers:{'content-type':type}});
      } catch {
        return new Response(null,{status:404});
      }
    },
  },
};
const server=http.createServer(async(req,res)=>{
  try {
    const buffers=[];
    for await(const chunk of req) buffers.push(chunk);
    const response=await siteWorker.fetch(new Request('http://127.0.0.1:'+server.address().port+req.url,{
      method:req.method,headers:req.headers,body:buffers.length ? Buffer.concat(buffers) : undefined,
    }),env);
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch {res.writeHead(500).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const local='http://127.0.0.1:'+server.address().port;
await fs.mkdir(evidence,{recursive:true});
try {
  const {result}=await automation.withBrowser({test:true,headed:false,owner:path.join(evidence,'RAM-Chromium.jsonl')},async context=>{
    const page=context.pages()[0] || await context.newPage();
    const outcomes=[];
    const campaign='utm_source=instagram&utm_medium=paid_social&utm_campaign=betatest021';
    await page.setViewportSize({width:1440,height:1000});
    await page.goto(local+'/');
    const dialog=page.locator('#alistamento');
    assert(await dialog.evaluate(element=>element.matches(':modal')));
    assert.equal(await page.locator('.hero').count(),1);
    assert.equal(await dialog.getByRole('heading').count(),0);
    await page.keyboard.press('Escape');
    assert(await dialog.evaluate(element=>element.matches(':modal')));
    await page.locator('#solicitacao button[type=submit]').waitFor();
    await page.waitForFunction(()=>!document.querySelector('#solicitacao button[type=submit]').disabled);
    const checkWidth=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Layout com rolagem horizontal');
    await checkWidth();
    await page.screenshot({path:path.join(evidence,'Caixa-desktop.png')});
    await page.getByRole('button',{name:'Recusar'}).click();
    await page.setViewportSize({width:390,height:844});
    await page.evaluate(()=>localStorage.removeItem('btb-marketing-choice-v1'));
    await page.goto(local+'/alistamento?'+campaign);
    assert.equal(new URL(page.url()).search.slice(1),campaign);
    await page.waitForFunction(()=>!document.querySelector('#solicitacao button[type=submit]').disabled);
    await page.screenshot({path:path.join(evidence,'Caixa-celular.png')});
    await page.getByRole('button',{name:'Aceitar rastreamento'}).click();
    assert.equal((await page.evaluate(()=>window.btbMarketing.registration())).attribution.utm_campaign,'betatest021');
    await checkWidth();
    assert(await dialog.evaluate(element=>element.matches(':modal')));
    const form=page.locator('#solicitacao');
    const submit=form.getByRole('button',{name:'ACESSAR O SITE'});
    const address='beta021-'+crypto.randomUUID()+'@example.invalid';
    assert.equal(await page.locator('.hero').count(),1);
    assert.equal(await dialog.getByText(/Operação Zero|Solicitar alistamento/i).count(),0);
    assert.equal(await page.locator('main a[href*="play.google.com"]').count(),0);
    const complete=async(instagram='')=>{
      await form.getByLabel('Nome completo').fill('Recruta Sintético 02.1');
      await form.getByLabel('E-mail').fill(address);
      await form.getByLabel('Instagram (opcional)').fill(instagram);
      await form.locator('[name=adult]').check();
      await form.locator('[name=privacy]').check();
    };
    assert(await submit.isEnabled());
    await submit.click();
    assert.equal(await form.evaluate(el=>el.checkValidity()),false);
    await complete();
    for(const created of [true,false]){
      const responsePromise=page.waitForResponse(response=>response.url().endsWith('/api/zero/request'));
      await submit.click();
      const response=await responsePromise;
      assert.equal(response.status(),200);
      assert.equal((await response.json()).created,created);
      await page.getByText('Dados recebidos.',{exact:false}).waitFor();
      assert.equal(new URL(page.url()).pathname,'/alistamento');
      assert(await form.isHidden());
      assert(await dialog.evaluate(element=>element.matches(':modal')));
      if(created) {
        await page.screenshot({path:path.join(evidence,'Confirmacao-celular.png')});
        await page.reload();
        await page.waitForFunction(()=>!document.querySelector('#solicitacao button[type=submit]').disabled);
        await complete('@recruta.teste');
      }
    }
    await fs.writeFile(path.join(evidence,'fixture-email.txt'),address);
    outcomes.push('Desktop e celular sem rolagem horizontal; envio sem Instagram em homologação; duplicata ignorada; UTM preservado; confirmação sem redirecionamento.');
    await page.goto(local+'/admin');
    await page.getByRole('heading',{name:'Central de Comando'}).waitFor();
    assert.equal(await page.locator('#solicitacao').count(),0);
    assert.equal(await page.locator('.marketing-choice').count(),0);
    outcomes.push('Área administrativa sem formulário público ou Pixel.');

    // Isolate the production-origin SDK behavior from the real ad platform and real registrations.
    await context.route('https://connect.facebook.net/**',route=>route.fulfill({contentType:'application/javascript',body:'/* SDK fixture */'}));
    await context.route('https://bethebossapp.com.br/**',async route=>{
      const request=route.request();
      const url=new URL(request.url());
      if(url.pathname==='/api/zero/request') return route.fulfill({json:{ok:true,created:true}});
      if(url.pathname==='/api/zero/config') return route.fulfill({json:{open:true,preview:false}});
      if(url.pathname.startsWith('/api/zero/')) return route.fulfill({json:{ok:true}});
      return route.fulfill({response:await context.request.get(local+url.pathname+url.search)});
    });
    const simulatedUrl='https://bethebossapp.com.br/alistamento?'+campaign;
    await page.goto(simulatedUrl);
    await page.evaluate(()=>localStorage.removeItem('btb-marketing-choice-v1'));
    await page.goto(simulatedUrl);
    await page.getByRole('region',{name:'Preferências de rastreamento'}).waitFor();
    assert.equal(await page.evaluate(()=>typeof window.fbq),'undefined');
    await page.getByRole('button',{name:'Aceitar rastreamento'}).click();
    assert.equal(await page.evaluate(()=>window.fbq.queue.filter(item=>item[2]==='PageView').length),1);
    await complete();
    await submit.click();
    await page.getByText('Dados recebidos.',{exact:false}).waitFor();
    const events=await page.evaluate(()=>window.fbq.queue.map(item=>Array.from(item)));
    assert.equal(events.filter(e=>e[2]==='Lead').length,1);
    assert(!JSON.stringify(events).includes(address));
    assert(!JSON.stringify(events).includes('recruta.teste'));
    assert(!JSON.stringify(events).includes('Sintético'));
    outcomes.push('Pixel simulado: PageView só após consentimento e Lead único após confirmação, sem campos pessoais.');
    return outcomes;
  });
  await fs.writeFile(path.join(evidence,'Validacao-Navegador.json'),JSON.stringify(result,null,2));
  result.forEach(item=>console.log(item));
} finally {
  await new Promise(resolve=>server.close(resolve));
}
