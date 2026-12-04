import {createServer} from 'node:http';
import {readFile, mkdir} from 'node:fs/promises';
import {resolve, sep, extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const [, , projectDir, outputDir, playwrightEntry, chromePath] = process.argv;
const {chromium} = await import(pathToFileURL(playwrightEntry).href);
const types = {'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.png':'image/png','.jpg':'image/jpeg'};
const root = resolve(projectDir);
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const path = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!path.startsWith(root + sep) || !types[extname(path)]) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {'content-type':types[extname(path)]}).end(await readFile(path));
  } catch {
    response.end();
  }
});
await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen));
const origin = 'http://127.0.0.1:' + server.address().port;
await mkdir(outputDir, {recursive:true});
const browser = await chromium.launch({executablePath:chromePath, headless:true});
try {
  for (const width of [320, 390, 768, 1440]) {
    const page = await browser.newPage({viewport:{width,height:width > 800 ? 1000 : 844}});
    const localErrors = [];
    page.on('pageerror', error => localErrors.push(error.message));
    page.on('response', response => {
      if (response.url().startsWith(origin) && response.status() >= 400) localErrors.push(response.url());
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
    await page.goto(origin, {waitUntil:'domcontentloaded'});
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
    await page.getByRole('button',{name:'Operadora',exact:true}).click();
    for (const name of ['Recruta','Soldado','Cabo','3º Sargento','2º Sargento','1º Sargento','Subtenente','Tenente','BOSS']) {
      await page.getByRole('button',{name,exact:true}).click();
      assert.equal(await page.locator('#rank-image').getAttribute('alt'), 'Operadora '+name);
      await page.locator('#rank-image').evaluate(image => image.decode());
    }
    await page.getByRole('button',{name:'Operador',exact:true}).click();
    await page.locator('#rank-image').evaluate(image => image.decode());
    await page.getByRole('link',{name:'Mercado Pago',exact:true}).click();
    assert.notEqual(await page.locator('#compra-direta').getAttribute('open'), null);
    assert.equal(await page.evaluate(() => Array.from(document.links).every(link => !link.hash || link.pathname !== location.pathname || link.hash === '#' || !!document.getElementById(link.hash.slice(1)))), true);
    assert.deepEqual(localErrors, []);
    console.log(width+'px: layout, trailer controls, 9 ranks, channel navigation and links OK');
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}
