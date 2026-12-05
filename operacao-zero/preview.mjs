import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import worker from '../site-worker.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)).replace(/[\\/]$/,'');
const origin='http://127.0.0.1:4302';
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.mjs':'text/javascript; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp',
  '.ttf':'font/ttf','.txt':'text/plain; charset=utf-8'};
const env={
  BTB_ZERO_ENABLED:'true',
  BTB_ZERO_URL:'https://hmpahntzlqtegfhqmgbq.supabase.co',
  BTB_ZERO_PUBLIC_KEY:process.env.BTB_ZERO_PUBLIC_KEY,
  BTB_ZERO_SERVER_KEY:process.env.BTB_ZERO_SERVER_KEY,
  BTB_ZERO_RATE_SECRET:process.env.BTB_ZERO_RATE_SECRET,
  ASSETS:{async fetch(request) {
    const path=resolve(root,'.'+decodeURIComponent(new URL(request.url).pathname));
    if (!path.startsWith(root+sep)) return new Response(null,{status:404});
    try {
      return new Response(request.method==='HEAD' ? null : await readFile(path),
        {headers:{'Content-Type':types[extname(path)]||'application/octet-stream'}});
    } catch {return new Response(null,{status:404});}
  }},
};
createServer(async (incoming,outgoing)=>{
  try {
    const request=new Request(origin+incoming.url,{method:incoming.method,headers:incoming.headers,
      ...(incoming.method==='GET'||incoming.method==='HEAD' ? {} : {body:incoming,duplex:'half'})});
    const result=await worker.fetch(request,env);
    outgoing.writeHead(result.status,{...Object.fromEntries(result.headers),'Cache-Control':'no-store'});
    outgoing.end(Buffer.from(await result.arrayBuffer()));
  } catch {outgoing.writeHead(500).end();}
}).on('error',problem=>{
  if (problem.code==='EADDRINUSE') console.log('Previa ja disponivel em '+origin+'/alistamento');
  else {console.error(problem.message);process.exitCode=1;}
}).listen(4302,'127.0.0.1',()=>{
  console.log('Alistamento: '+origin+'/alistamento');
  console.log('Central de Comando: '+origin+'/admin');
});
