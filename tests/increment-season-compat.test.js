'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const C=require('../src/season-compat-v5'),P=require('../scripts/prepare-legacy-patch.cjs');
// Synthetic phase fixtures, not claims about actual Season.phaseForYear.
const phases={5:[1,2,3,3,4],8:[1,1,2,2,3,3,4,4],10:[1,1,2,2,2,3,3,3,4,4]};
const phase=(yr,y)=>phases[y][yr-1],s=y=>({league:{config:{years:y,gates:{fastbus:2,digital_mobility_platform:3}}}});
for(const y of [5,8,10]){
 test(`${y}年季度边界完整`,()=>{for(let p=1;p<=y*4;p++)assert.equal(C.available(s(y),{min:1},p,phase),true);for(const p of [0,-1,y*4+1,1.5,NaN])assert.equal(C.available(s(y),{min:1},p,phase),false)});
 test(`${y}年阶段2及3任务与权威函数一致`,()=>{for(let p=1;p<=y*4;p++){assert.equal(C.available(s(y),{min:9,gate:'fastbus'},p,phase),phase(Math.ceil(p/4),y)>=2);assert.equal(C.available(s(y),{min:17,gate:'digital_mobility_platform'},p,phase),phase(Math.ceil(p/4),y)>=3)}});
 test(`${y}年边际任务不能首季开放`,()=>{assert.equal(C.available(s(y),{min:2},1,phase),false);assert.equal(C.available(s(y),{min:2},2,phase),true)});
}
test('实际业务准入晚于教学阶段时延迟开放',()=>{const x=s(5);x.league.config.gates.fastbus=4;assert.equal(C.available(x,{min:9,gate:'fastbus'},9,phase),false);assert.equal(C.available(x,{min:9,gate:'fastbus'},20,phase),true)});
test('无效年限、未知起点、缺失gate和阶段函数拒绝',()=>{assert.throws(()=>C.available(s(6),{min:1},1,phase));assert.throws(()=>C.available(s(5),{min:8},1,phase));assert.throws(()=>C.available(s(5),{min:1,gate:'missing'},1,phase));assert.throws(()=>C.available(s(5),{min:1},1));assert.throws(()=>C.available(s(5),{min:1},1,()=>5))});
const orig=Object.fromEntries(Object.entries(P.rules).map(([k,v])=>[k,v.map(x=>x[0]).join('\n')]));
test('逐个历史锚点精确替换，不重复注入',()=>{for(const [k,v] of Object.entries(orig)){const r=P.transform(k,v);assert.notEqual(r.before,r.after);for(const [a,b] of P.rules[k]){assert.ok(!r.source.includes(a));assert.ok(r.source.includes(b))}assert.throws(()=>P.transform(k,r.source));assert.throws(()=>P.transform(k,v+'\n'+v))}});
test('替换后的真实历史教学函数片段可执行',()=>{const r=P.transform('src/teaching.js',orig['src/teaching.js']);const f=vm.runInNewContext(r.source+'\navailable',{require:p=>p.endsWith('season-format')?{phaseForYear:phase}:C});assert.equal(f(s(10),{min:17,gate:'digital_mobility_platform'},40),true);assert.equal(f(s(5),{min:1},21),false)});
function fixture(){const root=fs.mkdtempSync(path.join(os.tmpdir(),'pk07-')),main=path.join(root,'main');fs.mkdirSync(path.join(main,'src'),{recursive:true});for(const [k,v] of Object.entries(orig))fs.writeFileSync(path.join(main,k),v);fs.writeFileSync(path.join(main,'src/season-format.js'),'// fixture only');return {root,main,out:path.join(root,'out')}}
test('补丁只写独立输出，保留原始文件哈希',()=>{const {root,main,out}=fixture();try{const r=P.prepare(main,out);assert.equal(r.status,'STAGED_REVIEW_REQUIRED');assert.equal(r.files.length,2);for(const [k,v] of Object.entries(orig))assert.equal(fs.readFileSync(path.join(main,k),'utf8'),v);assert.ok(fs.existsSync(path.join(out,'src/season-compat-v5.js')));assert.throws(()=>P.prepare(main,out));assert.throws(()=>P.prepare(main,path.join(main,'patch')))}finally{fs.rmSync(root,{recursive:true,force:true})}});
test('锚点不匹配时无输出，禁止半成品',()=>{const {root,main,out}=fixture();try{fs.writeFileSync(path.join(main,'src/governance.js'),'new version');assert.throws(()=>P.prepare(main,out));assert.equal(fs.existsSync(out),false)}finally{fs.rmSync(root,{recursive:true,force:true})}});
test('兼容模块冲突时拒绝',()=>{const {root,main,out}=fixture();try{fs.writeFileSync(path.join(main,'src/season-compat-v5.js'),'different');assert.throws(()=>P.prepare(main,out));assert.equal(fs.existsSync(out),false)}finally{fs.rmSync(root,{recursive:true,force:true})}});
