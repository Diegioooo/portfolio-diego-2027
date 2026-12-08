import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = process.env.PORTFOLIO_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CONTENT = 'content/projects.json';
export const revision = text => createHash('sha256').update(text).digest('hex');
const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
export function assetURL(value, type) {
  if (typeof value !== 'string' || value.length > 2000) fail('File non valido.');
  const u = new URL(value, 'https://local.invalid');
  const local = value.startsWith('/') && !value.startsWith('//') && !value.includes('..') && !value.includes('\\') && !/%(?:2e|2f|5c)/i.test(value);
  const blob = u.protocol === 'https:' && /^[a-z0-9-]+\.public\.blob\.vercel-storage\.com$/.test(u.hostname);
  if ((!local && !blob) || u.search || u.hash) fail('Usa un file caricato nel pannello.');
  const extensions = type === 'video' ? /\.mp4$/i : type === 'pdf' ? /\.pdf$/i : /\.(jpg|jpeg|png|webp)$/i;
  if (!extensions.test(u.pathname)) fail('Formato del file non supportato.');
  return value;
}
export function validateData(input) {
  if (!input || input.schemaVersion !== 1 || !Array.isArray(input.projects) || input.projects.length < 1 || input.projects.length > 100) fail('Mantieni da 1 a 100 progetti.');
  const ids = new Set(), slugs = new Set();
  const str = (v, label, max = 300, required = true) => {
    if (typeof v !== 'string' || v.length > max || (required && !v.trim())) fail(`Controlla il campo ${label}.`);
    return v.trim();
  };
  const projects = input.projects.map(p => {
    if (!p || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.slug || '') || p.slug.length > 80 || p.id !== p.slug || ids.has(p.id) || slugs.has(p.slug)) fail('Indirizzo progetto duplicato o non valido.');
    ids.add(p.id); slugs.add(p.slug);
    if (!Array.isArray(p.media) || !p.media.length || p.media.length > 50) fail('Aggiungi da 1 a 50 immagini o video al progetto.');
    if (p.link && !/^https:\/\//.test(p.link)) fail('Il link del progetto deve iniziare con https://.');
    const media = p.media.map(m => {
      if (!['image', 'video'].includes(m.type)) fail('Tipo di contenuto non valido.');
      return { type: m.type, url: assetURL(m.url, m.type), width: Math.min(12000, Math.max(1, Number(m.width) || 1920)), height: Math.min(12000, Math.max(1, Number(m.height) || 1080)), alt: str(m.alt || p.name, 'descrizione immagine', 400) };
    });
    return { id: p.id, slug: p.slug, name: str(p.name, 'nome', 120), details: str(p.details, 'descrizione', 8000), role: str(p.role, 'ruolo', 500), year: str(p.year, 'anno', 80), ...(p.homeYear ? {homeYear: str(p.homeYear, 'anno nella home', 80)} : {}), industry: str(p.industry, 'settore', 300), cover: assetURL(p.cover, 'image'), media, link: str(p.link || '', 'link', 2000, false), linkLabel: str(p.linkLabel || '', 'etichetta link', 120, false), highlight: str(p.highlight || '', 'testo rosso', 1000, false) };
  });
  return { schemaVersion: 1, projects, cv: { url: assetURL(input.cv?.url, 'pdf'), label: 'Download CV' } };
}
export async function readLocal(root = ROOT) {
  const text = await readFile(path.join(root, CONTENT), 'utf8');
  return { data: JSON.parse(text), revision: revision(text) };
}
export async function atomicWrite(file, text) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.${Math.random().toString(16).slice(2)}.tmp`;
  await writeFile(temporary, text, { mode: 0o600 });
  await rename(temporary, file);
}
let pending = Promise.resolve();
export function saveLocal(data, expectedRevision, root = ROOT) {
  const job = pending.catch(() => {}).then(async () => {
    const current = await readLocal(root);
    if (current.revision !== expectedRevision) throw Object.assign(new Error('I contenuti sono cambiati in un’altra sessione. Ricarica prima di salvare.'), { status: 409 });
    const valid = validateData(data);
    const text = JSON.stringify(valid, null, 2) + '\n';
    await atomicWrite(path.join(root, '.private/history', `${Date.now()}-${current.revision.slice(0, 8)}.json`), JSON.stringify(current.data, null, 2));
    await atomicWrite(path.join(root, CONTENT), text);
    return { data: valid, revision: revision(text) };
  });
  pending = job;
  return job;
}
