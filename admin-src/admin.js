import { upload } from '@vercel/blob/client';

const $=id=>document.getElementById(id);
let state=null, revision='', session=null, selected='', dirty=false, busy=false, fresh=new Set();
const fields=['name','details','role','year','industry','link','linkLabel','highlight'];
const project=()=>state?.projects.find(p=>p.id===selected);
function status(text,type=''){ $('status').textContent=text;$('status').className=type; }
function markDirty(){dirty=true;$('dirty').hidden=false;}
function setBusy(value){busy=value;for(const e of document.querySelectorAll('button,input,textarea'))e.disabled=value;for(const e of document.querySelectorAll('.upload-button'))e.classList.toggle('disabled',value);}
async function api(action,body){
  const res=await fetch(`/api/admin?action=${action}`,{method:body===undefined?'GET':'POST',credentials:'same-origin',headers:body===undefined?{}:{'Content-Type':'application/json','X-CSRF-Token':session?.csrf || ''},body:body===undefined?undefined:JSON.stringify(body)});
  let data;try{data=await res.json();}catch{throw new Error('Il server non ha risposto. Riprova.');}
  if(!res.ok){if(res.status===401 && action!=='login')showLogin();throw new Error(data.error || 'Operazione non completata.');}return data;
}
function showLogin(){state=null;session=null;$('panel').hidden=true;$('actions').hidden=true;$('login').hidden=false;$('password').focus();}
async function enter(s){session=s;const result=await api('content');state=result.data;revision=result.revision;selected=state.projects[0]?.id;dirty=false;$('dirty').hidden=true;$('login').hidden=true;$('panel').hidden=false;$('actions').hidden=false;$('publish').textContent=s.mode==='local'?'Salva modifiche':'Pubblica modifiche';$('mode-note').textContent=s.mode==='local'?'Le modifiche salvate aggiornano il sito sul tuo computer.':'La pubblicazione aggiorna il sito su Vercel. Il sito attuale resta visibile durante l’aggiornamento.';render();status('');}
function element(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
function button(text,label,action){const b=element('button','',text);b.type='button';b.setAttribute('aria-label',label);b.addEventListener('click',action);return b;}
function move(array,index,delta){const target=index+delta;if(target<0 || target>=array.length)return;[array[index],array[target]]=[array[target],array[index]];markDirty();}
function renderList(){
  $('projects').replaceChildren();$('count').textContent=`(${state.projects.length})`;
  state.projects.forEach((p,i)=>{const li=element('li',`project-row${p.id===selected?' selected':''}`);const select=button(p.name || 'Nuovo progetto',`Modifica ${p.name}`,()=>{selected=p.id;render();});select.className='select-project';select.append(element('span','',p.year));const order=element('div','reorder');for(const [delta,text] of [[-1,'↑'],[1,'↓']]){const b=button(text,`${delta<0?'Sposta su':'Sposta giù'} ${p.name}`,()=>{move(state.projects,i,delta);renderList();});b.disabled=delta<0?i===0:i===state.projects.length-1;order.append(b);}li.append(select,order);$('projects').append(li);});
}
function renderMedia(){
  const p=project();$('media-list').replaceChildren();
  p.media.forEach((m,i)=>{const row=element('div','media-row');const preview=element(m.type==='video'?'video':'img');preview.src=m.url;if(m.type==='video'){preview.muted=true;preview.preload='metadata';preview.controls=true;}else preview.alt=m.alt;
    const info=element('div');const name=decodeURIComponent(m.url.split('/').pop());info.append(element('small','',`${i+1}. ${m.type==='video'?'Video':'Immagine'} · ${name.length>42?name.slice(0,39)+'…':name}`));const alt=element('input');alt.value=m.alt;alt.maxLength=400;alt.setAttribute('aria-label',`Descrizione contenuto ${i+1}`);alt.addEventListener('input',()=>{m.alt=alt.value;markDirty();});info.append(alt);
    const actions=element('div','media-actions');for(const [delta,text] of [[-1,'↑'],[1,'↓']]){const b=button(text,`Sposta ${delta<0?'su':'giù'} contenuto ${i+1}`,()=>{move(p.media,i,delta);renderMedia();});b.disabled=delta<0?i===0:i===p.media.length-1;actions.append(b);}actions.append(button('×',`Rimuovi contenuto ${i+1}`,()=>{p.media.splice(i,1);markDirty();renderMedia();}));row.append(preview,info,actions);$('media-list').append(row);
  });
}
function render(){const p=project();renderList();$('cv-current').href=state.cv.url;for(const key of fields)$(key).value=p[key] || '';$('editor-title').textContent=p.name || 'Nuovo progetto';$('project-address').textContent=`/work/${p.slug}/`;$('cover-preview').hidden=!p.cover;if(p.cover)$('cover-preview').src=p.cover;else $('cover-preview').removeAttribute('src');renderMedia();}
for(const key of fields)$(key).addEventListener('input',()=>{const p=project();p[key]=$(key).value;if(key==='year' && p.homeYear)p.homeYear=p.year;if(key==='name'){if(fresh.has(p.id)){const slug=p.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'progetto';const suffix=p.id.split('-').pop();fresh.delete(p.id);p.id=p.slug=`${slug}-${suffix}`;fresh.add(p.id);selected=p.id;$('project-address').textContent=`/work/${p.slug}/`;}$('editor-title').textContent=p.name;renderList();}markDirty();});
$('editor').addEventListener('submit',e=>e.preventDefault());
$('login-form').addEventListener('submit',async e=>{e.preventDefault();setBusy(true);try{const s=await api('login',{password:$('password').value});$('password').value='';await enter(s);}catch(err){status(err.message,'error');}finally{setBusy(false);}});
$('logout').addEventListener('click',async()=>{if(dirty&&!confirm('Uscire senza salvare le modifiche?'))return;try{await api('logout',{});dirty=false;showLogin();status('Hai effettuato l’uscita.');}catch(e){status(e.message,'error');}});
$('add').addEventListener('click',()=>{const id=`nuovo-progetto-${crypto.randomUUID().slice(0,8)}`;state.projects.push({id,slug:id,name:'Nuovo progetto',details:'',role:'',year:String(new Date().getFullYear()),industry:'',cover:'',media:[],link:'',linkLabel:'',highlight:''});selected=id;fresh.add(id);markDirty();render();$('name').focus();$('name').select();});
$('delete').addEventListener('click',()=>{if(state.projects.length===1){status('Mantieni almeno un progetto nel portfolio.','error');return;}const p=project();if(!confirm(`Eliminare “${p.name}”? La rimozione diventerà effettiva al salvataggio.`))return;state.projects=state.projects.filter(x=>x.id!==p.id);selected=state.projects[0].id;markDirty();render();});
function validate(){for(const p of state.projects){if(!p.name.trim()||!p.details.trim()||!p.role.trim()||!p.year.trim()||!p.industry.trim()||!p.cover||!p.media.length){selected=p.id;render();throw new Error(`Completa i testi, la copertina e almeno un’immagine o video di “${p.name}”.`);}if(p.link&&!/^https:\/\//.test(p.link))throw new Error(`Il link di “${p.name}” deve iniziare con https://.`);}}
$('publish').addEventListener('click',async()=>{try{validate();}catch(e){status(e.message,'error');return;}setBusy(true);status(session.mode==='local'?'Salvataggio…':'Pubblicazione in corso…');try{const result=await api('save',{data:state,revision});state=result.data;revision=result.revision;dirty=false;fresh.clear();$('dirty').hidden=true;render();status(result.publication==='deploying'?'Modifiche salvate. Vercel sta aggiornando il sito: controlla l’esito nella dashboard Vercel.':'Modifiche salvate. Il sito locale è aggiornato.','success');}catch(e){status(e.message,'error');}finally{setBusy(false);}});
async function metadata(file){return new Promise(resolve=>{const video=file.type==='video/mp4';const e=document.createElement(video?'video':'img');const url=URL.createObjectURL(file);const done=()=>{const result={width:video?e.videoWidth:e.naturalWidth,height:video?e.videoHeight:e.naturalHeight};URL.revokeObjectURL(url);resolve(result);};e[video?'onloadedmetadata':'onload']=done;e.onerror=()=>{URL.revokeObjectURL(url);resolve({width:1920,height:1080});};e.src=url;});}
function base64(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});}
async function sendFile(file){
  if(file.size>250*1024*1024)throw new Error('Ogni file può pesare al massimo 250 MB.');
  if(!session.uploads)throw new Error('Collega Vercel Blob nelle impostazioni del progetto per caricare i file.');
  if(session.mode==='local'){status(`Caricamento di ${file.name}…`);return (await api('upload',{name:file.name,base64:await base64(file)})).url;}
  const ext=file.name.split('.').pop().toLowerCase();const result=await upload(`portfolio/${crypto.randomUUID()}.${ext}`,file,{access:'public',handleUploadUrl:'/api/admin?action=blob',headers:{'X-CSRF-Token':session.csrf},multipart:file.size>4*1024*1024,onUploadProgress:({percentage})=>status(`Caricamento di ${file.name}: ${Math.round(percentage)}%`)});return result.url;
}
for(const [id,kind] of [['cover-file','cover'],['media-files','media'],['cv-file','cv']])$(id).addEventListener('change',async()=>{
  const files=[...$(id).files];if(!files.length)return;const p=project();setBusy(true);try{for(const file of files){const allowed=kind==='cv'?['application/pdf']:kind==='cover'?['image/jpeg','image/png','image/webp']:['image/jpeg','image/png','image/webp','video/mp4'];if(!allowed.includes(file.type))throw new Error('Formato non supportato per questo campo.');const dimensions=kind==='cv'?{}:await metadata(file);const url=await sendFile(file);if(kind==='cover')p.cover=url;else if(kind==='cv'){state.cv.url=url;$('cv-name').textContent=`Nuovo CV: ${file.name}. Salva per applicarlo al sito.`;}else p.media.push({url,type:file.type==='video/mp4'?'video':'image',...dimensions,alt:p.name});markDirty();}render();status('File caricato. Salva le modifiche per applicarlo al sito.','success');}catch(e){status(e.message,'error');}finally{$(id).value='';setBusy(false);}
});
window.addEventListener('beforeunload',e=>{if(dirty||busy){e.preventDefault();e.returnValue='';}});
try{const s=await api('session');if(s.authenticated)await enter(s);else{showLogin();status('');}}catch(e){showLogin();status(e.message,'error');}
