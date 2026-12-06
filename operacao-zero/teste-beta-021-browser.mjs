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
    const dialog=page.locator('#alistamento');
    const form=page.locator('#solicitacao');
    const submit=form.getByRole('button',{name:'CADASTRAR'});
    const banner=page.getByRole('region',{name:'Utilizamos cookies'});
    const waitForForm=()=>page.waitForFunction(()=>!document.querySelector('#solicitacao button[type=submit]').disabled);
    const checkWidth=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
    let visits=0, registrations=0;
    page.on('request',request=>{
      if(request.url().endsWith('/api/zero/visit')) visits++;
      if(request.url().endsWith('/api/zero/request')) registrations++;
    });
    await page.goto(local+'/');
    for(const {width,height} of [{width:1366,height:768},{width:390,height:844}]){
      await page.setViewportSize({width,height});
      await page.goto(local+(width===390 ? '/alistamento?'+campaign : '/'));
      await waitForForm();
      await banner.waitFor();
      assert(await checkWidth(),'Layout com rolagem horizontal');
      assert(await dialog.evaluate(el=>el.matches(':modal')));
      assert.equal(await page.locator('.hero').count(),1);
      assert.equal(await dialog.locator('.beta-panel .marketing-choice').count(),0);
      const accept=await banner.getByRole('button',{name:'Aceitar',exact:true}).boundingBox();
      const deny=await banner.getByRole('button',{name:'Recusar',exact:true}).boundingBox();
      const footer=await banner.boundingBox();
      const scrollArea=await dialog.locator('.beta-main').boundingBox();
      assert(accept && deny && footer && scrollArea);
      assert.equal(accept.width,deny.width);
      assert.equal(accept.height,deny.height);
      assert(scrollArea.y+scrollArea.height<=footer.y+.5);
      assert(Math.abs(footer.y+footer.height-height)<=1);
      await page.screenshot({path:path.join(evidence,'Caixa-'+width+'x'+height+'.png')});
    }
    assert.equal(visits,0);
    assert.equal(new URL(page.url()).search.slice(1),campaign);
    await page.keyboard.press('Escape');
    assert(await dialog.evaluate(el=>el.matches(':modal')));
    assert.equal(await page.locator('main a[href*="play.google.com"]').count(),0);

    const address='beta021-'+crypto.randomUUID()+'@example.invalid';
    const refusedAddress='beta021-'+crypto.randomUUID()+'@example.invalid';
    const complete=async(email=address,instagram='')=>{
      await form.getByLabel('Nome completo').fill('Recruta Sintético 02.3');
      await form.getByLabel('E-mail').fill(email);
      await form.getByLabel('Instagram (opcional)').fill(instagram);
      await form.locator('[name=adult]').check();
      await form.locator('[name=privacy]').check();
    };
    const send=async(created,consented)=>{
      const received=page.waitForResponse(response=>response.url().endsWith('/api/zero/request'));
      await submit.click();
      const response=await received;
      assert.equal(response.status(),200);
      assert.equal((await response.json()).created,created);
      const sent=response.request().postDataJSON();
      assert.equal(sent.marketing_consent,consented);
      assert.deepEqual(sent.attribution,consented ? {
        utm_source:'instagram',utm_medium:'paid_social',utm_campaign:'betatest021',
      } : {});
      await dialog.getByRole('heading',{name:'SOLICITAÇÃO RECEBIDA!'}).waitFor();
      assert.equal(new URL(page.url()).pathname,'/alistamento');
      assert(await form.isHidden());
      assert(await dialog.evaluate(el=>el.matches(':modal')));
    };

    await banner.getByRole('button',{name:'Recusar',exact:true}).click();
    await submit.click();
    assert.equal(await form.evaluate(el=>el.checkValidity()),false);
    await complete(refusedAddress);
    await send(true,false);
    assert.equal(visits,0);
    const accessSite=dialog.getByRole('button',{name:'ACESSAR O SITE'});
    await page.reload();
    await accessSite.waitFor();
    assert.equal(registrations,1);
    assert((await dialog.locator('.beta-panel').boundingBox()).width<=390);
    await page.screenshot({path:path.join(evidence,'Confirmacao-celular.png')});
    await accessSite.click();
    assert(!await dialog.evaluate(el=>el.open));
    assert.notEqual(await page.evaluate(()=>getComputedStyle(document.documentElement).overflow),'hidden');
    await page.locator('.hero').getByRole('link',{name:'ASSISTIR AO TRAILER'}).click();
    await page.waitForFunction(()=>window.scrollY>0);
    await page.goto(local+'/?'+campaign);
    assert(!await dialog.evaluate(el=>el.open));
    await page.reload();
    assert(!await dialog.evaluate(el=>el.open));
    assert.equal(registrations,1);
    await page.evaluate(()=>sessionStorage.removeItem('btb-zero-entry-state'));
    await page.setViewportSize({width:1366,height:768});
    await page.goto(local+'/alistamento?'+campaign);
    await waitForForm();
    await page.getByRole('button',{name:'Preferências de cookies'}).click();
    const visitAfterConsent=page.waitForRequest(request=>request.url().endsWith('/api/zero/visit'));
    await banner.getByRole('button',{name:'Aceitar',exact:true}).click();
    await visitAfterConsent;
    assert.equal((await page.evaluate(()=>window.btbMarketing.registration())).attribution.utm_campaign,'betatest021');
    assert.equal(visits,1);
    await complete();
    await send(true,true);
    assert.equal((await dialog.locator('.beta-panel').boundingBox()).width,560);
    await page.screenshot({path:path.join(evidence,'Confirmacao-desktop.png')});
    await accessSite.click();
    assert(!await dialog.evaluate(el=>el.open));
    await page.reload();
    assert(!await dialog.evaluate(el=>el.open));
    assert.equal(registrations,2);
    await page.evaluate(()=>sessionStorage.removeItem('btb-zero-entry-state'));
    await page.reload();
    await waitForForm();
    await complete(address,'@recruta.teste');
    await send(false,true);
    await fs.writeFile(path.join(evidence,'fixtures.json'),JSON.stringify({accepted:address,denied:refusedAddress}));
    outcomes.push('1366×768 e 390×844: duas etapas, confirmação com 560 px no desktop, liberação da navegação e estado preservado na sessão.');
    outcomes.push('Cadastro real sem Instagram com consentimento aceito e recusado; duplicata ignorada; visita e UTMs apenas após aceite.');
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
    await page.evaluate(()=>{
      localStorage.removeItem('btb-marketing-choice-v1');
      sessionStorage.removeItem('btb-zero-entry-state');
    });
    await page.goto(simulatedUrl);
    await page.getByRole('region',{name:'Utilizamos cookies'}).waitFor();
    assert.equal(await page.evaluate(()=>typeof window.fbq),'undefined');
    await page.getByRole('button',{name:'Aceitar',exact:true}).click();
    assert.equal(await page.evaluate(()=>window.fbq.queue.filter(item=>item[2]==='PageView').length),1);
    await complete();
    await submit.click();
    await dialog.getByRole('heading',{name:'SOLICITAÇÃO RECEBIDA!'}).waitFor();
    const events=await page.evaluate(()=>window.fbq.queue.map(item=>Array.from(item)));
    assert.equal(events.filter(e=>e[2]==='Lead').length,1);
    assert(!JSON.stringify(events).includes(address));
    assert(!JSON.stringify(events).includes('recruta.teste'));
    assert(!JSON.stringify(events).includes('Sintético'));
    await page.getByRole('button',{name:'Preferências de cookies'}).click();
    await banner.getByRole('button',{name:'Recusar',exact:true}).click();
    assert(await dialog.getByRole('heading',{name:'SOLICITAÇÃO RECEBIDA!'}).isVisible());
    assert.equal(await page.evaluate(()=>window.btbMarketing.registration().marketing_consent),false);
    const afterRevoke=await page.evaluate(()=>window.fbq.queue.map(item=>Array.from(item)));
    assert(afterRevoke.some(item=>item[0]==='consent' && item[1]==='revoke'));
    outcomes.push('Pixel simulado: PageView e Lead mediante aceite; revogação sem recarregar nem perder a confirmação.');
    return outcomes;
  });
  await fs.writeFile(path.join(evidence,'Validacao-Navegador.json'),JSON.stringify(result,null,2));
  result.forEach(item=>console.log(item));
} finally {
  await new Promise(resolve=>server.close(resolve));
}
