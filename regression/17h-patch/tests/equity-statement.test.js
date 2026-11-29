'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const SOCE = require('../src/equity-statement');

const opening = {
  shareCapital: 1000,
  capitalReserve: 120,
  surplusReserve: 60,
  retainedEarnings: 220,
  otherComprehensiveIncome: 0,
  treasuryShares: 0,
  otherEquity: 0
};

test('17H-SOCE-01 net profit rolls into retained earnings', () => {
  const s = SOCE.buildStatement({ openingEquity: opening, events: [{ id:'P1', type:'net_profit', amount:35 }] });
  assert.equal(s.closing.retainedEarnings,255);
  assert.equal(s.totals.closing,1435);
  assert.equal(s.reconciliation.ok,true);
});

test('17H-SOCE-02 owner contribution splits share capital and capital reserve', () => {
  const s = SOCE.buildStatement({ openingEquity: opening, events: [{ id:'CI1', type:'owner_contribution', amount:100, shareCapitalPart:60, capitalReservePart:40 }] });
  assert.equal(s.closing.shareCapital,1060);
  assert.equal(s.closing.capitalReserve,160);
  assert.equal(s.totals.movement,100);
});

test('17H-SOCE-03 owner distribution reduces retained earnings', () => {
  const s = SOCE.buildStatement({ openingEquity: opening, events: [{ id:'DIV1', type:'owner_distribution', amount:20 }] });
  assert.equal(s.closing.retainedEarnings,200);
  assert.equal(s.totals.movement,-20);
});

test('17H-SOCE-04 OCI can be positive or negative', () => {
  const s = SOCE.buildStatement({ openingEquity: opening, events: [{ id:'OCI1', type:'oci', amount:-12.5 }] });
  assert.equal(s.closing.otherComprehensiveIncome,-12.5);
  assert.equal(s.totals.closing,1387.5);
});

test('17H-SOCE-05 reserve transfer changes composition but not total equity', () => {
  const s = SOCE.buildStatement({ openingEquity: opening, events: [{ id:'RT1', type:'reserve_transfer', from:'retainedEarnings', to:'surplusReserve', amount:30 }] });
  assert.equal(s.closing.retainedEarnings,190);
  assert.equal(s.closing.surplusReserve,90);
  assert.equal(s.totals.movement,0);
});

test('17H-SOCE-06 debt-to-equity reclassifies liabilities into equity', () => {
  const s = SOCE.buildStatement({ openingEquity: opening, events: [{ id:'D2E1', type:'debt_to_equity', amount:80, shareCapitalPart:50, capitalReservePart:30 }] });
  assert.equal(s.closing.shareCapital,1050);
  assert.equal(s.closing.capitalReserve,150);
  assert.equal(s.totals.movement,80);
});

test('17H-SOCE-07 haircut treatment is explicit and separately traceable', () => {
  const pnl = SOCE.buildStatement({ openingEquity: opening, events: [{ id:'HC1', type:'debt_haircut_pnl', amount:25 }] });
  const reserve = SOCE.buildStatement({ openingEquity: opening, events: [{ id:'HC2', type:'debt_haircut_capital_reserve', amount:25 }] });
  assert.equal(pnl.closing.retainedEarnings,245);
  assert.equal(reserve.closing.capitalReserve,145);
  assert.equal(pnl.totals.closing,reserve.totals.closing);
});

test('17H-SOCE-08 equity transfer and principal repayment do not change company equity', () => {
  const s = SOCE.buildStatement({ openingEquity: opening, events: [
    { id:'ET1', type:'equity_transfer', amount:50 },
    { id:'DR1', type:'debt_repayment', amount:100 },
    { id:'AP1', type:'asset_purchase', amount:200 }
  ] });
  assert.equal(s.totals.movement,0);
  assert.deepEqual(s.closing,opening);
});

test('17H-SOCE-09 liquidation close clears remaining equity', () => {
  const s = SOCE.buildStatement({ openingEquity: opening, events: [
    { id:'LQ1', type:'liquidation_distribution', components:{retainedEarnings:100,capitalReserve:20} },
    { id:'LQ2', type:'liquidation_close' }
  ] });
  assert.equal(s.totals.closing,0);
  assert.equal(s.reconciliation.ok,true);
});

test('17H-SOCE-10 duplicate event ids are rejected', () => {
  assert.throws(() => SOCE.buildStatement({ openingEquity:opening, events:[
    {id:'DUP',type:'net_profit',amount:1},{id:'DUP',type:'net_profit',amount:2}
  ] }), { code:'SOCE_EVENT_DUPLICATE' });
});

test('17H-SOCE-11 closing equity must reconcile to event roll-forward', () => {
  const s = SOCE.buildStatement({ openingEquity:opening, events:[{id:'P2',type:'net_profit',amount:10}], closingEquity:{...opening,retainedEarnings:230}, balanceSheetEquity:1410 });
  assert.equal(s.reconciliation.componentReconciled,true);
  assert.equal(s.reconciliation.balanceSheetReconciled,true);
  assert.equal(s.reconciliation.ok,true);
});

test('17H-SOCE-12 inconsistent closing equity is flagged, never silently overwritten', () => {
  const s = SOCE.buildStatement({ openingEquity:opening, events:[{id:'P3',type:'net_profit',amount:10}], closingEquity:{...opening,retainedEarnings:240} });
  assert.equal(s.reconciliation.componentReconciled,false);
  assert.equal(s.reconciliation.ok,false);
});

test('17H-SOCE-13 balance sheet total equity mismatch is flagged', () => {
  const s = SOCE.buildStatement({ openingEquity:opening, events:[{id:'P4',type:'net_profit',amount:10}], balanceSheetEquity:9999 });
  assert.equal(s.reconciliation.balanceSheetReconciled,false);
});

test('17H-SOCE-14 reserve transfer cannot exceed source balance', () => {
  assert.throws(() => SOCE.buildStatement({ openingEquity:opening, events:[{id:'RT2',type:'reserve_transfer',from:'surplusReserve',to:'capitalReserve',amount:100}] }), {code:'SOCE_RESERVE_INSUFFICIENT'});
});

test('17H-SOCE-15 capital split must equal contribution amount', () => {
  assert.throws(() => SOCE.buildStatement({ openingEquity:opening, events:[{id:'CI2',type:'owner_contribution',amount:100,shareCapitalPart:60,capitalReservePart:30}] }), {code:'SOCE_SPLIT_MISMATCH'});
});

test('17H-SOCE-16 negative contribution is rejected', () => {
  assert.throws(() => SOCE.buildStatement({ openingEquity:opening, events:[{id:'CI3',type:'owner_contribution',amount:-1}] }), {code:'SOCE_AMOUNT_NEGATIVE'});
});

test('17H-SOCE-17 current balance sheet bridge preserves legacy aggregated otherEquity', () => {
  const e = SOCE.fromBalanceSheet({shareCapital:500,retainedEarnings:-20,otherEquity:75});
  assert.equal(e.shareCapital,500);
  assert.equal(e.retainedEarnings,-20);
  assert.equal(e.otherEquity,75);
  assert.equal(SOCE.totalEquity(e),555);
});

test('17H-SOCE-18 transaction mapping covers all 16 transaction classes', () => {
  assert.equal(Object.keys(SOCE.TRANSACTION_EFFECTS).length,16);
  for (const [code,effect] of Object.entries(SOCE.TRANSACTION_EFFECTS)) {
    assert.ok(effect.name && effect.path && effect.note, code);
    const mapped = SOCE.mapTransactionToEquityEvents({transactionCode:code,id:`${code}-TEST`,periodId:'Y1Q1',teamId:'T1',amount:10,netProfitDelta:2,haircutAmount:1,liquidationComponents:code==='CAP-06'?{retainedEarnings:1}:undefined});
    assert.equal(mapped.transactionCode,code);
  }
});

test('17H-SOCE-19 transaction mapping does not create events when P&L result is not supplied', () => {
  const mapped = SOCE.mapTransactionToEquityEvents({transactionCode:'CON-01',id:'SVC-1',teamId:'T1',periodId:'Y1Q1'});
  assert.equal(mapped.events.length,0);
});

test('17H-SOCE-20 haircut mapping rejects an unknown accounting treatment', () => {
  assert.throws(() => SOCE.mapTransactionToEquityEvents({transactionCode:'CRI-04',id:'HC-1',amount:10,haircutTreatment:'magic'}), {code:'SOCE_HAIRCUT_TREATMENT_INVALID'});
});

test('17H-SOCE-21 debt restructure records debt-to-equity and haircut as two separate movements', () => {
  const mapped = SOCE.mapTransactionToEquityEvents({
    transactionCode:'CAP-05', id:'DR-MIX-1', teamId:'T1', periodId:'Y1Q4',
    amount:60, shareCapitalPart:40, capitalReservePart:20,
    haircutAmount:15, haircutTreatment:'capital_reserve'
  });
  assert.equal(mapped.events.length,2);
  const s = SOCE.buildStatement({ openingEquity:opening, events:mapped.events });
  assert.equal(s.movements.shareCapital,40);
  assert.equal(s.movements.capitalReserve,35);
  assert.equal(s.totals.movement,75);
});

test('17H-SOCE-22 transaction mapping keeps equity transfer separate from target-company equity', () => {
  const mapped = SOCE.mapTransactionToEquityEvents({transactionCode:'CAP-03',id:'ACQ-1',amount:50,teamId:'T1'});
  assert.equal(mapped.events.length,1);
  assert.equal(mapped.events[0].type,'equity_transfer');
  const s = SOCE.buildStatement({openingEquity:opening,events:mapped.events});
  assert.equal(s.totals.movement,0);
  assert.equal(mapped.effect.path,'ownership_only');
});

test('17H-SOCE-23 debt repayment changes equity only through separately supplied interest profit/loss', () => {
  const mapped = SOCE.mapTransactionToEquityEvents({transactionCode:'CRI-01',id:'RP-1',amount:100,netProfitDelta:-5,teamId:'T1'});
  assert.equal(mapped.events.length,2);
  const s = SOCE.buildStatement({openingEquity:opening,events:mapped.events});
  assert.equal(s.totals.movement,-5);
});

test('17H-SOCE-24 asset purchase does not create equity movement; disposal result is supplied via P&L', () => {
  const mapped = SOCE.mapTransactionToEquityEvents({transactionCode:'CAP-04',id:'ASSET-1',netProfitDelta:7,teamId:'T1'});
  assert.equal(mapped.events.length,2);
  assert.equal(mapped.events[0].type,'asset_purchase');
  assert.equal(mapped.events[1].type,'net_profit');
  const s = SOCE.buildStatement({openingEquity:opening,events:mapped.events});
  assert.equal(s.totals.movement,7);
});

test('17H-SOCE-25 negative operating result reduces retained earnings without changing capital', () => {
  const s = SOCE.buildStatement({openingEquity:opening,events:[{id:'LOSS-1',type:'net_profit',amount:-45}]});
  assert.equal(s.closing.retainedEarnings,175);
  assert.equal(s.closing.shareCapital,1000);
});
