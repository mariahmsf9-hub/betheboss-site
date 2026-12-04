import {mkdir, copyFile, writeFile} from 'node:fs/promises';
import {dirname, resolve, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {landingAssets,authAssets} from '../public-assets.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
if (args.length !== 1) throw new Error('Informe uma pasta nova e vazia para o pacote.');
const target = resolve(args[0]);
await mkdir(target);
for (const file of [...landingAssets,...authAssets]) {
  const output = join(target,'public',file);
  await mkdir(dirname(output),{recursive:true});
  await copyFile(join(root,file),output);
}
for (const file of ['site-worker.mjs','public-assets.mjs','auth/worker.mjs']) {
  await mkdir(dirname(join(target,file)),{recursive:true});
  await copyFile(join(root,file),join(target,file));
}
const config = {
  name:'betheboss-site',
  main:'site-worker.mjs',
  compatibility_date:'2026-12-04',
  workers_dev:true,
  preview_urls:false,
  assets:{directory:'./public', binding:'ASSETS', html_handling:'none', run_worker_first:true},
  vars:{BTB_AUTH_SUPABASE_URL:'https://geibmkgqhjrzuarfvlzu.supabase.co'},
};
await writeFile(join(target,'wrangler.json'),JSON.stringify(config,null,2)+'\n');
console.log('Pacote criado. O build nao faz upload nem deploy.');
