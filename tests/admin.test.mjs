import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, cp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { hashPassword, verifyPassword, issueSession, readSession } from '../lib/auth.mjs';
import { ROOT, readLocal, saveLocal, validateData } from '../lib/content.mjs';
import { renderSite, writeSite } from '../lib/render.mjs';

const original=(await readLocal()).data;
async function fixture(){const root=await mkdtemp(path.join(tmpdir(),'diego-admin-test-'));for(const rel of ['content/templates','site/about','site/lab','site/work'])await mkdir(path.join(root,rel),{recursive:true});await cp(path.join(ROOT,'content/templates'),path.join(root,'content/templates'),{recursive:true});for(const rel of ['content/projects.json','site/about/index.html','site/lab/index.html'])await cp(path.join(ROOT,rel),path.join(root,rel));return root;}
test('password verification, signed session, expiration and tamper rejection',()=>{
  const hash=hashPassword('test-password-123');assert(verifyPassword('test-password-123',hash));assert(!verifyPassword('wrong',hash));
  const {token}=issueSession('test-secret',1000);assert(readSession(token,'test-secret',1100));assert.equal(readSession(token+'x','test-secret',1100),null);assert.equal(readSession(token,'other',1100),null);assert.equal(readSession(token,'test-secret',1000+8*3600000),null);
});
test('rejects unsafe URLs, duplicate slugs, missing media and oversized text',()=>{
  for(const mutate of [d=>d.projects[0].cover='javascript:alert(1)',d=>d.projects[0].cover='/../private.jpg',d=>d.projects[0].media=[],d=>d.projects[1].slug=d.projects[0].slug,d=>d.cv.url='https://evil.example/cv.pdf',d=>d.projects[0].details='a'.repeat(8001)]){const d=structuredClone(original);mutate(d);assert.throws(()=>validateData(d));}
});
test('renders complete media, safe text, red phrase, next links and replacement CV',async()=>{
  const d=structuredClone(original);d.projects.reverse();d.projects[0].name='A <script>alert(1)</script> $100';d.cv.url='/projects/uploads/new-cv.pdf';const outputs=await renderSite(d);const home=outputs.get('index.html');assert(home.includes('A &lt;script&gt;'));assert(!home.includes('<script>alert(1)</script>'));assert.equal((home.match(/href="\/projects\/uploads\/new-cv.pdf"/g)||[]).length,1);
  d.projects.forEach((p,i)=>{const page=outputs.get(`work/${p.slug}/index.html`);assert.equal((page.match(/<figure\b/g)||[]).length,p.media.length);assert.equal((page.match(/data-next-project-link="true"/g)||[]).length,2);assert.equal((page.match(new RegExp(`href="/work/${d.projects[(i+1)%d.projects.length].slug}"`,'g'))||[]).length,2);assert(page.includes('href="/projects/uploads/new-cv.pdf"'));});
  assert(outputs.get('work/iriscube-reply/index.html').includes('<span style="color:#ff2500">The work is covered by confidentiality agreements</span>'));
  assert(outputs.get('about/index.html').includes('href="/projects/uploads/new-cv.pdf"'));
  for (const [rel, page] of outputs) {
    const url = 'https://diegioooo.it/' + rel.replace(/index\.html$/, '');
    assert(page.includes(`<link rel="canonical" href="${url}">`));
    assert(page.includes(`<meta property="og:url" content="${url}">`));
    assert(!page.includes('content="/images/diego-cogliati-social.jpg"'));
    assert.equal((page.match(/rel="canonical"/g) || []).length, 1);
  }
});
test('persists add, edit, reorder, delete and CV; refuses stale saves and retains history',async()=>{
  const root=await fixture();try{const current=await readLocal(root);const d=structuredClone(current.data);const newProject={...structuredClone(d.projects[0]),id:'test-project',slug:'test-project',name:'Test project'};d.projects.unshift(newProject);d.projects[1].name='Edited name';d.projects.pop();d.cv.url='/projects/uploads/test-cv.pdf';const saved=await saveLocal(d,current.revision,root);assert.equal((await readLocal(root)).data.projects[0].name,'Test project');assert.equal(saved.data.cv.url,d.cv.url);await assert.rejects(saveLocal(d,current.revision,root),e=>e.status===409);await writeSite(saved.data,root);await stat(path.join(root,'site/work/test-project/index.html'));const after=await readLocal(root);after.data.projects.shift();await saveLocal(after.data,after.revision,root);await writeSite(after.data,root);await assert.rejects(stat(path.join(root,'site/work/test-project/index.html')));await stat(path.join(root,'.private/history'));}finally{await rm(root,{recursive:true,force:true});}
});
test('HTTP auth, origin/CSRF protection, file isolation, CV upload and content save',async()=>{
  const root=await fixture();await mkdir(path.join(root,'site/admin'),{recursive:true});await cp(path.join(ROOT,'site/admin/index.html'),path.join(root,'site/admin/index.html'));
  const port=19000+Math.floor(Math.random()*10000);const base=`http://127.0.0.1:${port}`;
  const server=spawn(process.execPath,[path.join(ROOT,'server.mjs')],{cwd:ROOT,env:{...process.env,PORTFOLIO_ROOT:root,PORT:String(port),ADMIN_PASSWORD_HASH:hashPassword('test-password-123'),ADMIN_SESSION_SECRET:'test-secret-with-more-than-thirty-two-characters'}});
  try{
    await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);server.once('exit',code=>reject(new Error(`server exited ${code}`)));});
    const request=(action,body,headers={})=>fetch(`${base}/api/admin?action=${action}`,{method:body===undefined?'GET':'POST',headers:{Origin:base,...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},body:body===undefined?undefined:JSON.stringify(body)});
    assert.equal((await request('content')).status,401);assert.equal((await request('login',{password:'wrong'})).status,401);
    assert.equal((await request('login',{password:'test-password-123'},{Origin:'https://evil.example'})).status,403);
    const login=await request('login',{password:'test-password-123'});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];const session=await login.json();const headers={Cookie:cookie,'X-CSRF-Token':session.csrf};
    const content=await(await request('content',undefined,headers)).json();assert.equal(content.data.projects.length,8);
    assert.equal((await request('save',{data:content.data,revision:content.revision},{Cookie:cookie})).status,403);
    const pdf=Buffer.from('%PDF-1.4\n%%EOF').toString('base64');const upload=await request('upload',{name:'cv.pdf',base64:pdf},headers);assert.equal(upload.status,200);const asset=await upload.json();assert(asset.url.endsWith('.pdf'));
    assert.equal((await request('upload',{name:'cv.pdf',base64:Buffer.from('<script>bad</script>').toString('base64')},headers)).status,400);
    content.data.cv.url=asset.url;content.data.projects[0].name='Changed over HTTP';const saved=await request('save',{data:content.data,revision:content.revision},headers);assert.equal(saved.status,200);const home=await(await fetch(base)).text();assert(home.includes('Changed over HTTP'));assert(home.includes(asset.url));
    assert.equal((await fetch(base+'/.env.local')).status,404);assert.equal((await fetch(base+'/content/projects.json')).status,404);assert.equal((await fetch(base+'/admin/')).status,200);
    const logout=await request('logout',{},headers);assert.equal(logout.status,200);assert(logout.headers.get('set-cookie').includes('Max-Age=0'));
  }finally{if(server.exitCode===null && server.signalCode===null){const exited=new Promise(r=>server.once('exit',r));server.kill();await exited;}await rm(root,{recursive:true,force:true});}
});
