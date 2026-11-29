'use strict';

// 17H/17J runtime file layout: server.js is at project root; all other
// critical runtime modules live under src/. Keep this list tied to the
// actual checked-in project rather than the older candidate's hypothetical ai.js/engine.js.
const REQUIRED = Object.freeze([
  'src/assets.js',
  'src/quarterly-transactions.js',
  'server.js',
  'src/ledger.js',
  'src/finance.js',
  'src/contracts.js',
  'src/capital.js',
  'src/crisis-engine.js',
  'src/league.js',
  'src/advisors.js',
  'src/model-provider.js',
  'src/governance.js',
  'src/durable-store.js'
]);
function inspectMainSourceManifest(manifest) {
  const blockers = [];
  if (!manifest || manifest.release !== 'RC4.2.0-17J') blockers.push('缺少可核验的RC4.2.0-17J主工程清单');
  const files = manifest?.files || {};
  for (const relativePath of REQUIRED) {
    const row = files[relativePath];
    if (!row) blockers.push(`缺少主工程文件：${relativePath}`);
    else if (typeof row.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(row.sha256)) blockers.push(`${relativePath}缺少有效SHA-256`);
    else if (row.path !== relativePath) blockers.push(`${relativePath}源码路径与清单键不一致`);
  }
  if (manifest?.sourceArchiveSha256 && !/^[a-f0-9]{64}$/i.test(manifest.sourceArchiveSha256)) blockers.push('主工程归档SHA-256格式无效');
  return { readyForRebase: blockers.length === 0, status: blockers.length ? 'blocked' : 'ready-for-source-rebase', requiredFiles: REQUIRED, blockers };
}
module.exports = { REQUIRED, inspectMainSourceManifest };
