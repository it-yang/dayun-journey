'use strict';const {validate,load}=require('../src/audit-v5');const r=validate(load());console.log(JSON.stringify(r,null,2));if(!r.ok)process.exitCode=1;
