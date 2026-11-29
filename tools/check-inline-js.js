'use strict';
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(require('node:path').join(__dirname,'../public/index.html'),'utf8');
const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map(m=>m[1]);
if(!scripts.length)throw new Error('No inline script found');
for(const [i,script] of scripts.entries())new vm.Script(script,{filename:`index-inline-${i+1}.js`});
process.stdout.write(`HTML inline JavaScript syntax OK (${scripts.length} script block)\n`);
