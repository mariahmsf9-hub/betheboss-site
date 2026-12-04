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
  assert.doesNotMatch(publicHtml, /artes-privadas\/|08-comparativo|09-oferta-comercial|10-passe-operacional|09-investir-em-voce|12x de|dados ilustrativos|aria-valuenow/i);
  for (const name of ['08-comparativo.webp','09-oferta-comercial.webp','10-passe-operacional.webp','10-passe-operacional-anual.webp']) {
    assert.equal((await fetch(origin+'/comercial-media/v2/'+name)).status,404);
  }
  if (privateOrigin) {
    assert.equal((await fetch(privateOrigin+'/preparacao-l03/orders-preview/portal.html')).status,404);
    assert.equal((await fetch(origin+'/temporada-previa.js')).status,404);
    const publicPage = await browser.newPage({viewport:{width:320,height:844}});
    await publicPage.goto(origin, {waitUntil:'domcontentloaded'});
    assert.equal(await publicPage.locator('.season-availability, .season-notice, .pass-installment').count(),0);
    assert.equal(await publicPage.locator('#temporada-modelo, #aquisicao-modelo').count(),2);
    assert.equal(await publicPage.locator('script[src="temporada-previa.js"]').count(),0);
    assert.equal(await publicPage.evaluate(() => document.documentElement.scrollWidth),320);
    await publicPage.close();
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
      await page.locator('.pass-commercial').screenshot({path:resolve(outputDir, 'BETHEBOSS-'+width+'-area-comercial.png'),style:screenshotStyle});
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
    assert.equal(artReport.length,privateOrigin ? 9 : 8);
    assert.ok(artReport.every(art => art.loaded && art.proportional));
    assert.equal(await page.locator('.hero-equivalence strong').textContent(),'R$ 0,14');
    assert.doesNotMatch(await page.locator('.hero-copy').textContent(),/49,90/);
    assert.equal(await page.locator('#investimento + #passe + #suporte').count(),1);
    assert.equal(await page.locator('#valor, .value-comparison, .annual-reason, .private-offer-art').count(),0);
    assert.equal(await page.locator('#investimento img, #investimento figure, #passe .offer, #passe .benefits').count(),0);
    assert.equal(await page.locator('#investimento h2').textContent(),'SEU PRÓXIMO NÍVEL COMEÇA AQUI.');
    assert.equal(await page.locator('#investimento .investment-highlight').textContent(),'Invista pouco. Evolua todos os dias.');
    const investment = await page.locator('#investimento').boundingBox();
    const headingLines = await page.locator('#investimento h2').evaluate(heading => {
      const range = document.createRange();
      range.selectNodeContents(heading);
      return range.getClientRects().length;
    });
    if (width >= 1440) {
      assert.ok(investment.width >= 1200 && investment.width <= 1400);
      assert.equal(headingLines,1);
      assert.ok(investment.height < 245,'compact investment section at '+width+'px: '+investment.height+'px');
    }
    const purchase = page.locator('.pass-purchase');
    assert.match(await purchase.textContent(),/R\$ 49,90.*valor total anual/s);
    assert.match(await purchase.textContent(),/365 dias de acesso premium.*Uma única aquisição.*sem renovação automática/s);
    assert.match(await purchase.textContent(),/Compras ainda indisponíveis/);
    const channels = purchase.locator('.channels');
    const buttons = await channels.locator('a').all();
    const [play, direct] = await Promise.all(buttons.map(button => button.boundingBox()));
    assert.ok([play,direct].every(rect => rect.height >= 68 && rect.height <= 80));
    assert.equal(play.width,direct.width);
    assert.ok(play.y + play.height < direct.y);
    assert.equal(play.width,(await channels.boundingBox()).width);
    assert.equal(await channels.locator('.channel-icon, .channel-arrow').count(),4);
    assert.equal(await page.locator('.private-pass-art').count(),privateOrigin ? 1 : 0);
    if (privateOrigin) {
      assert.equal(await page.locator('figcaption').filter({hasText:'PARCELAMENTO NÃO VALIDADO'}).count(),1);
      assert.equal(await page.locator('#passe .private-pass-art + .pass-commercial').count(),1);
      const installment = purchase.locator('.pass-installment');
      assert.equal(await installment.textContent(),'12x de R$ 4,16');
      assert.match(await purchase.locator('.pass-installment-note').textContent(),/sujeito à confirmação/);
      assert.ok(await installment.evaluate(element => parseFloat(getComputedStyle(element).fontSize)) >
        await purchase.locator('.pass-total strong').evaluate(element => parseFloat(getComputedStyle(element).fontSize)));
      const season = page.locator('.pass-commercial > .season-availability');
      assert.match(await season.locator('.season-demo-label').textContent(),/dados ilustrativos, sem vendas reais/);
      const meter = season.getByRole('progressbar');
      const occupied = Number(await meter.getAttribute('aria-valuenow'));
      assert.ok(occupied >= 18 && occupied <= 21);
      assert.equal(Number(await season.locator('[data-season-available]').textContent()) + occupied,50);
      const dial = await season.locator('.season-ring').boundingBox();
      assert.ok(dial.width >= 200 && Math.abs(dial.width-dial.height) < 1);
      const offer = await purchase.boundingBox();
      const terminal = await season.boundingBox();
      if (width > 720) {
        assert.ok(offer.x + offer.width < terminal.x);
        assert.ok(Math.abs(offer.width / (offer.width + terminal.width) - .6) < .015);
      } else {
        assert.ok(offer.y + offer.height < terminal.y);
        assert.ok(Math.abs(offer.width - terminal.width) < 1);
      }
    } else {
      assert.doesNotMatch(await purchase.textContent(),/4,16|12x/);
    }
    assert.equal(await page.locator('.season-notice').count(),0);
    const sections = [['faq','#suporte','#suporte .faq',1000,1200]];
    if (privateOrigin) sections.push(['passe','#passe','#passe .pass-purchase',1200,1400]);
    const dimensions = {};
    for (const [name,sectionSelector,textSelector,min,max] of sections) {
      const image = await page.locator(sectionSelector+' img').boundingBox();
      assert.ok(Math.abs(image.x + image.width / 2 - width / 2) <= 1,name+' centered at '+width);
      if (textSelector) {
        const text = await page.locator(textSelector).boundingBox();
        assert.ok(image.y + image.height <= text.y + 1,name+' image order at '+width);
      }
      if (width >= 1440) assert.ok(image.width >= min && image.width <= max,name+' desktop width');
      if (width <= 780) assert.ok(image.width >= width * .9,name+' mobile width');
      if (width >= 1440 && name === 'faq') assert.ok(image.height >= 330 && image.height <= 400);
      dimensions[name] = [Math.round(image.width),Math.round(image.height)];
    }
    const clipping = await page.locator('.commercial-section :is(h2,p,.channels,.faq)').evaluateAll(elements =>
      elements.filter(element => getComputedStyle(element).clipPath === 'none' &&
        element.clientWidth > 0 && element.scrollWidth > element.clientWidth + 1).map(element => element.textContent.trim()));
    assert.deepEqual(clipping, []);
    const left = page.locator('.faq-column').first();
    const right = page.locator('.faq-column').last();
    assert.equal(await left.locator('details').count(),8);
    assert.equal(await right.locator('details').count(),8);
    assert.equal(await left.locator('summary').last().textContent(),'O aplicativo receberá atualizações?');
    assert.equal(await right.locator('summary').first().textContent(),'Quanto custa o passe anual?');
    assert.match(await page.locator('.faq-support a').getAttribute('href'),/^mailto:/);
    const leftBounds = await left.boundingBox();
    const rightBounds = await right.boundingBox();
    if (width > 780) {
      assert.equal(leftBounds.y,rightBounds.y);
      assert.ok(Math.abs(leftBounds.height - rightBounds.height) <= 24);
      const summary = left.locator('summary').first();
      await summary.focus();
      await summary.press('Enter');
      assert.equal(await left.locator('details[open]').count(),1);
      assert.equal((await right.boundingBox()).height,rightBounds.height);
      await summary.press('Enter');
      assert.equal(await left.locator('details[open]').count(),0);
    } else {
      assert.ok(leftBounds.y + leftBounds.height < rightBounds.y);
    }
    measurements.push({viewport:width, art:dimensions, button:[Math.round(play.width),Math.round(play.height)],
      investment:[Math.round(investment.width),Math.round(investment.height),headingLines], offerColumns:width > 720 && privateOrigin ? 2 : 1});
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
    for (const [channel,id] of [['ADQUIRIR PELA GOOGLE PLAY','canais'],['ADQUIRIR PELO MERCADO PAGO','compra-direta']]) {
      await page.getByRole('link',{name:channel,exact:true}).click();
      assert.notEqual(await page.locator('#'+id).getAttribute('open'),null);
    }
    await page.getByText('Preciso frequentar uma academia?',{exact:true}).click();
    assert.notEqual(await page.getByText('Preciso frequentar uma academia?',{exact:true}).locator('..').getAttribute('open'),null);
    assert.equal(await page.evaluate(() => Array.from(document.links).every(link => !link.hash || link.pathname !== location.pathname || link.hash === '#' || !!document.getElementById(link.hash.slice(1)))),true);
    assert.deepEqual(localErrors, []);
    console.log(width+'px: '+JSON.stringify(dimensions)+'; purchase controls, FAQ, navigation and trailer OK');
    await page.close();
  }
  if (privateOrigin) {
    for (const reducedMotion of ['no-preference','reduce']) {
      const demo = await browser.newPage({viewport:{width:390,height:844},reducedMotion});
      const start = new Date('2026-01-01T12:00:00Z');
      await demo.clock.install({time:start});
      await demo.clock.pauseAt(new Date(start.getTime()+1000));
      await demo.goto(privateOrigin, {waitUntil:'domcontentloaded'});
      const meter = demo.getByRole('progressbar');
      for (const count of [18,19,20,21]) {
        if (count !== 18) await demo.clock.fastForward(5500);
        assert.equal(await meter.getAttribute('aria-valuenow'),String(count));
        assert.equal(await demo.locator('[data-season-available]').textContent(),String(50-count));
        assert.equal(await demo.locator('[data-season-occupied]').textContent(),String(count));
        const render = await demo.locator('.season-availability').evaluate(panel => {
          const gauge = panel.querySelector('.season-ring-sweep');
          const fill = panel.querySelector('.season-fill');
          const number = panel.querySelector('[data-season-available]');
          const indicator = panel.querySelector('.season-indicator');
          return {offset:panel.style.getPropertyValue('--season-ring-offset'), fill:panel.style.getPropertyValue('--season-fill'),
            ringDuration:getComputedStyle(gauge).transitionDuration, fillDuration:getComputedStyle(fill).transitionDuration,
            actualOffset:getComputedStyle(gauge).strokeDashoffset, indicator:getComputedStyle(indicator).animationName,
            numberAnimations:number.getAnimations().length};
        });
        assert.equal(Number(render.offset),100-count*2);
        assert.equal(render.fill,count*2+'%');
        if (reducedMotion === 'reduce') {
          assert.equal(render.actualOffset,(100-count*2)+'px');
          assert.equal(render.ringDuration,'0s');
          assert.equal(render.fillDuration,'0s');
          assert.equal(render.indicator,'none');
          assert.equal(render.numberAnimations,0);
        } else {
          assert.equal(render.ringDuration,'0.55s');
          assert.equal(render.fillDuration,'0.55s');
          assert.equal(render.indicator,'season-pulse');
          if (count !== 18) assert.equal(render.numberAnimations,1);
        }
      }
      await demo.clock.fastForward(60000);
      assert.equal(await meter.getAttribute('aria-valuenow'),'21');
      assert.equal(await demo.locator('.season-notice').count(),0);
      const invalid = await demo.evaluate(async () => {
        const {createSeasonCounter} = await import('/season-counter.js');
        const update = createSeasonCounter(document.querySelector('.season-availability'));
        return [-1,51,1.5,'20'].map(update);
      });
      assert.deepEqual(invalid,[false,false,false,false]);
      assert.equal(await meter.getAttribute('aria-valuenow'),'21');
      console.log('Demo '+reducedMotion+': 32→29 available, synchronized gauges, no loop or buyer notices');
      await demo.close();
    }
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
