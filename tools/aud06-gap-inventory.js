'use strict';
// Reproducible teaching baseline only. Report field paths and labels, never save state or credentials.
const {create}=require('../src/governance');
const {preview}=require('../src/parameter-review-v5');

const p=preview(create().state);
function select(predicate){
 return p.rows.filter(predicate).map(r=>({
  path:r.path,unit:r.unit,runtimeStatus:r.runtimeEvidenceStatus,provenanceStatus:r.provenanceStatus,repositoryBaselineStatus:r.repositoryBaselineStatus
 }));
}
console.log(JSON.stringify({
 scope:'repository default teaching baseline',
 parameterHash:p.parameterHash,
 inventoryFingerprint:p.fingerprint,
 totalLeaves:p.rows.length,
 runtimeCounts:p.runtimeCoverage.counts,
 provenanceCounts:p.provenanceCoverage.counts,
 repositoryBaselineCoverage:p.repositoryBaselineCoverage,
 closureStatus:'partial',
 independentApproval:p.provenanceCoverage.independentApproval,
 gaps:{
  unclassifiedUsage:select(r=>r.runtimeEvidenceStatus==='unclassified'),
  candidateWithoutRuntimeFixture:select(r=>r.runtimeEvidenceStatus==='candidate_unverified'),
  unclassifiedOrUnboundProvenance:select(r=>['unclassified','unbound_source'].includes(r.provenanceStatus))
 }
},null,2));
