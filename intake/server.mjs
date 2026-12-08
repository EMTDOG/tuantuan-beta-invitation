import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';

const upstream = 'https://tuantuan-after-play.https-github-com-nothief-nosad-agent.workers.dev';
const playerOrigin = 'https://emtdog.github.io';
const host = process.env.RENDER_EXTERNAL_HOSTNAME;
const port = Number(process.env.PORT || 10000);
const publicOrigin = host ? 'https://'+host : 'http://localhost:'+port;
const origins = new Set([playerOrigin,publicOrigin]);
const playerPage = (await readFile(new URL('../survey/index.html',import.meta.url),'utf8'))
  .replace(/<meta name="survey-endpoint" content="[^"]+">/, '<meta name="survey-endpoint" content="/api/responses">');
const adminPage = (await readFile(new URL('../survey/admin/index.html',import.meta.url),'utf8'))
  .replace(/connect-src https:\/\/[^;"]+/, "connect-src 'self'")
  .replace(/<meta name="admin-endpoint" content="[^"]+">/, '<meta name="admin-endpoint" content="/api/admin/results">');

async function receive(req,res) {
  const pathname = new URL(req.url,'http://localhost').pathname;
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  function send(status,body,type='application/json;charset=utf-8') {
    res.writeHead(status,{'Content-Type':type});res.end(body);
  }
  if(req.method==='GET' || req.method==='HEAD'){
    if(pathname==='/healthz')return send(200,'{"ready":true}');
    if(['/', '/survey/', '/survey/index.html'].includes(pathname))return send(200,playerPage,'text/html;charset=utf-8');
    if(['/admin/', '/survey/admin/'].includes(pathname))return send(200,adminPage,'text/html;charset=utf-8');
  }
  if(!['/api/responses','/api/admin/results'].includes(pathname))return send(404,'{}');
  if(!origins.has(req.headers.origin))return send(403,'{"error":"请从问卷页打开。"}');
  res.setHeader('Vary','Origin');
  res.setHeader('Access-Control-Allow-Origin',req.headers.origin);
  if(req.method==='OPTIONS'){
    res.setHeader('Access-Control-Allow-Methods','POST');
    res.setHeader('Access-Control-Allow-Headers','Content-Type');return send(204,'');
  }
  if(req.method!=='POST')return send(405,'{}');
  const admin=pathname==='/api/admin/results';
  const type=req.headers['content-type']?.split(';')[0].trim();
  if(!['text/plain','application/json'].includes(type))return send(415,'{}');
  const limit=admin?1024:32000,chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>limit)return send(413,'{"error":"内容过长。"}');chunks.push(chunk);}
  const response=await fetch(upstream+pathname,{method:'POST',redirect:'error',signal:AbortSignal.timeout(18000),
    headers:{Origin:playerOrigin,'Content-Type':admin?'text/plain;charset=UTF-8':'application/json'},body:Buffer.concat(chunks)});
  if(!response.headers.get('content-type')?.includes('application/json'))return send(502,'{"error":"暂未收到收件回执。"}');
  return send(response.status,Buffer.from(await response.arrayBuffer()));
}
createServer((req,res)=>receive(req,res).catch(()=>{
  if(!res.headersSent)res.writeHead(503,{'Content-Type':'application/json;charset=utf-8','Cache-Control':'no-store'});
  res.end('{"error":"收件服务暂时未响应，请保留页面重试。"}');
})).listen(port,'0.0.0.0');
