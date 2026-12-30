import { mkdir, rm, copyFile, writeFile } from 'node:fs/promises';
const files=['index.html','style.css','app.js','private-store.js','retrieval.js','seed.js','starter-shots.js','shot-workflows.js','categories.js','onboarding.js','workspace.js','workspace-ui.js'];
const root=new URL('../',import.meta.url);
const dist=new URL('dist/',root);
await rm(dist,{recursive:true,force:true});
await mkdir(dist,{recursive:true});
for(const name of files) await copyFile(new URL(name,root),new URL(name,dist));
await writeFile(new URL('_headers',dist),`/*
  Content-Security-Policy: default-src 'self'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Permissions-Policy: camera=(), microphone=(), geolocation=()
`);
