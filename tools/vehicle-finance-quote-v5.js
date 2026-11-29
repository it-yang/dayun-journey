'use strict';
const {quote}=require('../src/vehicle-finance-quote-v5');
const args=process.argv.slice(2).map(Number);if(args.length!==4||args.some(x=>!Number.isFinite(x))){console.error('Usage: node tools/vehicle-finance-quote-v5.js PRICE_WAN DOWN_WAN ANNUAL_RATE QUARTERS');process.exit(1);}try{console.log(JSON.stringify(quote({priceWan:args[0],downPaymentWan:args[1],annualRate:args[2],quarters:args[3]}),null,2));}catch(e){console.error(e.message);process.exit(1);}
