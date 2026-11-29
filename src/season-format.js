'use strict';
const SUPPORTED_YEARS=Object.freeze([5,8,10]);
function assertYears(years){if(!SUPPORTED_YEARS.includes(years))throw Object.assign(new Error('赛制年限仅支持5年、8年或10年'),{code:'SEASON_YEARS_UNSUPPORTED'});return years;}
function config(years=8){assertYears(years);const totalQuarters=years*4;const phaseRanges=Array.from({length:4},(_,i)=>({phase:i+1,startYear:Math.floor(i*years/4)+1,endYear:Math.floor((i+1)*years/4)}));return {years,quartersPerYear:4,totalQuarters,phaseRanges};}
function phaseForYear(year,years=8){assertYears(years);if(!Number.isInteger(year)||year<1||year>years)throw Object.assign(new Error('经营年度超出赛制范围'),{code:'SEASON_YEAR_INVALID'});return Math.min(4,Math.ceil(year*4/years));}
function periodId(period,years=8){const c=config(years);if(!Number.isInteger(period)||period<1||period>c.totalQuarters)throw Object.assign(new Error('季度序号超出赛制范围'),{code:'SEASON_PERIOD_INVALID'});return `Y${Math.floor((period-1)/4)+1}Q${(period-1)%4+1}`;}
function parsePeriod(id,years=8){const c=config(years);const m=/^Y(\d{1,2})Q([1-4])$/.exec(String(id));if(!m)throw Object.assign(new Error('期间编号格式非法'),{code:'SEASON_PERIOD_FORMAT_INVALID'});const year=Number(m[1]),q=Number(m[2]);if(year<1||year>c.years)throw Object.assign(new Error('期间编号超出赛制范围'),{code:'SEASON_PERIOD_INVALID'});return (year-1)*4+q;}
function describe(years=8){const c=config(years);return {...c,phaseRanges:c.phaseRanges.map(x=>({...x,startPeriod:(x.startYear-1)*4+1,endPeriod:x.endYear*4})),finalPeriodId:periodId(c.totalQuarters,years)};}
module.exports={SUPPORTED_YEARS,config,phaseForYear,periodId,parsePeriod,describe};
