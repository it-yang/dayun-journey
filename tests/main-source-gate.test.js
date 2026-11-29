'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { REQUIRED, inspectMainSourceManifest } = require('../src/main-source-gate');

test('main-source gate fails closed when 17J source manifest is unavailable', () => {
  const out = inspectMainSourceManifest(null);
  assert.equal(out.readyForRebase, false);
  assert.equal(out.status, 'blocked');
  assert.ok(out.blockers.length > 0);
});

test('main-source gate matches all actual 17J runtime paths and SHA-256 values', () => {
  const files = Object.fromEntries(REQUIRED.map(name => [name, { path: name, sha256: 'a'.repeat(64) }]));
  const out = inspectMainSourceManifest({ release: 'RC4.2.0-17J', files, sourceArchiveSha256: 'b'.repeat(64) });
  assert.equal(out.readyForRebase, true);
  assert.equal(out.status, 'ready-for-source-rebase');
  delete files['src/finance.js'];
  assert.equal(inspectMainSourceManifest({ release: 'RC4.2.0-17J', files }).readyForRebase, false);
});
