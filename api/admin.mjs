import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { cookie, getSession, requireSession, requireOrigin, issueSession, sessionSecret, verifyPassword } from '../lib/auth.mjs';
import { ROOT, readLocal, saveLocal } from '../lib/content.mjs';
import { readRemote, saveRemote } from '../lib/github.mjs';
import { writeSite } from '../lib/render.mjs';

export const config = { api: { bodyParser: false } };
const attempts=new Map();
export async function readBody(req, max=1024*1024) {
  if (Number(req.headers['content-length'] || 0)>max) throw Object.assign(new Error('Il file è troppo grande.'),{status:413});
  if (req.body !== undefined) {
    const body = typeof req.body === 'string' || Buffer.isBuffer(req.body) ? JSON.parse(req.body.toString()) : req.body;
    if (Buffer.byteLength(JSON.stringify(body))>max) throw Object.assign(new Error('Richiesta troppo grande.'),{status:413});
    return body;
  }
  const chunks=[];let size=0;
  for await (const chunk of req) { size+=chunk.length;if(size>max) throw Object.assign(new Error('Richiesta troppo grande.'),{status:413});chunks.push(chunk); }
  try {return JSON.parse(Buffer.concat(chunks).toString() || '{}');} catch {throw Object.assign(new Error('Dati non validi.'),{status:400});}
}
const send=(res,status,data)=>{res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(data));};
export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Robots-Tag','noindex, nofollow');res.setHeader('X-Content-Type-Options','nosniff');
  const local=process.env.PORTFOLIO_LOCAL === '1';
  const action=new URL(req.url,'http://localhost').searchParams.get('action') || 'session';
  try {
    if(req.method==='GET') {
      if(action==='session') {
        const session=getSession(req);
        return send(res,200,{authenticated:!!session,csrf:session?.csrf,mode:local?'local':'vercel',uploads:local || !!process.env.BLOB_READ_WRITE_TOKEN});
      }
      requireSession(req);
      if(action==='content') return send(res,200,await (local?readLocal():readRemote()));
      return send(res,404,{error:'Operazione non trovata.'});
    }
    if(req.method!=='POST') return send(res,405,{error:'Metodo non consentito.'});
    // Completion webhooks are independently authenticated by the Blob SDK.
    if(action==='blob') {
      const body=await readBody(req);
      const {handleUpload}=await import('@vercel/blob/client');
      const result=await handleUpload({request:req,body,onBeforeGenerateToken:async pathname=>{
        requireOrigin(req);requireSession(req,true);
        if(!/^portfolio\/[a-f0-9-]+\.(jpg|jpeg|png|webp|mp4|pdf)$/i.test(pathname)) throw new Error('Invalid upload path');
        return {allowedContentTypes:['image/jpeg','image/png','image/webp','video/mp4','application/pdf'],maximumSizeInBytes:250*1024*1024,addRandomSuffix:true,validUntil:Date.now()+15*60*1000};
      },onUploadCompleted:async()=>{}});
      return send(res,200,result);
    }
    requireOrigin(req);
    if(action==='login') {
      sessionSecret();
      const key=local?req.socket.remoteAddress:(req.headers['x-real-ip'] || req.socket.remoteAddress);
      const now=Date.now();const previous=attempts.get(key);
      if(attempts.size>1000) for(const [k,v] of attempts) if(v.until<now) attempts.delete(k);
      if(previous?.until>now && previous.count>=5) return send(res,429,{error:'Troppi tentativi. Riprova tra 15 minuti.'});
      const body=await readBody(req,4096);
      if(typeof body.password!=='string' || body.password.length>256 || !verifyPassword(body.password,process.env.ADMIN_PASSWORD_HASH)) {
        attempts.set(key,{count:previous?.until>now ? previous.count+1 : 1,until:now+15*60*1000});
        return send(res,401,{error:'Password non corretta.'});
      }
      attempts.delete(key);
      const {token,session}=issueSession(sessionSecret());res.setHeader('Set-Cookie',cookie(token,local));
      return send(res,200,{authenticated:true,csrf:session.csrf,mode:local?'local':'vercel',uploads:local || !!process.env.BLOB_READ_WRITE_TOKEN});
    }
    requireSession(req,true);
    if(action==='logout') {res.setHeader('Set-Cookie',cookie('',local));return send(res,200,{ok:true});}
    if(action==='save') {
      const body=await readBody(req);
      const result=await (local?saveLocal(body.data,body.revision):saveRemote(body.data,body.revision));
      if(local) await writeSite(result.data);
      return send(res,200,result);
    }
    if(action==='upload' && local) {
      const body=await readBody(req,350*1024*1024);
      const ext=String(body.name || '').split('.').pop().toLowerCase();
      const mime={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',mp4:'video/mp4',pdf:'application/pdf'}[ext];
      if(!mime || typeof body.base64!=='string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(body.base64)) throw Object.assign(new Error('Formato non supportato. Usa JPG, PNG, WebP, MP4 o PDF.'),{status:400});
      const bytes=Buffer.from(body.base64,'base64');
      if(!bytes.length || bytes.length>250*1024*1024) throw Object.assign(new Error('Dimensione file non valida (massimo 250 MB).'),{status:400});
      const valid=ext==='pdf'?bytes.subarray(0,5).toString()==='%PDF-':ext==='mp4'?bytes.subarray(4,8).toString()==='ftyp':['jpg','jpeg'].includes(ext)?bytes[0]===255&&bytes[1]===216:ext==='png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP';
      if(!valid) throw Object.assign(new Error('Il contenuto del file non corrisponde al formato.'),{status:400});
      const name=`${randomUUID()}.${ext}`;const folder=path.join(ROOT,'site/projects/uploads');await mkdir(folder,{recursive:true});await writeFile(path.join(folder,name),bytes,{flag:'wx'});
      return send(res,200,{url:`/projects/uploads/${name}`});
    }
    return send(res,404,{error:'Operazione non trovata.'});
  } catch(error) {
    // Never log passwords, tokens or request bodies.
    if(!error.status) console.error('Admin request failed:',error.name);
    return send(res,error.status || 500,{error:error.status ? error.message : 'Operazione non completata. Riprova o controlla la configurazione.'});
  }
}
