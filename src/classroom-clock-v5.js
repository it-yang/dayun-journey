'use strict';
// Advisory classroom clock. Persistent wall-clock timestamps; never calls settlement.
const fail=(ok,msg,code='INVALID')=>{if(!ok)throw Object.assign(Error(msg),{code})};
function current(s,now=Date.now()){
 fail(Number.isSafeInteger(now)&&now>=0,'时钟无效');
 const period=s.league.period+1,finished=period>s.league.config.years*4,c=s.v5ClassroomClock;
 if(finished||!c||c.period!==period)return {period:finished?null:period,status:finished?'finished':'idle',remainingMs:0,durationMs:0,serverNow:now,advisory:true};
 const remainingMs=c.status==='running'?Math.max(0,Math.min(c.durationMs,c.deadline-now)):c.remainingMs;
 return {period,status:remainingMs===0?'expired':c.status,remainingMs,durationMs:c.durationMs,serverNow:now,advisory:true};
}
function change(s,b,now=Date.now()){
 const view=current(s,now);fail(view.status!=='finished','赛季已结束','CONFLICT');
 fail(b.confirm===true&&b.expectedPeriod===view.period,'须确认当前季度','CONFLICT');
 fail(Object.keys(b).every(k=>['action','rev','expectedPeriod','confirm','command','minutes'].includes(k)),'计时字段非法');
 const command=b.command;
 if(command==='start'){
  fail(['idle','expired'].includes(view.status),'计时已启动','CONFLICT');
  fail(Number.isInteger(b.minutes)&&b.minutes>=1&&b.minutes<=120,'计时须为1–120整数分钟');
  const durationMs=b.minutes*60000;return {period:view.period,status:'running',durationMs,deadline:now+durationMs};
 }
 fail(b.minutes===undefined,'非启动操作不得更改时长');
 if(command==='pause'){fail(view.status==='running','当前不能暂停','CONFLICT');return {period:view.period,status:'paused',durationMs:view.durationMs,remainingMs:view.remainingMs};}
 if(command==='resume'){fail(view.status==='paused','当前不能继续','CONFLICT');return {period:view.period,status:'running',durationMs:view.durationMs,deadline:now+view.remainingMs};}
 if(command==='reset'){fail(view.status!=='idle','无当前计时','CONFLICT');return null;}
 throw Error('未知计时命令');
}
module.exports={current,change};
