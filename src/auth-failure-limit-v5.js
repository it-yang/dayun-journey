'use strict';
// Track invalid credentials only. Valid authentication remains available to shared-IP classrooms.
function create({windowMs=60000,limit=10,maxEntries=2048,clock=Date.now}={}){
 if(![windowMs,limit,maxEntries].every(n=>Number.isSafeInteger(n)&&n>0)||typeof clock!=='function')throw Error('invalid authentication limit configuration');
 const entries=new Map();
 const live=(f,now)=>f&&now>=f.since&&now-f.since<windowMs;
 function reject(ip){
  const now=clock(),key=typeof ip==='string'&&ip?ip:'unknown',old=entries.get(key);
  if(live(old,now)){if(old.count>=limit)return true;old.count++;return false;}
  if(old)entries.delete(key);
  if(entries.size>=maxEntries){
   for(const [k,f] of entries)if(!live(f,now))entries.delete(k);
   // Never clear active locks because another address filled the map.
   if(entries.size>=maxEntries)return true;
  }
  entries.set(key,{since:now,count:1});return false;
 }
 return {reject,size:()=>entries.size};
}
module.exports={create};
