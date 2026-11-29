'use strict';
const fs=require('node:fs');const vm=require('node:vm');const path=require('node:path');
for(const file of ['index.html','finance.html']){const html=fs.readFileSync(path.join(__dirname,'../public',file),'utf8');const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map(m=>m[1]);if(!scripts.length)throw new Error(`No inline script in ${file}`);for(const [i,script] of scripts.entries())new vm.Script(script,{filename:`${file}-inline-${i+1}.js`});process.stdout.write(`${file}: ${scripts.length} inline script block(s) syntax OK\n`);}
