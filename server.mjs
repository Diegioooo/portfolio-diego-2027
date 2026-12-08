import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { ROOT, readLocal } from './lib/content.mjs';
import { renderSite } from './lib/render.mjs';

try { process.loadEnvFile(path.join(ROOT,'.env.local')); } catch(error) { if(error.code!=='ENOENT')throw error; }
process.env.PORTFOLIO_LOCAL='1';
const {default:admin}=await import('./api/admin.mjs');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.mp4':'video/mp4','.pdf':'application/pdf','.woff2':'font/woff2','.glb':'model/gltf-binary','.ico':'image/x-icon'};
const SITE=path.join(ROOT,'site');let cacheRevision='',cachePages;
const server=http.createServer(async(req,res)=>{
  try{
    const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    if(pathname==='/api/admin')return await admin(req,res);
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return;}
    res.setHeader('X-Content-Type-Options','nosniff');
    if(pathname.startsWith('/admin')){
      res.setHeader('Cache-Control','no-store');res.setHeader('X-Robots-Tag','noindex, nofollow');res.setHeader('X-Frame-Options','DENY');
      res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data: https://*.public.blob.vercel-storage.com; media-src 'self' blob: https://*.public.blob.vercel-storage.com; connect-src 'self' https://*.blob.vercel-storage.com https://*.vercel-storage.com; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
    }
    if(pathname.split('/').some(s=>s.startsWith('.')) || pathname.includes('\\')){res.writeHead(404);res.end();return;}
    if(pathname==='/' || /^\/work\/[a-z0-9-]+\/?$/.test(pathname) || ['/about','/about/','/lab','/lab/'].includes(pathname)){
      const current=await readLocal();
      if(cacheRevision!==current.revision){cachePages=await renderSite(current.data);cacheRevision=current.revision;}
      const rel=pathname==='/'?'index.html':pathname.replace(/^\//,'').replace(/\/$/,'')+'/index.html';
      if(cachePages.has(rel)){res.setHeader('Content-Type',types['.html']);res.setHeader('Cache-Control','no-cache');res.end(req.method==='HEAD'?undefined:cachePages.get(rel));return;}
    }
    let file=path.resolve(SITE,'.'+pathname);
    if(!file.startsWith(SITE+path.sep) && file!==SITE){res.writeHead(404);res.end();return;}
    let info=await stat(file);if(info.isDirectory()){file=path.join(file,'index.html');info=await stat(file);}
    if(!info.isFile())throw Object.assign(new Error('Not found'),{code:'ENOENT'});
    res.setHeader('Content-Type',types[path.extname(file).toLowerCase()] || 'application/octet-stream');
    res.setHeader('Accept-Ranges','bytes');
    const range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
    if(range){const start=Number(range[1]),end=Math.min(range[2]?Number(range[2]):info.size-1,info.size-1);if(start>end || start>=info.size){res.writeHead(416,{'Content-Range':`bytes */${info.size}`});res.end();return;}res.writeHead(206,{'Content-Range':`bytes ${start}-${end}/${info.size}`,'Content-Length':end-start+1});if(req.method==='HEAD')res.end();else createReadStream(file,{start,end}).pipe(res);return;}
    res.setHeader('Content-Length',info.size);if(req.method==='HEAD')res.end();else createReadStream(file).pipe(res);
  }catch(error){res.statusCode=error.code==='ENOENT'?404:500;res.end(res.statusCode===404?'Pagina non trovata':'Impossibile aprire la pagina.');}
});
const port=Number(process.env.PORT || 8765);
server.listen(port,'127.0.0.1',()=>console.log(`Sito: http://localhost:${port}/\nAmministrazione: http://localhost:${port}/admin/`));
