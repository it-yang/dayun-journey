'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { REQUIRED } = require('../src/main-source-gate');
const root = path.resolve(process.argv[2] || '');
if (!process.argv[2] || !fs.existsSync(root)) {
  process.stderr.write('Usage: node scripts/build-main-source-manifest.js /path/to/extracted-project\n');
  process.exit(2);
}
const files = {};
const missing = [];
for (const relativePath of REQUIRED) {
  const file = path.join(root, relativePath);
  if (!fs.existsSync(file)) { missing.push(relativePath); continue; }
  const bytes = fs.readFileSync(file);
  files[relativePath] = { path: relativePath, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), sizeBytes: bytes.length };
}
const sourceArchiveSha256 = crypto.createHash('sha256').update(JSON.stringify(files)).digest('hex');
const out = { release: 'RC4.2.0-17J', sourceArchiveSha256, generatedAt: new Date().toISOString(), files, missing };
process.stdout.write(JSON.stringify(out, null, 2) + '\n');
if (missing.length) process.exit(1);
