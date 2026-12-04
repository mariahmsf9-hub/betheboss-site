import {createServer} from 'node:http';
import {readFile, mkdir} from 'node:fs/promises';
import {resolve, sep, extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const [, , projectDir, outputDir, playwrightEntry, chromePath, privateOrigin] = process.argv;
const {chromium} = await import(pathToFileURL(playwrightEntry).href);
const types = {'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp'};
const root = resolve(projectDir);
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const path = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!path.startsWith(root + sep) || !types[extname(path)]) {
      response.writeHead(404).end();
      return;
    }
    const data = await readFile(path);
    response.writeHead(200, {'content-type':types[extname(path)]}).end(data);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen));
const origin = 'http://127.0.0.1:' + server.address().port;
const pageOrigin = privateOrigin || origin;
await mkdir(outputDir, {recursive:true});
const browser = await chromium.launch({executablePath:chromePath, headless:true});
try {
  const publicHtml = await (await fetch(origin)).text();
  assert.doesNotMatch(publicHtml, /artes-privadas\/|09-oferta-comercial\.webp|10-passe-operacional\.webp|12x de/i);
  for (const name of ['09-oferta-comercial.webp','10-passe-operacional.webp']) {
    assert.equal((await fetch(origin+'/comercial-media/v2/'+name)).status,404);
  }
  if (privateOrigin) {
    assert.equal((await fetch(privateOrigin+'/preparacao-l03/orders-preview/portal.html')).status,404);
  }
  for (const width of [320, 390, 768, 1440]) {
    const page = await browser.newPage({viewport:{width,height:width > 800 ? 1000 : 844}});
    const localErrors = [];
    page.on('pageerror', error => localErrors.push(error.message));
    page.on('response', response => {
      if (response.url().startsWith(pageOrigin) && response.status() >= 400) localErrors.push(response.url());
    });
    await page.route('https://www.youtube.com/iframe_api', route => route.fulfill({
      contentType:'text/javascript', body:`
        window.trailerCalls=[];
        window.YT={Player:class {
          constructor(_, config){queueMicrotask(config.events.onReady)}
          mute(){window.trailerCalls.push('mute')}
          unMute(){window.trailerCalls.push('unmute')}
          playVideo(){window.trailerCalls.push('play')}
          pauseVideo(){window.trailerCalls.push('pause')}
        }};
        window.onYouTubeIframeAPIReady();
      `,
    }));
    await page.route('https://www.youtube-nocookie.com/**', route => route.fulfill({body:'<title>Official trailer fixture</title>'}));
    await page.goto(pageOrigin, {waitUntil:'domcontentloaded'});
    await page.locator('.hero-operator').evaluate(image => image.decode());
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, 'horizontal overflow at '+width);
    if ([390, 1440].includes(width)) {
      await page.screenshot({path:resolve(outputDir, 'BETHEBOSS-'+width+'.png')});
      await page.evaluate(async () => {
        const images = Array.from(document.images);
        images.forEach(image => { image.loading = 'eager'; });
        await Promise.all(images.map(image => image.decode()));
      });
      await page.screenshot({path:resolve(outputDir, 'BETHEBOSS-'+width+'-pagina-completa.png'),fullPage:true});
    }
    await page.locator('#trailer').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => window.trailerCalls?.includes('play'));
    await page.getByRole('button',{name:'Ativar áudio'}).click();
    assert.equal(await page.getByRole('button',{name:'Silenciar áudio'}).getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(() => window.trailerCalls.includes('unmute')), true);
    const officialArt = 'img[src*="comercial-media/v2/0"], img[src$="11-investir-em-voce.webp"]';
    const testedArt = officialArt + (privateOrigin ? ', img[src^="artes-privadas/"]' : '');
    const artReport = await page.locator(testedArt).evaluateAll(async images => {
      for (const image of images) {
        image.loading = 'eager';
        await image.decode();
      }
      return images.map(image => {
        const rect = image.getBoundingClientRect();
        return {loaded: image.naturalWidth > 0, proportional: Math.abs(rect.width / rect.height - image.naturalWidth / image.naturalHeight) < .015};
      });
    });
    assert.equal(artReport.length,privateOrigin ? 10 : 8);
    assert.ok(artReport.every(art => art.loaded && art.proportional));
    assert.equal(await page.locator('.hero-equivalence strong').textContent(),'R$ 0,14');
    assert.doesNotMatch(await page.locator('.hero-copy').textContent(),/49,90/);
    assert.equal(await page.locator('#passe .benefits li').count(),17);
    assert.equal(await page.locator('#passe .benefits').evaluate(list => getComputedStyle(list).gridTemplateColumns.split(' ').length),width > 480 ? 2 : 1);
    assert.deepEqual(await page.locator('#valor dd').allTextContents(),['R$ 120','R$ 49,90','R$ 70,10']);
    assert.match(await page.locator('#valor .subnote').textContent(),/58%.*hipotético/);
    assert.equal(await page.locator('#valor :is(s, del)').count(),0);
    assert.match(await page.locator('#passe .offer').textContent(),/Compras ainda indisponíveis/);
    assert.equal(await page.locator('.private-offer-art, .private-pass-art').count(),privateOrigin ? 2 : 0);
    if (privateOrigin) {
      assert.equal(await page.locator('figcaption').filter({hasText:'PARCELAMENTO NÃO VALIDADO'}).count(),2);
    }
    assert.equal(await page.locator('.league-list li').count(), 8);
    assert.equal(await page.locator('.faq details').count(), 16);
    assert.equal(await page.locator('header a[href="#passe"], #fundadores').count(), 0);
    const artURLs = await page.locator(officialArt).evaluateAll(images => images.map(image => image.currentSrc));
    const artBytes = (await Promise.all(artURLs.map(async url => (await (await fetch(url)).arrayBuffer()).byteLength))).reduce((a,b)=>a+b,0);
    assert.ok(artBytes < 2300000);
    for (const [label, prefix, folder] of [['Operadora','f','avatares-femininos'],['Operador','m','avatares-masculinos']]) {
      await page.getByRole('button',{name:label,exact:true}).click();
      const list = ['Recruta','Soldado','Cabo','3º Sargento','2º Sargento','1º Sargento','Subtenente','Tenente','BOSS'];
      for (const [index,name] of list.entries()) {
        await page.getByRole('button',{name,exact:true}).click();
        const number = String(index+1).padStart(2,'0');
        const portrait = page.locator('#rank-image');
        await portrait.evaluate(image => image.decode());
        assert.equal(await portrait.getAttribute('alt'), label+' '+name);
        assert.equal(await portrait.getAttribute('src'), folder+'/'+encodeURIComponent(number+' - '+name+'.png'));
        assert.match(await portrait.evaluate(image => image.currentSrc),new RegExp('/'+prefix+'-'+number+'\\.webp$'));
        assert.equal((await fetch(origin+'/'+await portrait.getAttribute('src'))).status,200);
      }
    }
    await page.getByRole('link',{name:'CONHEÇA SUA NOVA MISSÃO',exact:true}).click();
    assert.equal(new URL(page.url()).hash,'#aplicativo');
    for (const [channel,id] of [['Google Play','canais'],['Mercado Pago','compra-direta']]) {
      await page.getByRole('link',{name:channel,exact:true}).click();
      assert.notEqual(await page.locator('#'+id).getAttribute('open'),null);
    }
    await page.getByText('Preciso frequentar uma academia?',{exact:true}).click();
    assert.notEqual(await page.getByText('Preciso frequentar uma academia?',{exact:true}).locator('..').getAttribute('open'),null);
    assert.equal(await page.locator('#condicoes-parcelamento').isHidden(),true);
    assert.equal(await page.evaluate(() => Array.from(document.links).every(link => !link.hash || link.pathname !== location.pathname || link.hash === '#' || !!document.getElementById(link.hash.slice(1)))),true);
    assert.deepEqual(localErrors, []);
    console.log(width+'px: proportional artwork, annual offer, 18 ranks, FAQ, trailer controls and channels OK');
    await page.close();
  }
  const fallbackPage = await browser.newPage({viewport:{width:390,height:844}});
  let derivativeBlocked = false;
  await fallbackPage.route('**/comercial-media/v2/f-04.webp', route => {
    derivativeBlocked = true;
    return route.abort();
  });
  await fallbackPage.goto(origin, {waitUntil:'domcontentloaded'});
  await fallbackPage.getByRole('button',{name:'Operadora',exact:true}).click();
  await fallbackPage.getByRole('button',{name:'3º Sargento',exact:true}).click();
  await fallbackPage.waitForFunction(() => {
    const portrait = document.querySelector('#rank-image');
    return portrait.currentSrc.includes('/avatares-femininos/04%20-') && portrait.naturalWidth > 0;
  }, undefined, {timeout: 10000});
  assert.equal(derivativeBlocked,true);
  console.log('390px: original PNG loads when the WebP is unavailable');
  await fallbackPage.close();
} finally {
  await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}
