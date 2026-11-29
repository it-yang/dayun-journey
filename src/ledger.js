'use strict';

const clone = (x) => structuredClone(x);
const money = (x, field='amount') => {
  if (!Number.isFinite(x) || x < 0 || x > 1e12) throw Object.assign(new Error(`非法金额: ${field}`), { code: 'INVALID_MONEY', details: { field, value: x } });
  return Math.round((x + Number.EPSILON) * 100) / 100;
};

function createLedger() { return { schemaVersion: 1, journals: [], journalIds: [] }; }

function validateJournal(journal) {
  if (!journal || typeof journal.id !== 'string' || !journal.id.trim()) throw Object.assign(new Error('凭证必须有唯一编号'), { code: 'JOURNAL_ID_REQUIRED' });
  if (!journal.periodId || !Array.isArray(journal.entries) || journal.entries.length < 2) throw Object.assign(new Error('凭证期间或分录缺失'), { code: 'JOURNAL_SHAPE_INVALID' });
  let debit = 0, credit = 0;
  for (const [index, e] of journal.entries.entries()) {
    if (!e || !e.teamId || !e.account || !['debit', 'credit'].includes(e.side)) throw Object.assign(new Error('分录字段不完整'), { code: 'JOURNAL_ENTRY_INVALID', details: { index } });
    const amount = money(e.amount, `entries[${index}].amount`);
    if (amount <= 0) throw Object.assign(new Error('分录金额必须大于0'), { code: 'JOURNAL_ENTRY_ZERO', details: { index } });
    if (e.side === 'debit') debit += amount; else credit += amount;
  }
  debit = money(debit); credit = money(credit);
  if (Math.abs(debit - credit) > 0.01) throw Object.assign(new Error('借贷不平衡'), { code: 'JOURNAL_UNBALANCED', details: { debit, credit } });
  return { debit, credit };
}

function postBatch(ledgerInput, journals) {
  const ledger = clone(ledgerInput || createLedger());
  if (!Array.isArray(journals) || !journals.length) throw Object.assign(new Error('凭证批次不能为空'), { code: 'JOURNAL_BATCH_EMPTY' });
  const seen = new Set(ledger.journalIds || []);
  const batchIds = new Set();
  for (const journal of journals) {
    validateJournal(journal);
    if (seen.has(journal.id) || batchIds.has(journal.id)) throw Object.assign(new Error('凭证重复，整批拒绝入账'), { code: 'JOURNAL_DUPLICATE', details: { journalId: journal.id } });
    batchIds.add(journal.id);
  }
  ledger.journals.push(...clone(journals));
  ledger.journalIds.push(...batchIds);
  return ledger;
}

function trialBalance(ledger, teamId) {
  const rows = new Map();
  for (const j of ledger.journals || []) for (const e of j.entries) {
    if (teamId && e.teamId !== teamId) continue;
    const key = `${e.teamId}::${e.account}`;
    const row = rows.get(key) || { teamId: e.teamId, account: e.account, debit: 0, credit: 0 };
    row[e.side] = money(row[e.side] + e.amount);
    rows.set(key, row);
  }
  return [...rows.values()].map(r => ({ ...r, netDebit: Math.round((r.debit - r.credit + Number.EPSILON) * 100) / 100 }));
}

module.exports = { money, createLedger, validateJournal, postBatch, trialBalance };
