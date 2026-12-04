import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.BTB_PLAYWRIGHT_MODULE || 'playwright');
const worker = (await import('../auth/worker.mjs')).default;
const env = {
  BTB_AUTH_SUPABASE_URL: 'https://hmpahntzlqtegfhqmgbq.supabase.co',
  BTB_AUTH_PUBLISHABLE_KEY: process.env.BTB_STAGE_BROWSER_KEY,
  ASSETS: {
    async fetch(request) {
      const path = new URL(request.url).pathname;
      const mime = { '/auth/index.html': 'text/html; charset=utf-8', '/auth/auth.mjs':'text/javascript; charset=utf-8', '/auth/auth.css':'text/css', '/comercial-media/logo-oficial.png':'image/png' };
      if (!Object.hasOwn(mime,path)) return new Response(null,{status:404});
      return new Response(await readFile(join(process.cwd(),path)),{headers:{'Content-Type':mime[path]}});
    },
  },
};
const server = createServer(async (req,res) => {
  const request = new Request('http://127.0.0.1' + req.url);
  const response = req.url === '/comercial-media/logo-oficial.png' ? await env.ASSETS.fetch(request) : await worker.fetch(request,env);
  res.writeHead(response.status,Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
let browser, page;
try {
  browser = await chromium.launch({headless:true,channel:'chrome'});
  page = await browser.newPage();
  const origin = 'http://127.0.0.1:' + server.address().port;
  const hash = process.env.BTB_STAGE_BROWSER_PROOF;
  if (!hash || !env.BTB_AUTH_PUBLISHABLE_KEY) throw new Error();
  const link = origin + '/auth/confirmacao#token_hash=' + hash;
  let verifyingCalls = 0;
  page.on('request', request => {
    if (request.method() === 'POST' && request.url() === env.BTB_AUTH_SUPABASE_URL + '/auth/v1/verify') verifyingCalls++;
  });
  await page.goto(link);
  await page.locator('#verify').waitFor({state:'visible',timeout:8000});
  if (verifyingCalls !== 0) throw new Error();
  await page.locator('#verify').click();
  await page.locator('#status').filter({hasText:'Cadastro confirmado'}).waitFor({timeout:10000});
  if (new URL(page.url()).hash || verifyingCalls !== 1) throw new Error();
  await page.goto(link);
  await page.locator('#verify').click();
  await page.locator('#status').filter({hasText:'expirou'}).waitFor({timeout:10000});
  console.log('PASS: real browser against staging Auth; explicit signup confirmation, fragment cleared, reuse refused.');
} catch {
  if (page) console.error('Last displayed state: ' + await page.locator('#status').textContent({timeout:300}).catch(() => 'unavailable'));
  console.error('FAIL: real browser against staging Auth (details withheld to avoid logging link or credentials).');
  process.exitCode=1;
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
