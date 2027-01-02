import { mkdir, rm, copyFile, writeFile, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const files=['index.html','style.css','app.js','private-store.js','retrieval.js','seed.js','starter-shots.js','shot-workflows.js','categories.js','onboarding.js','workspace.js','workspace-ui.js'];
const root=new URL('../',import.meta.url);
const dist=new URL('dist/',root);
await rm(dist,{recursive:true,force:true});
await mkdir(dist,{recursive:true});
// A release-specific directory keeps the entry point and all relative imports
// on the same version, even when browsers retain older individual assets.
const hash=createHash('sha256');
for(const name of files) hash.update(name+'\0').update(await readFile(new URL(name,root)));
const release='assets-'+hash.digest('hex').slice(0,20);
const versioned=new URL(release+'/',dist);
await mkdir(versioned);
for(const name of files.filter(name=>name!=='index.html')){
  await copyFile(new URL(name,root),new URL(name,versioned));
  // Keep stable paths for HTML cached before release versioning was introduced.
  await copyFile(new URL(name,root),new URL(name,dist));
}
const html=(await readFile(new URL('index.html',root),'utf8'))
  .replace('href="style.css"','href="/'+release+'/style.css"')
  .replace('src="app.js"','src="/'+release+'/app.js"');
await writeFile(new URL('index.html',dist),html);
await writeFile(new URL('_headers',dist),`/*
  Cache-Control: no-cache
  Content-Security-Policy: default-src 'self'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Permissions-Policy: camera=(), microphone=(), geolocation=()
`);
