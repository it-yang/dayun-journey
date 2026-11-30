'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const G = require('../src/governance');
const H = require('../src/ai-host-v5');

test('主持人可审计和撤销本季最后一次事件发布，旧版本及学员操作受限', () => {
 const {state, credentials} = G.create();
 const host = credentials.host;
 const publish = (s, event) => G.transition(s, host, {action:'event', rev:s.rev, event});
 const first = publish(state, {gasoline:1.2});
 const second = publish(first, {demand:0.9});
 const undo = {action:'undoEvent', expectedPeriod:1, rev:second.rev};
 const member = credentials.teams[0].members[0].token;
 assert.throws(() => G.transition(second, member, undo), {code:'FORBIDDEN'});
 assert.throws(() => G.transition(second, host, {...undo, rev:first.rev}), {code:'CONFLICT'});
 assert.equal(G.view(second, host).eventUndoAvailable, true);
 const restored = G.transition(second, host, undo);
 assert.deepEqual(restored.event, first.event);
 assert.deepEqual(restored.audit.at(-1).eventChange, {before:second.event, after:first.event, undoOf:second.rev});
 assert.equal(G.view(restored, host).eventUndoAvailable, false);
 assert.throws(() => G.transition(restored, host, {...undo, rev:restored.rev}), /没有可撤销/);
 assert.deepEqual(second.event, {demand:0.9});
 assert.equal(restored.league, state.league);
});

test('事件撤销仍受提案冻结约束，恢复旧倍率不会重新激活旧结算授权', () => {
 let {state, credentials} = G.create();
 const host = credentials.host;
 state = H.transition(state, host, {action:'enable', rev:state.rev});
 state = H.transition(state, host, {action:'arm', rev:state.rev, minutes:5, confirm:true});
 const changed = G.transition(state, host, {action:'event', event:{diesel:1.3}});
 const restored = G.transition(changed, host, {action:'undoEvent', rev:changed.rev});
 assert.deepEqual(restored.event, state.event);
 assert.equal(H.preview(restored, host).arm.status, 'context-changed');
 assert.equal(H.afterSubmit(restored), null);
 const published = G.transition(restored, host, {action:'event', event:{electric:1.2}});
 const ceo = credentials.teams[0].members[0].token;
 const proposed = G.transition(published, ceo, {action:'propose', revision:0, reason:'检验市场事件冻结'});
 const withdrawn = G.transition(proposed, ceo, {action:'withdraw'});
 assert.equal(G.view(withdrawn, host).eventUndoAvailable, false);
 assert.throws(() => G.transition(withdrawn, host, {action:'undoEvent', rev:withdrawn.rev}), /事件冻结/);
});

test('post-exit system submission permits host event preview, publication and undo, but human proposals still freeze them',()=>{const {state:s,credentials:c}=G.create();s.league.teams[0].status='exited';s.league.teams[0].crisisPhase='exited';s.teams.T1.submitted={period:1,plan:{teamId:'T1',weights:{},prices:{},service:1,buy:{diesel:0,gasoline:0,electric:0}},proposal:{hash:'AUTO-EXITED',votes:{}}};const E=require('../src/event-scenarios-v5');assert.equal(E.available(s),true);assert.ok(G.view(s,c.host).eventScenarios.length);const x=E.previewCustom(s,{demand:.85});const n=G.transition(s,c.host,{action:'event',event:x.event,rev:x.rev,expectedPeriod:x.period,scenarioId:x.id,scenarioFingerprint:x.fingerprint,confirm:true});assert.deepEqual(n.event,{demand:.85});assert.equal(n.league,s.league);assert.equal(G.view(n,c.host).eventUndoAvailable,true);const u=G.transition(n,c.host,{action:'undoEvent',rev:n.rev});assert.deepEqual(u.event,s.event);assert.deepEqual(u.teams.T1.submitted,s.teams.T1.submitted);const p=G.transition(u,c.teams[1].members[0].token,{action:'propose',revision:u.teams.T2.revision,reason:'正常经营提案'});assert.equal(E.available(p),false);assert.throws(()=>G.transition(p,c.host,{action:'event',event:{demand:1.2}}),/事件冻结/);});
test('event availability excludes only verified current-quarter system exit placeholders',()=>{const {state:s}=G.create(),E=require('../src/event-scenarios-v5');s.teams.T1.submitted={period:1,proposal:{hash:'AUTO-EXITED'}};assert.equal(E.available(s),false);s.league.teams[0].status='exited';assert.equal(E.available(s),true);s.teams.T1.submitted.period=2;assert.equal(E.available(s),false);s.teams.T1.submitted.period=1;s.teams.T1.submitted.proposal.hash='ordinary';assert.equal(E.available(s),false);s.teams.T1.submitted.proposal.hash='AUTO-EXITED';s.audit.push({period:1,action:'propose',teamId:'T2'});assert.equal(E.available(s),false);s.audit=[];s.league.period=s.league.config.years*4;assert.equal(E.available(s),false);});
