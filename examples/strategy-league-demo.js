'use strict';
const S=require('../src/strategy-league');
const r=S.run({periods:32,events:{5:{demand:.85,diesel:1.2}}});
console.log(JSON.stringify(r,null,2));
