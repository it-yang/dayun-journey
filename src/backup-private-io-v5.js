'use strict';
// Bounded offline backup input checks; not a substitute for the single-writer lock.
const fs=require('node:fs'),path=require('node:path');
function requirePrivateRegular(st){if(!st.isFile()||(st.mode&0o077)!==0)throw Error('备份文件须为私有普通文件（0600）');}
function assertPrivateRegular(p){requirePrivateRegular(fs.lstatSync(p));}
function readPrivate(p){
 const fd=fs.openSync(p,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
 try{requirePrivateRegular(fs.fstatSync(fd));return fs.readFileSync(fd);}finally{fs.closeSync(fd);}
}
function assertSourceFiles(source,mode){
 if(mode==='previous-checkpoint'){assertPrivateRegular(path.join(source,'season.json.previous'));return;}
 if(mode!=='latest')throw Error('备份模式非法');
 assertPrivateRegular(path.join(source,'season.json'));
 for(const name of fs.readdirSync(source))if(/^season\.json\.wal-\d+(?:\.head)?$/.test(name))assertPrivateRegular(path.join(source,name));
}
function pathEntryExists(p){try{fs.lstatSync(p);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}}
module.exports={assertSourceFiles,readPrivate,pathEntryExists};
