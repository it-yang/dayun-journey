'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const script = path.join(__dirname, '..', 'scripts', 'audit-calibration-manifest.js');
function fixture(status = 'verified') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt20-calibration-'));
  const assets = { revision: 1, vehicles: [{ vehicleId: 'BUS-D-001', status: 'active', propulsion: 'diesel', litresPer100Km: 28, seats: 39, acquisitionCost: 120 }] };
  const manifest = { schemaVersion: 'pt20-vehicle-calibration-manifest-v1', vehicles: [{ vehicleId: 'BUS-D-001', propulsion: 'diesel', status, effectiveFrom: '2026-01-01', energyPrices: { dieselPricePerLitre: 7.2 }, evidence: { vehicleRegistry: 'FA-001', energyConsumption: 'FUEL-TEST-001', energyPrice: 'FUEL-INVOICE-001' } }] };
  const assetsFile = path.join(dir, 'assets.json'), manifestFile = path.join(dir, 'manifest.json');
  fs.writeFileSync(assetsFile, JSON.stringify(assets)); fs.writeFileSync(manifestFile, JSON.stringify(manifest));
  return { dir, assetsFile, manifestFile };
}
test('PT20 calibration CLI returns ready JSON for verified evidence', () => {
  const f = fixture();
  try {
    const r = spawnSync(process.execPath, [script, '--assets', f.assetsFile, '--manifest', f.manifestFile], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).readyForProduction, true);
  } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
});
test('PT20 calibration CLI fails closed for teaching placeholders', () => {
  const f = fixture('teaching-placeholder');
  try {
    const r = spawnSync(process.execPath, [script, '--assets', f.assetsFile, '--manifest', f.manifestFile], { encoding: 'utf8' });
    assert.equal(r.status, 2);
    assert.equal(JSON.parse(r.stdout).readyForProduction, false);
  } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
});
