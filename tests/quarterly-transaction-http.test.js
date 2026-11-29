'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createGovernanceServer } = require('../governance-server');

async function post(base, token, body) {
  const response = await fetch(`${base}/api/action`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await response.json();
  assert.equal(response.status, 200, JSON.stringify(data));
  return data;
}

test('17C-23 official HTTP quarter settlement commits contract, statements and ledger, then survives restart', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dayun-17c-http-'));
  const savePath = path.join(dir, 'season.json');
  const credentialsPath = path.join(dir, 'credentials.json');
  let app;
  try {
    app = createGovernanceServer({ size: 8, savePath, credentialsPath });
    await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${app.server.address().port}`;
    const credentials = app.credentials;
    const host = credentials.host;
    const t1 = credentials.teams[0].members[0];
    const t2 = credentials.teams[1].members[0];

    await post(base, t1.token, { action: 'contractCreate', contract: {
      id: 'HTTP-LEASE-17C', type: 'vehicle_lease', counterpartyId: 'T2',
      startPeriod: 'Y1Q1', endPeriod: 'Y2Q4',
      terms: { lessorTeamId: 'T1', lesseeTeamId: 'T2', vehicleId: 'T1-diesel-1', rentPerPeriod: 10, deposit: 5 }
    }});
    await post(base, t1.token, { action: 'contractOffer', contractId: 'HTTP-LEASE-17C' });
    await post(base, t2.token, { action: 'contractAccept', contractId: 'HTTP-LEASE-17C' });
    await post(base, host, { action: 'contractApprove', contractId: 'HTTP-LEASE-17C' });
    await post(base, host, { action: 'contractActivate', contractId: 'HTTP-LEASE-17C' });
    await post(base, host, { action: 'contractStageSettlement', contractId: 'HTTP-LEASE-17C', input: {} });

    for (const team of credentials.teams) {
      const ceo = team.members[0];
      const state = app.getState();
      const proposed = await post(base, ceo.token, {
        action: 'propose', revision: state.teams[team.teamId].revision, reason: '17C真实HTTP季度交易持久化验收'
      });
      const proposalHash = proposed.team.proposal.hash;
      const majority = Math.floor(team.members.length / 2) + 1;
      for (const member of team.members.slice(0, majority)) {
        await post(base, member.token, { action: 'vote', hash: proposalHash, approve: true });
      }
      await post(base, ceo.token, { action: 'submit', hash: proposalHash });
    }
    await post(base, host, { action: 'settle', rev: app.getState().rev });

    const settled = app.getState();
    assert.equal(settled.league.period, 1);
    assert.equal(settled.transactions.contracts['HTTP-LEASE-17C'].settledPeriods[0], 'Y1Q1');
    assert.ok(settled.transactions.ledger.journals.some(j => j.id === 'HTTP-LEASE-17C:Y1Q1:lessor'));
    assert.ok(settled.league.history[0].rows.every(r => r.statements.reconciliation.ok));
    await new Promise(resolve => app.server.close(resolve));
    app = null;

    const restarted = createGovernanceServer({ size: 8, savePath, credentialsPath });
    const recovered = restarted.getState();
    assert.equal(recovered.league.period, 1);
    assert.equal(recovered.transactions.contracts['HTTP-LEASE-17C'].settledPeriods[0], 'Y1Q1');
    assert.ok(recovered.transactions.ledger.journals.some(j => j.id === 'HTTP-LEASE-17C:Y1Q1:lessor'));
    assert.equal(recovered.transactions.settlementHistory[0].periodId, 'Y1Q1');
  } finally {
    if (app?.server?.listening) await new Promise(resolve => app.server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
