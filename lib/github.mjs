import { CONTENT, validateData } from './content.mjs';

const conflict = () => Object.assign(new Error('I contenuti sono cambiati. Ricarica il pannello prima di pubblicare.'), {status:409});
function config() {
  const {GITHUB_TOKEN:token, GITHUB_REPOSITORY:repository, GITHUB_BRANCH:branch='main', GITHUB_CONTENT_PREFIX:prefix=''} = process.env;
  if (!token || !/^[\w.-]+\/[\w.-]+$/.test(repository || '')) throw Object.assign(new Error('Collega il repository GitHub nelle impostazioni Vercel per pubblicare.'), {status:503});
  if (prefix.includes('..') || prefix.startsWith('/')) throw new Error('Invalid repository prefix');
  return {token,repository,branch,prefix:prefix.replace(/\/$/,'')};
}
async function request(c, route, body, method) {
  const res = await fetch(`https://api.github.com/repos/${c.repository}/${route}`, {method:method || (body ? 'POST' : 'GET'), headers:{Authorization:`Bearer ${c.token}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','Content-Type':'application/json'}, body:body ? JSON.stringify(body) : undefined, signal:AbortSignal.timeout(20000)});
  if (!res.ok) {
    if ([409,422].includes(res.status)) throw conflict();
    throw Object.assign(new Error('GitHub non ha completato il salvataggio. Verifica collegamento e permessi, poi riprova.'), {status:502});
  }
  return res.json();
}
export async function readRemote() {
  const c=config();
  const ref=await request(c,`git/ref/heads/${encodeURIComponent(c.branch)}`);
  const sha=ref.object.sha;
  const file=await request(c,`contents/${[c.prefix,CONTENT].filter(Boolean).join('/')}?ref=${sha}`);
  if (!file.content) throw new Error('Content file missing');
  return {data:JSON.parse(Buffer.from(file.content,'base64').toString('utf8')),revision:sha};
}
export async function saveRemote(data, expectedRevision) {
  const c=config();
  const current=await readRemote();
  if (current.revision !== expectedRevision) throw conflict();
  const valid=validateData(data);
  const parent=await request(c,`git/commits/${current.revision}`);
  const blob=await request(c,'git/blobs',{content:JSON.stringify(valid,null,2)+'\n',encoding:'utf-8'});
  const tree=await request(c,'git/trees',{base_tree:parent.tree.sha,tree:[{path:[c.prefix,CONTENT].filter(Boolean).join('/'),mode:'100644',type:'blob',sha:blob.sha}]});
  const author=process.env.GITHUB_COMMIT_EMAIL ? {name:process.env.GITHUB_COMMIT_NAME || 'Diego Cogliati',email:process.env.GITHUB_COMMIT_EMAIL} : undefined;
  const commit=await request(c,'git/commits',{message:'Update portfolio projects and CV',tree:tree.sha,parents:[current.revision],...(author ? {author} : {})});
  // Never force: a concurrent publish must not overwrite somebody else's work.
  await request(c,`git/refs/heads/${encodeURIComponent(c.branch)}`,{sha:commit.sha,force:false},'PATCH');
  return {data:valid,revision:commit.sha,publication:'deploying'};
}
