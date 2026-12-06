import {copyFile,mkdir,writeFile} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {landingAssets,authAssets,zeroAssets} from '../public-assets.mjs';

const source=fileURLToPath(new URL('../',import.meta.url));
if (!process.argv[2]) throw Error('Informe o caminho de uma nova pasta para o candidato.');
const destination=resolve(process.argv[2]);
await mkdir(destination);

async function copy(file,category='') {
  const target=join(destination,category,file);
  await mkdir(dirname(target),{recursive:true});
  await copyFile(join(source,file),target);
}
const workerFiles=['site-worker.mjs','public-assets.mjs','auth/worker.mjs','excluir-conta/route.mjs','operacao-zero/worker.mjs','operacao-zero/authorization-email.mjs'];
const otherAssets=['privacidade/index.html','excluir-conta/index.html','excluir-conta/exclusao.js','excluir-conta/exclusao.css'];
await Promise.all([
  ...workerFiles.map(file=>copy(file)),
  ...[...new Set([...landingAssets,...authAssets,...zeroAssets,...otherAssets])].map(file=>copy(file,'public')),
]);
const model={
  name:'betheboss-site',main:'site-worker.mjs',compatibility_date:'2026-12-04',keep_vars:true,
  assets:{directory:'./public',binding:'ASSETS',run_worker_first:true},
  vars:{BTB_ZERO_ENABLED:'false',BTB_ZERO_HOST:'bethebossapp.com.br',BTB_ZERO_URL:'https://geibmkgqhjrzuarfvlzu.supabase.co'},
  triggers:{crons:['15 6 * * *']},
};
await writeFile(join(destination,'wrangler.producao.modelo.json'),JSON.stringify(model,null,2)+'\n',{flag:'wx'});
console.log(destination);
