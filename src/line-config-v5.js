'use strict';
const L=require('./league');
// Editor is pre-season only, same market pool and regional segment shares as existing engine.
function build(base,policy){
 if(!policy||policy.vehicleRouting!=='dedicated-quarter'||Object.keys(policy.pools||{}).join(',')!=='short_trip_shared')throw Error('仅支持短途共享市场逐车定线配置');
 const lines=policy.pools.short_trip_shared;if(!Array.isArray(lines)||!lines.length||lines.length>40)throw Error('线路数须为1–40');
 const pairs=new Set();for(const l of lines){if(!l||typeof l.id!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(l.id)||!['origin','destination'].every(k=>typeof l[k]==='string'&&l[k].trim()===l[k]&&l[k].length>0&&l[k].length<=24)||!Number.isFinite(l.distanceKm)||l.distanceKm<1||l.distanceKm>1000||!l.externalCompetition)throw Error('线路标识、里程或竞争配置非法');const k=JSON.stringify([l.region,l.customer,...[l.origin,l.destination].sort()]);if(pairs.has(k))throw Error('同客群重复走廊');pairs.add(k);}
 const config={...structuredClone(base),regionalMarketPolicy:structuredClone(require('../config/customer-market-policy.example.json')),lineMarketPolicy:structuredClone(policy),dispatchPolicy:structuredClone(require('../config/dispatch-policy.example.json'))};L.validateConfig(config);return config;
}
module.exports={build};
