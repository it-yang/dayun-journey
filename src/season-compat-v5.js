'use strict';
// Legacy teaching task IDs/minima are translated to stage gates, not scaled quarters.
function years(s){const y=s?.league?.config?.years;if(![5,8,10].includes(y))throw Error('赛季年限无效');return y;}
function available(s,t,p,phaseForYear){const y=years(s);if(!Number.isInteger(p)||p<1||p>y*4)return false;if(!t||![1,2,9,17].includes(t.min))throw Error('未知历史任务起点，需人工映射');if(typeof phaseForYear!=='function')throw Error('缺少权威阶段函数');const phase=phaseForYear(Math.ceil(p/4),y);if(!Number.isInteger(phase)||phase<1||phase>4)throw Error('阶段无效');const minPhase=t.min===9?2:t.min===17?3:1;if(phase<minPhase||p<(t.min===2?2:1))return false;if(!t.gate)return true;const gate=s.league.config.gates?.[t.gate];if(!Number.isInteger(gate)||gate<1||gate>4)throw Error('业务准入缺失');return gate<=phase;}
module.exports={available,years};
