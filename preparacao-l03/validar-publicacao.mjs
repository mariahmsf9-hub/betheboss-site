import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {extname,join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import worker from '../site-worker.mjs';
import {landingAssets,authAssets} from '../public-assets.mjs';

const {chromium}=createRequire(import.meta.url)(process.env.BTB_PLAYWRIGHT_MODULE || 'playwright');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const evidence=resolve(process.argv[2] || '.');
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg'};
const copySet=new Set([...landingAssets,...authAssets]);
const staging='https://hmpahntzlqtegfhqmgbq.supabase.co';
const env={
  BTB_AUTH_SUPABASE_URL:staging, BTB_AUTH_PUBLISHABLE_KEY:'sb_publishable_fixture_only',
  ASSETS:{async fetch(req){
    const file=decodeURIComponent(new URL(req.url).pathname).slice(1);
    if(!copySet.has(file))return new Response(null,{status:404});
    return new Response(req.method==='HEAD'?null:await readFile(join(root,file)),{headers:{'Content-Type':types[extname(file)]}});
  }},
};
const server=createServer(async(req,res)=>{
  try {
    const response=await worker.fetch(new Request('http://127.0.0.1'+req.url,{method:req.method,headers:req.headers}),env);
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  }catch{res.writeHead(500).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const prod='https://geibmkgqhjrzuarfvlzu.supabase.co';
const authPaths=['/auth','/auth/confirmacao','/auth/recuperacao','/auth/alteracao-email','/auth/convite'];

await mkdir(evidence,{recursive:true});
let browser;
const measures=[];
try {
  for(const path of authPaths) {
    const response=await fetch(origin+path);
    assert.equal(response.status,200);
    assert.equal(response.headers.get('referrer-policy'),'no-referrer');
    assert.match(response.headers.get('content-security-policy'),/frame-ancestors 'none'/);
    assert.doesNotMatch(await response.text(),/fbevents|facebook\.com|google-analytics|googletagmanager|<iframe/i);
  }
  const stagingConfig=await (await fetch(origin+'/auth/config')).json();
  assert.equal(stagingConfig.url,staging);
  assert.equal((await worker.fetch(new Request('https://bethebossapp.com.br/auth/config'),env)).status,503);
  const productionConfig=await worker.fetch(new Request('https://bethebossapp.com.br/auth/config'),{...env,BTB_AUTH_SUPABASE_URL:prod});
  assert.equal((await productionConfig.json()).url,prod);
  for(const bad of ['/preparacao-l03/orders-preview/portal.html','/excluir-conta','/auth/index.html','/auth/worker.mjs','/artes-privadas/10-passe-operacional.webp','/auth-email/confirmacao.html']){
    assert.equal((await fetch(origin+bad)).status,404);
  }
  const html=await (await fetch(origin)).text();
  assert.doesNotMatch(html,/12x|artes-privadas|pixel|fbevents|googletagmanager|sb_secret_|service_role/i);
  assert.doesNotMatch(await readFile(join(root,'premium.js'),'utf8'),/fbq\(|fbevents|facebook\.com|api\.mercadopago|sb_secret_/i);
  for(const file of landingAssets) assert.equal((await fetch(origin+'/'+file,{method:'HEAD'})).status,200,file);
  console.log('PASS: allowlisted assets, five auth endpoints, host isolation and inactive commercial routes');
  browser=await chromium.launch({headless:true,channel:'chrome'});
  for(const width of [320,390,768,1440,1920]){
    const page=await browser.newPage({viewport:{width,height:width>800?1000:844}});
    const errors=[];
    const outside=new Set();
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',event=>{if(event.type()==='error')errors.push(event.text());});
    page.on('request',req=>{const h=new URL(req.url()).hostname;if(h!=='127.0.0.1')outside.add(h);});
    await page.route('https://www.youtube.com/iframe_api',route=>route.fulfill({contentType:'text/javascript',body:`
      window.teaser=[];window.YT={Player:class{constructor(_,opts){queueMicrotask(opts.events.onReady)}mute(){teaser.push('mute')}unMute(){teaser.push('unmute')}playVideo(){teaser.push('play')}pauseVideo(){teaser.push('pause')}}};
      window.onYouTubeIframeAPIReady();
    `}));
    await page.route('https://www.youtube-nocookie.com/**',route=>route.fulfill({body:'<title>Trailer fixture</title>'}));
    await page.goto(origin);
    await page.evaluate(async()=>{await document.fonts.ready; const images=Array.from(document.images); images.forEach(i=>i.loading='eager'); await Promise.all(images.map(i=>i.decode()));});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    assert.equal(await page.locator('.faq details').count(),16);
    assert.equal(await page.locator('.league-list li').count(),8);
    assert.equal(await page.locator('.pass-art img').evaluate(i=>i.naturalWidth),1672);
    assert.match(await page.locator('#condicoes-oferta').textContent(),/sujeitas à disponibilidade no lançamento/);
    const art=await page.locator('.pass-art img').boundingBox();
    assert.ok(Math.abs(art.width/art.height-1672/941)<.005);
    assert.match(await page.locator('.pass-summary').textContent(),/49,90.*4,16.*0,14/s);
    if([390,1440].includes(width)){
      const style='.skip{visibility:hidden}';
      await page.screenshot({path:join(evidence,'BETHEBOSS-'+width+'-pagina-completa.png'),fullPage:true,style});
      await page.locator('#passe').screenshot({path:join(evidence,'BETHEBOSS-'+width+'-area-comercial.png'),style});
    }
    for(const id of ['canais','compra-direta']){
      await page.locator('.channels a[href="#'+id+'"]').click();
      assert.equal(await page.locator('details#'+id).evaluate(el=>el.open),true);
    }
    await page.locator('#trailer').scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>window.teaser?.includes('play'));
    await page.getByRole('button',{name:'Ativar áudio'}).click();
    assert.equal(await page.evaluate(()=>window.teaser.includes('unmute')),true);
    if(width===390){
      for(const [label,letter] of [['Operadora','f'],['Operador','m']]){
        await page.getByRole('button',{name:label,exact:true}).click();
        const ranks=await page.locator('#rank-control button').all();
        assert.equal(ranks.length,9);
        for(const [i,button] of ranks.entries()){
          await button.click();
          const src=await page.locator('#rank-image').evaluate(async el=>{await el.decode();return el.currentSrc;});
          assert.equal(src,origin+'/comercial-media/v2/'+letter+'-'+String(i+1).padStart(2,'0')+'.webp');
        }
      }
    }
    await page.getByRole('link',{name:'CONHEÇA SUA NOVA MISSÃO'}).click();
    assert.equal(new URL(page.url()).hash,'#aplicativo');
    assert.equal(await page.evaluate(()=>[...document.links].every(a=>!a.hash||a.origin!==location.origin||a.hash==='#'||document.getElementById(a.hash.slice(1)))),true);
    assert.deepEqual(errors,[]);
    assert.ok([...outside].every(host=>['fonts.googleapis.com','fonts.gstatic.com','www.youtube.com','www.youtube-nocookie.com'].includes(host)));
    const row={viewport:width,passImage:[Math.round(art.width),Math.round(art.height)],externalHosts:[...outside]};
    measures.push(row);console.log('PASS: '+JSON.stringify(row));
    await page.close();
  }
  await writeFile(join(evidence,'MEDICOES-L03.7-A.json'),JSON.stringify(measures,null,2));
} finally {
  await browser?.close();
  await new Promise(r=>server.close(r));
}
