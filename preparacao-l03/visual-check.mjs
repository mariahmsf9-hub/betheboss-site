import {createServer} from 'node:http';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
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
const measurements = [];
try {
  const publicHtml = await (await fetch(origin)).text();
  assert.doesNotMatch(publicHtml, /artes-privadas\/|08-comparativo|09-oferta-comercial|10-passe-operacional|11-investir-em-voce|12x de|70,10|UM ANO INTEIRO POR MENOS|POR QUE UM PASSE ANUAL/i);
  for (const name of ['08-comparativo.webp','09-oferta-comercial.webp','10-passe-operacional.webp','10-passe-operacional-anual.webp']) {
    assert.equal((await fetch(origin+'/comercial-media/v2/'+name)).status,404);
  }
  if (privateOrigin) {
    assert.equal((await fetch(privateOrigin+'/preparacao-l03/orders-preview/portal.html')).status,404);
  }
  for (const width of [320, 390, 768, 1440, 1920]) {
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
      await page.evaluate(async () => {
        const images = Array.from(document.images);
        images.forEach(image => { image.loading = 'eager'; });
        await Promise.all(images.map(image => image.decode()));
      });
      const screenshotStyle = '.skip { visibility: hidden; }';
      await page.screenshot({path:resolve(outputDir, 'BETHEBOSS-'+width+'-pagina-completa.png'),fullPage:true,style:screenshotStyle});
      for (const id of ['investimento','passe','suporte']) {
        await page.locator('#'+id).screenshot({path:resolve(outputDir, 'BETHEBOSS-'+width+'-'+id+'.png'),style:screenshotStyle});
      }
    }
    await page.locator('#trailer').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => window.trailerCalls?.includes('play'));
    await page.getByRole('button',{name:'Ativar áudio'}).click();
    assert.equal(await page.getByRole('button',{name:'Silenciar áudio'}).getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(() => window.trailerCalls.includes('unmute')), true);
    const officialArt = 'img[src*="comercial-media/v2/0"], img[src$="11-central-de-comando-faq.webp"]';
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
    assert.equal(artReport.length,privateOrigin ? 10 : 9);
    assert.ok(artReport.every(art => art.loaded && art.proportional));
    assert.equal(await page.locator('.hero-equivalence strong').textContent(),'R$ 0,14');
    assert.doesNotMatch(await page.locator('.hero-copy').textContent(),/49,90/);
    assert.equal(await page.locator('#investimento + #passe + #suporte').count(),1);
    assert.equal(await page.locator('#valor, .value-comparison, .annual-reason, .private-offer-art').count(),0);
    assert.equal(await page.locator('#passe .benefits').count(),0);
    assert.match(await page.locator('#passe .offer').textContent(),/Compras ainda indisponíveis/);
    const prices = await page.locator('.pass-daily strong, .pass-monthly strong, .pass-total strong').evaluateAll(elements =>
      elements.map(element => ({text:element.textContent, size:parseFloat(getComputedStyle(element).fontSize)})));
    assert.deepEqual(prices.map(price => price.text),['R$ 0,14','R$ 4,16','R$ 49,90']);
    assert.ok(prices[0].size > prices[1].size && prices[1].size > prices[2].size);
    if (width >= 1440) {
      for (const [index,[min,max]] of [[56,72],[40,48],[24,30]].entries()) assert.ok(prices[index].size >= min && prices[index].size <= max);
    }
    assert.equal(await page.locator('.private-pass-art').count(),privateOrigin ? 1 : 0);
    if (privateOrigin) {
      assert.equal(await page.locator('figcaption').filter({hasText:'PARCELAMENTO NÃO VALIDADO'}).count(),1);
      assert.equal(await page.locator('#passe .private-pass-art + .offer').count(),1);
    }
    const sections = [['investimento','#investimento img','#investimento .section-copy'],
      ['faq','#suporte img','#suporte .faq']];
    if (privateOrigin) sections.push(['passe','#passe img','#passe .offer']);
    const dimensions = {};
    for (const [name,imageSelector,textSelector] of sections) {
      const image = await page.locator(imageSelector).boundingBox();
      const text = await page.locator(textSelector).boundingBox();
      const sectionId = name === 'faq' ? 'suporte' : name;
      const section = await page.locator('#'+sectionId).boundingBox();
      const fullWidth = width <= 780 || name === 'passe';
      const share = fullWidth ? 1 : name === 'investimento' ? .65 : .45;
      const measuredShare = fullWidth ? image.width / section.width : image.width / (image.width + text.width);
      assert.ok(Math.abs(measuredShare - share) < .015,name+' width at '+width);
      if (fullWidth) assert.ok(image.y + image.height <= text.y + 1,name+' image order at '+width);
      if (width >= 1440 && name === 'passe') assert.ok(image.width >= 1200 && image.width <= 1400);
      dimensions[name] = [Math.round(image.width),Math.round(image.height)];
    }
    const clipping = await page.locator('.commercial-section :is(h2,p,.channels,.faq)').evaluateAll(elements =>
      elements.filter(element => element.clientWidth > 0 && element.scrollWidth > element.clientWidth + 1).map(element => element.textContent.trim()));
    assert.deepEqual(clipping, []);
    measurements.push({viewport:width, art:dimensions, prices:prices.map(price => price.size)});
    assert.equal(await page.locator('.league-list li').count(), 8);
    assert.equal(await page.locator('.faq details').count(), 16);
    assert.equal(await page.locator('header a[href="#passe"], #fundadores').count(), 0);
    const artURLs = await page.locator(officialArt).evaluateAll(images => images.map(image => image.currentSrc));
    const artBytes = (await Promise.all(artURLs.map(async url => (await (await fetch(url)).arrayBuffer()).byteLength))).reduce((a,b)=>a+b,0);
    assert.ok(artBytes < 2300000);
    if (width === 390) for (const [label, prefix, folder] of [['Operadora','f','avatares-femininos'],['Operador','m','avatares-masculinos']]) {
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
    console.log(width+'px: '+JSON.stringify(dimensions)+'; prices '+prices.map(price => price.size).join('/')+'px; navigation, FAQ, trailer and channels OK');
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
  await writeFile(resolve(outputDir,'medicoes-renderizadas.json'),JSON.stringify(measurements,null,2)+'\n');
} finally {
  await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}
