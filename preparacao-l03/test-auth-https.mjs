import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {chromium} = require(process.env.BTB_PLAYWRIGHT_MODULE || 'playwright');
const android = process.env.BTB_L035D_ANDROID === '1';
const androidSerial = process.env.BTB_L035D_ANDROID_SERIAL || 'emulator-5556';
const browser = android
  ? await chromium.connectOverCDP('http://127.0.0.1:9225')
  : await chromium.launch({headless:true,channel:'chrome'});
const site = 'https://auth-preview.bethebossapp.com.br';
const backend = 'https://hmpahntzlqtegfhqmgbq.supabase.co';
const cases = JSON.parse(process.env.BTB_L035D_CASES || '[]');
assert.ok(cases.length === 5 || (cases.length === 1 && cases[0].type === "invite"));

function topActivity() {
  return execFileSync('adb',['-s',androidSerial,'shell','dumpsys','activity','activities'],{encoding:'utf8'})
    .split('\n').find(line => /mResumedActivity|topResumedActivity/.test(line) && line.includes('com.betheboss.app'));
}

async function androidReturn(page) {
  const link = page.locator('#return');
  assert.equal(await link.getAttribute('href'), 'intent://auth/return#Intent;scheme=betheboss-commercial;package=com.betheboss.app;end');
  assert.equal(await link.isVisible(), true);
  const uiPath = '/sdcard/btb-l035d-return-ui.xml';
  try {
    execFileSync('adb',['-s',androidSerial,'shell','uiautomator','dump',uiPath],{timeout:8000,stdio:'ignore'});
    const ui = execFileSync('adb',['-s',androidSerial,'shell','cat',uiPath],{encoding:'utf8',timeout:5000});
    const target = /<node\b[^>]*text="Abrir o aplicativo"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(ui);
    if (!target) throw new Error('return control unavailable');
    const x = Math.round((Number(target[1])+Number(target[3]))/2);
    const y = Math.round((Number(target[2])+Number(target[4]))/2);
    execFileSync('adb',['-s',androidSerial,'shell','input','tap',String(x),String(y)],{stdio:'ignore'});
  } catch {
    await link.click();
  }
  for (let i=0;i<12;i++) {
    const resumed = topActivity();
    if (resumed && /MainActivity/.test(resumed)) return;
    await new Promise(resolve => setTimeout(resolve,500));
  }
  throw new Error('native return failed');
}

const context = android ? browser.contexts()[0] : await browser.newContext();
let last = 'initial';
let step = 'browser context';
try {
  for (const item of cases) {
    last = item.path + (item.partial ? ' partial' : '');
    const url = site + '/auth/' + item.path + '#token_hash=' + item.proof;
    step = 'opening link';
    let page;
    if (android) {
      const before = new Map(context.pages().map(tab => [tab, tab.url()]));
      execFileSync('adb',['-s',androidSerial,'shell','am','start','-a','android.intent.action.VIEW','-d',url,'-p','com.android.chrome'],{stdio:'ignore'});
      for (let attempt=0;attempt<35 && !page;attempt++) {
        page = context.pages().find(tab => tab.url().startsWith(site + '/auth/' + item.path) &&
          (!before.has(tab) || before.get(tab) !== tab.url()));
        if (!page) await new Promise(resolve => setTimeout(resolve,500));
      }
    } else page = await context.newPage();
    assert.ok(page);
    try {
      let verifies = 0;
      page.on('request', req => {
        if (req.method() === 'POST' && req.url() === backend+'/auth/v1/verify') {
          assert.equal(req.postDataJSON().type,item.type);
          assert.deepEqual(Object.keys(req.postDataJSON()).sort(),['token_hash','type']);
          verifies++;
        }
      });
      step = 'HTTPS navigation';
      if (!android) {
        const response = await page.goto(url);
        assert.equal(response.status(),200);
        assert.match(await response.headerValue('content-security-policy'),/frame-ancestors 'none'/);
      }
      step = 'form and fragment';
      await page.locator('#verify').waitFor({state:'visible',timeout:10000});
      assert.equal(new URL(page.url()).hash,'');
      assert.equal(verifies,0);
      step = 'verify action';
      await page.locator('#verify').click();
      if (item.password) {
        step = 'password form';
        const form = page.locator('#password-form');
        await form.waitFor({state:'visible',timeout:10000});
        await form.locator('[name=password]').fill(item.password);
        await form.locator('[name=confirmation]').fill(item.password);
        step = 'password confirmation';
        if (android) await form.locator('[name=confirmation]').press('Enter');
        else await form.locator('button').click();
      }
      step = 'state from Supabase';
      await page.locator('#status').filter({hasText:item.expect}).waitFor({timeout:12000});
      assert.equal(verifies,1);
      assert.deepEqual(await page.evaluate(() => [localStorage.length,sessionStorage.length]),[0,0]);
      step = 'native return';
      if (android) await androidReturn(page);
      console.log('PASS HTTPS '+(android ? 'Android '+last+' and native return' : last));
    } finally { if (!android) await page.close(); }
  }
} catch {
  console.error('FAIL HTTPS '+(android ? 'Android ' : '')+last+' at '+step+'; sensitive URL omitted.');
  process.exitCode=1;
} finally {
  if (!android) await context.close();
  await browser.close();
}
