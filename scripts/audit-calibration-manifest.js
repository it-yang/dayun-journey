#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { auditCalibrationManifest } = require('../src/vehicle-ledger-adapter');
function arg(name) { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : null; }
function readJson(file, label) { if (!file) throw new Error(`缺少${label}参数`); return JSON.parse(fs.readFileSync(path.resolve(file), 'utf8')); }
try {
  const assets = readJson(arg('--assets'), '--assets');
  const manifest = readJson(arg('--manifest'), '--manifest');
  const result = auditCalibrationManifest(assets, manifest, { requireVerified: !process.argv.includes('--allow-placeholder') });
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  process.exitCode = result.readyForProduction ? 0 : 2;
} catch (error) {
  process.stderr.write(`${error.code || 'PT20_CALIBRATION_AUDIT_ERROR'}: ${error.message}\n`);
  process.exitCode = 1;
}
