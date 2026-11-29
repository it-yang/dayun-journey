'use strict';
// Only a same-origin parent can send a credential. No URL/storage/cookie transport.
if(window.parent!==window && new URLSearchParams(location.search).get('embedded')==='1'){
 const parentOrigin=location.origin;
 document.documentElement.classList.add('embedded');
 const css=document.createElement('style');css.textContent='.embedded header,.embedded footer{display:none!important}.embedded main{max-width:none;margin:0;padding:12px}.embedded body{background:#101f30}.embedded #login{margin:12px}';if(location.pathname==='/governance')css.textContent+=' .embedded header{display:flex!important;padding:8px 12px}.embedded header>div:first-child,.embedded header a{display:none!important}.embedded header #who{display:block!important}';document.head.append(css);
 let initialized=false;
 window.addEventListener('message',e=>{if(e.source!==parent||e.origin!==parentOrigin||e.data?.type!=='dayun-auth'||initialized||typeof e.data.token!=='string'||!/^[a-f0-9]{48}$/.test(e.data.token))return;initialized=true;document.getElementById('key').value=e.data.token;document.getElementById('enter').click();});
 document.addEventListener('click',e=>{const a=e.target.closest('a');if(a){const url=new URL(a.href,location.href);if(url.origin===location.origin&&['/','/governance','/ai','/teaching'].includes(url.pathname)){e.preventDefault();e.stopImmediatePropagation();parent.postMessage({type:'dayun-nav',path:url.pathname},parentOrigin);return;}}if(e.target.closest('#logout,[data-act="logout"]')){e.preventDefault();e.stopImmediatePropagation();parent.postMessage({type:'dayun-logout'},parentOrigin);}},true);
 parent.postMessage({type:'dayun-ready'},parentOrigin);
}
