import { build } from 'esbuild';
import { ROOT, readLocal, validateData } from '../lib/content.mjs';
import { writeSite } from '../lib/render.mjs';
import path from 'node:path';

await build({entryPoints:[path.join(ROOT,'admin-src/admin.js')],outfile:path.join(ROOT,'site/admin/admin.js'),bundle:true,format:'esm',target:'es2022',minify:true,legalComments:'none'});
const {data}=await readLocal();
await writeSite(validateData(data));
console.log(`Portfolio pronto: ${data.projects.length} progetti, pannello admin e CV.`);
