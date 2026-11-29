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
