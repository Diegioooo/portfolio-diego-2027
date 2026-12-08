import { readFile, writeFile, mkdir, rm, readdir } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './content.mjs';

export const escape = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function replaceDiv(s, marker, content) {
  const start = s.indexOf(`<div ${marker}`);
  if (start < 0) throw new Error(`Missing template marker: ${marker}`);
  const a = s.indexOf('>', start) + 1;
  let depth = 1;
  for (const m of s.slice(a).matchAll(/<div\b[^>]*>|<\/div\s*>/g)) {
    depth += m[0].startsWith('</') ? -1 : 1;
    if (!depth) return s.slice(0, a) + content + s.slice(a + m.index);
  }
  throw new Error(`Unclosed template marker: ${marker}`);
}
export function withCV(s, url) {
  return s.replace(/(<a\b[^>]*\bhref=")[^"]*("[^>]*>[\s\S]*?<\/a>)/g, (whole, a, b) => /DOWNLOAD CV|Download CV/.test(b) ? a + escape(url) + b : whole);
}
export const SITE_URL = 'https://diegioooo.it';
export function withPrimaryDomain(s, route) {
  const url = escape(new URL(route, SITE_URL).href);
  s = s.replace(/<link\b[^>]*rel="canonical"[^>]*>/g, '')
    .replace(/<meta\b[^>]*(?:property="og:url"|name="twitter:url")[^>]*>/g, '');
  s = s.replace(/(<meta (?:property="og:image"|name="twitter:image") content=")([^"]*)/g,
    (_, prefix, image) => prefix + (image.startsWith('/') ? SITE_URL + image : image));
  return s.replace('</head>', `<link rel="canonical" href="${url}"><meta property="og:url" content="${url}"><meta name="twitter:url" content="${url}"></head>`);
}
const field = (label, text) => `<div class="gap-[max(8px,.8rem)] grid items-center"><p class="body-mono-small text-(--theme-gray) w-fit" data-paragraph>.${label}</p><p data-paragraph class="body-mono">${text}</p></div>`;
export function renderProject(template, p, next, cv) {
  let s = template.replace(/(<h1 data-project-title>)[\s\S]*?(<\/h1>)/, `$1${escape(p.name).replace(/\$/g, '$$$$')}$2`);
  let details = escape(p.details);
  if (p.highlight) details = details.split(escape(p.highlight)).join(`<span style="color:#ff2500">${escape(p.highlight)}</span>`);
  s = replaceDiv(s, 'data-scrollable-child', field('Details', details) + '<div data-project-meta-row>' + field('Role', escape(p.role)) + field('Year', escape(p.year)) + '</div>' + field('Industry', escape(p.industry)));
  s = s.replace(/data-case-image-urls="[^"]*"/, () => `data-case-image-urls="${escape(JSON.stringify(p.media.map(m => m.url)))}"`);
  const a = s.indexOf('<figure', s.indexOf('<div data-case-gallery'));
  const b = s.lastIndexOf('</figure>') + '</figure>'.length;
  const figures = p.media.map(m => `<figure class="mb-5 bg-(--theme-gray-bg)" data-reveal>${m.type === 'video'
    ? `<video data-video class="relative w-full h-auto max-w-full block object-cover" style="--width:${m.width};--height:${m.height}" data-src="${escape(m.url)}" data-auto-play="true" data-ignore-observer="false" data-threshold="0.4" data-play-on-hover="false" muted loop playsinline preload="none" aria-label="${escape(m.alt)}" tabindex="0"><source src="${escape(m.url)}" type="video/mp4">Your browser does not support the video tag.</video>`
    : `<img src="${escape(m.url)}" data-src="${escape(m.url)}" alt="${escape(m.alt)}" width="${m.width}" height="${m.height}" class="w-full h-auto" loading="lazy" decoding="async" draggable="false">`}</figure>`).join('');
  s = s.slice(0, a) + figures + s.slice(b);
  s = s.replace(/<a\b[^>]*data-next-project-link="true"[^>]*>[\s\S]*?<\/a>/g, original => original
    .replace(/href="[^"]*"/, () => `href="/work/${next.slug}"`)
    .replace(/(?:aria-label|title)="View next project:[^"]*"/g, match => `${match.startsWith('aria-label') ? 'aria-label' : 'title'}="View next project: ${escape(next.name)}"`)
    .replace(/(<p class="relative z-2 body-mono[^>]*>)[\s\S]*?(<\/p>)/, (_, a, b) => a + ' ' + escape(next.name) + ' ' + b));
  const external = p.link ? `<a href="${escape(p.link)}" target="_blank" rel="noopener noreferrer" aria-label="Visit ${escape(p.linkLabel || p.name)} website" class="body-mono flex gap-1.5 items-center w-fit link-hidden pt-2 relative z-2"><span data-link>${escape(p.linkLabel || p.name)}</span><span aria-hidden="true">↗</span></a>` : '';
  s = s.replace('<div data-detail-fade', external + '<div data-detail-fade');
  s = s.replace(/(<meta (?:name="description"|property="og:description"|name="twitter:description") content=")[^"]*/g, (_, a) => a + escape(p.details));
  s = s.replace(/(<meta (?:property="og:image"|name="twitter:image") content=")[^"]*/g, (_, a) => a + escape(p.cover));
  s = s.replace(/(<(?:link rel="canonical"|meta (?:property="og:url"|name="twitter:url"))[^>]*(?:href|content)=")[^"]*"/g, (_, a) => `${a}/work/${p.slug}/"`);
  return withCV(s, cv.url);
}
export function renderHome(template, data) {
  const items = data.projects.map(p => ({url:p.cover,name:p.name,year:p.homeYear || p.year,href:`/work/${p.slug}`}));
  let s = template.replace(/data-home-image-urls="[^"]*"/, () => `data-home-image-urls="${escape(JSON.stringify(items))}"`);
  s = s.replace(/(<nav aria-label="Projects"[^>]*>)[\s\S]*?<\/nav>/, (_, a) => a + '<ul>' + data.projects.map(p => `<li><a href="/work/${p.slug}" class="sr-only sr-only-focusable body-mono">${escape(p.name)} <span class="text-(--theme-gray)">${escape(p.homeYear || p.year)}</span></a></li>`).join('') + '</ul></nav>');
  const cards = data.projects.map(p => `<a href="/work/${p.slug}" title="${escape(p.name)}" class="relative w-full"><img src="${escape(p.cover)}" data-src="${escape(p.cover)}" alt="${escape(p.name)}" width="1400" height="853" loading="lazy" decoding="async" draggable="false" class="w-full h-auto object-cover"><div class="h-19 px-6 mt-3 flex items-center border-xs bg-(--theme-gray-bg)"><h2 class="body-mono">${escape(p.name)}</h2></div></a>`).join('');
  return withCV(replaceDiv(s, 'data-home-grid', cards), data.cv.url);
}
export async function renderSite(data, root = ROOT) {
  const home = await readFile(path.join(root, 'content/templates/home.html'), 'utf8');
  const project = await readFile(path.join(root, 'content/templates/project.html'), 'utf8');
  const outputs = new Map([['index.html', renderHome(home, data)]]);
  data.projects.forEach((p, i) => outputs.set(`work/${p.slug}/index.html`, renderProject(project, p, data.projects[(i + 1) % data.projects.length], data.cv)));
  for (const rel of ['about/index.html', 'lab/index.html']) outputs.set(rel, withCV(await readFile(path.join(root, 'site', rel), 'utf8'), data.cv.url));
  for (const [rel, html] of outputs) outputs.set(rel, withPrimaryDomain(html, '/' + rel.replace(/index\.html$/, '')));
  return outputs;
}
export async function writeSite(data, root = ROOT) {
  const outputs = await renderSite(data, root);
  const manifestPath = path.join(root, '.private/generated-pages.json');
  let previous = [];
  try { previous = JSON.parse(await readFile(manifestPath, 'utf8')); } catch {}
  // Fresh Vercel builds have no local manifest. Remove deleted generated pages
  // from the checkout too, while preserving legacy redirects.
  for (const dir of await readdir(path.join(root, 'site/work'), {withFileTypes:true})) {
    if (!dir.isDirectory() || !/^[a-z0-9-]+$/.test(dir.name)) continue;
    const rel=`work/${dir.name}/index.html`;
    if (outputs.has(rel)) continue;
    try { if ((await readFile(path.join(root,'site',rel),'utf8')).includes('<h1 data-project-title>')) previous.push(rel); } catch {}
  }
  for (const rel of previous) if (/^work\/[a-z0-9-]+\/index\.html$/.test(rel) && !outputs.has(rel)) await rm(path.join(root, 'site', rel), {force:true});
  for (const [rel, html] of outputs) {
    await mkdir(path.dirname(path.join(root, 'site', rel)), {recursive:true});
    await writeFile(path.join(root, 'site', rel), html);
  }
  await mkdir(path.dirname(manifestPath), {recursive:true});
  await writeFile(manifestPath, JSON.stringify([...outputs.keys()]));
  return outputs;
}
