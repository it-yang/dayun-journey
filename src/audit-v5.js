'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const read=(p)=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const hash=(p)=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,p))).digest('hex');
const count=rs=>rs.reduce((a,r)=>(a[r.status]=(a[r.status]||0)+1,a),{});
const same=(a,b)=>JSON.stringify([...a].sort())===JSON.stringify([...b].sort());
function validate(d,{checkFiles=true}={}){
 const errors=[],require=(ok,msg)=>{if(!ok)errors.push(msg)};
 const sets={requirements:read('config/requirements-audit-17e.json').items.map(x=>'Q'+String(x.id).padStart(2,'0')),tasks:read('config/release-backlog-17e.json').tasks.map(x=>x.id),fastbus:read('config/fastbus-regression-matrix.json').checks.map(x=>x.id),transactions:read('config/transaction-coverage-17j.json').items.map(x=>x.id)};
 for(const [k,ids] of Object.entries(sets)){
  const rs=d[k]||[];require(same(rs.map(r=>r.id),ids),k+' missing/duplicate ID');
  const c=count(rs);require(same(Object.entries(c).map(x=>x.join(':')),Object.entries(d.counts[k]||{}).map(x=>x.join(':'))),k+' stale counts');
  for(const r of rs){require(Object.hasOwn(d.statusLegend,r.status),r.id+' invalid status');require(Boolean(r.remaining),r.id+' missing remaining/scope');if(r.status==='closed_software')require(r.closure?.decision&&r.closure?.scope&&r.closure?.review&&r.closure?.evidence?.length&&r.evidence?.length,r.id+' closure lacks review/evidence');if(r.status==='representative_pass')require(r.evidence?.length,r.id+' representative pass lacks evidence');for(const p of [...(r.evidence||[]),...(r.closure?.evidence||[])])require(Object.hasOwn(d.evidenceSha256,p),r.id+' unregistered evidence '+p);}
 }
 const pk=d.packets||[],pids=Array.from({length:10},(_,i)=>'PK-'+String(i+1).padStart(2,'0'));
 require(same(pk.map(p=>p.id),pids),'packet IDs');require(same(pk.flatMap(p=>p.taskIds),sets.tasks),'tasks must have one primary packet');
 for(const t of d.tasks)require(pk.find(p=>p.id===t.packet)?.taskIds.includes(t.id),t.id+' packet mapping');
 for(const q of d.requirements){require(q.relatedTasks?.length&&q.relatedTasks.every(id=>sets.tasks.includes(id)),q.id+' orphan task');require(q.packets?.length&&q.packets.every(id=>pk.find(p=>p.id===id)?.requirementIds.includes(q.id)),q.id+' missing packet');}
 for(const q of d.requirements){require(Array.isArray(q.relatedTasks)&&new Set(q.relatedTasks).size===q.relatedTasks.length&&Array.isArray(q.packets)&&new Set(q.packets).size===q.packets.length,q.id+' duplicate trace link');require(Array.isArray(q.relatedTasks)&&Array.isArray(q.packets)&&q.relatedTasks.every(id=>q.packets.includes(d.tasks.find(t=>t.id===id)?.packet)),q.id+' linked task packet missing');}
 for(const p of pk)require(same(p.requirementIds,d.requirements.filter(q=>q.packets.includes(p.id)).map(q=>q.id)),p.id+' reverse Q mapping');
 require(d.fastbus.every(r=>pids.includes(r.packet)), 'fastbus orphan packet');
 require(d.transactions.every(r=>pids.includes(r.packet)&&['pending','representative_pass'].includes(r.nativeBrowser)&&r.negativePaths==='pending_full_matrix'&&(r.nativeBrowser!=='representative_pass'||(Number.isSafeInteger(r.nativeEvidence?.runId)&&r.nativeEvidence.runId>0&&Number.isSafeInteger(r.nativeEvidence?.artifactId)&&r.nativeEvidence.artifactId>0&&r.evidence?.includes('docs/AUD07-native-representative-evidence.md')))),'transaction acceptance boundary');
 const aud07=d.tasks.find(t=>t.id==='AUD-07');
 if(aud07?.status==='closed_software'){
  require(aud07.scope==='software_only'&&aud07.closure?.evidence?.includes('docs/AUD07-software-closure.md')&&aud07.closure?.evidence?.includes('evidence/audit-v5/aud07-native-stage3-verification.json'),'AUD-07 scoped closure requires trace evidence');
  require(d.transactions.every(r=>{const x=r.softwareAcceptance;return x?.scope==='enumerated_cross_layer'&&Number.isSafeInteger(x.runId)&&x.runId>0&&Number.isSafeInteger(x.jobId)&&x.jobId>0&&/^[a-f0-9]{40}$/.test(x.sourceHead)&&x.browserUnauthorized===403&&x.browserStaleQuarter===409&&x.persistedBytesUnchanged===true&&x.perEntityJournalBalanced===true&&Number.isSafeInteger(x.accountChecks)&&x.accountChecks>0&&x.engineRollback===true&&r.nativeBrowser==='representative_pass'&&r.negativePaths==='pending_full_matrix'&&r.evidence.includes('evidence/audit-v5/aud07-native-stage3-verification.json');})&&new Set(d.transactions.map(r=>r.softwareAcceptance?.jobId)).size===16,'AUD-07 closure requires sixteen bounded cross-layer evidence records');
 }
 const aud20=d.tasks.find(t=>t.id==='AUD-20');
 if(aud20?.status==='closed_software'){
  const x=aud20.closure?.verification;
  require(aud20.scope==='software_only'&&aud20.closure.evidence.includes('docs/AUD20-local-rule-software-closure.md')&&aud20.closure.evidence.includes('evidence/audit-v5/aud20-main107-verification.json'),'AUD-20 scoped closure lacks trace evidence');
  require(x?.scope==='local_rule_authorized_host_only'&&x.mainCommit==='95219da6be8a95d8db82a0cd8abdcc5aea2d1b40'&&x.runId===46238303807&&x.jobId===141269260890&&x.conclusion==='success'&&x.tests===1065&&x.passed===1065&&x.failed===0&&x.cancelled===0&&x.skipped===0&&x.auditPassed===8,'AUD-20 verified main CI missing');
  require(x?.externalAiVerified===false&&x?.liveWorkshopVerified===false&&x?.postedQuarterReversalVerified===false&&d.requirements.find(q=>q.id==='Q32')?.status==='partial'&&d.requirements.find(q=>q.id==='Q10')?.status==='partial'&&d.tasks.find(t=>t.id==='AUD-19')?.status==='external'&&d.tasks.find(t=>t.id==='AUD-29')?.status==='external','AUD-20 unresolved scope must remain open');
  require(Array.isArray(x?.seasons)&&x.seasons.length===3&&[5,8,10].every(y=>x.seasons.some(s=>s.years===y&&s.quarters===y*4&&s.autoSettlements===y*4&&s.teams===8&&s.tasks===11)),'AUD-20 three season evidence missing');
 }
 const aud23=d.tasks.find(t=>t.id==='AUD-23');
 if(aud23?.status==='closed_software'){
  const x=aud23.closure?.verification,b=x?.browser;
  require(aud23.scope==='software_only'&&aud23.closure?.evidence?.includes('docs/AUD23-local-season-software-closure.md')&&aud23.closure?.evidence?.includes('evidence/audit-v5/aud23-native-verification.json'),'AUD-23 scoped closure lacks trace evidence');
  require(x?.scope==='local_season_management_and_opt_in_comparison'&&x.sourceHead==='6397f1f725235c702d57f04db3851278c0ff9eb9'&&x.mergedCommit==='88b4da71b17a329ae2bb394c38f7df31fad7640b'&&x.sourceRunId===46239813299&&x.sourceJobId===141273828937&&x.sourceConclusion==='success'&&x.tests===1066&&x.passed===1066&&x.failed===0&&x.skipped===0&&x.cancelled===0&&x.auditPassed===8,'AUD-23 source verification missing');
  require(x?.browserRunId===46239813275&&x.browserJobId===141273828556&&b?.status==='PASS'&&b.nativeBrowser===true&&b.createdSeasons===3&&b.pageErrors===0&&['cloneFrozenParameters','comparisonGuard','independentPorts','crossSeasonCredentialRejected','archiveRestore','learnerConsentAndAssessment','consentWithdrawalRejected','credentialInputsCleared'].every(k=>b[k]===true),'AUD-23 native evidence incomplete');
  require(x?.realIdentityLinkageVerified===false&&x?.liveWorkshopVerified===false&&d.requirements.find(q=>q.id==='Q01')?.status==='partial'&&d.tasks.find(t=>t.id==='AUD-29')?.status==='external','AUD-23 unresolved scope must remain open');
 }
 for(const [id,qs,browserRunId,jobId] of [['AUD-15',['Q39','Q40'],46237362740,141266246111],['AUD-28',['Q45'],46256821806,141327198220]]){
  const t=d.tasks.find(x=>x.id===id);if(t?.status!=='closed_software')continue;const v=t.closure?.verification,b=v?.browser;
  require(t.scope==='software_only'&&t.closure?.evidence?.includes('evidence/audit-v5/p1-line-takeover-scope.json')&&t.closure?.evidence?.includes('docs/V5-bounded-line-takeover-closure.md')&&v?.browserRunId===browserRunId&&v?.browserJobId===jobId&&b?.status==='PASS'&&b.pageErrors===0,id+' scoped native evidence missing');
  require(id==='AUD-15'?v?.realRegionalVerified===false&&b?.exportedLines===10&&b?.quarters===2&&b?.eightTeamsApproved===true&&b?.marketConservation===true&&b?.financialReconciliation===true&&b?.closed==='closed'&&b?.reopened==='operating':v?.realHistoricalDataVerified===false&&v?.liveWorkshopVerified===false&&b?.nativeTakeoverReview===true&&b?.actualQuarterSettled===1,id+' scoped evidence incomplete');
  require(qs.every(q=>d.requirements.find(x=>x.id===q)?.status==='partial')&&d.tasks.find(t=>t.id==='AUD-29')?.status==='external',id+' unresolved scope must remain open');
 }
 for(const [id,q,runId,jobId] of [['AUD-09','Q42',46234708288,141258061173],['AUD-11','Q46',46255406516,141322765421]]){
 const t=d.tasks.find(x=>x.id===id);if(t?.status!=='closed_software')continue;const v=t.closure?.verification;
 require(t.scope==='software_only'&&t.closure?.evidence?.includes('evidence/audit-v5/pr87-88-and-finance-closure.json')&&t.closure?.evidence?.includes('docs/V5-bounded-transaction-finance-closure.md')&&v?.runId===runId&&v?.jobId===jobId&&v?.tests===v?.passed,id+' scoped verification missing');
 require(id==='AUD-09'?v?.timeline===true&&v?.pendingCancellationRetry===true&&v?.rejectionAudit===true&&v?.backup?.rejectionSidecarBackup===true&&v?.postedReversalVerified===false&&v?.permanentComplianceLogVerified===false:v?.settledCashTax===true&&v?.actualTaxRulesVerified===false&&v?.actualAgingVerified===false,id+' scoped boundaries incomplete');
 require(d.requirements.find(x=>x.id===q)?.status==='partial'&&d.tasks.find(t=>t.id==='AUD-29')?.status==='external',id+' unresolved scope must remain open');
 }
 const aud33=d.tasks.find(t=>t.id==='AUD-33');if(aud33?.status==='closed_software'){const v=aud33.closure?.verification,b=v?.browser;
 require(aud33.scope==='software_only'&&aud33.closure?.evidence?.includes('evidence/audit-v5/pr72-84-dispatch-closure.json')&&aud33.closure?.evidence?.includes('docs/V5-bounded-dispatch-closure.md')&&v?.browserRunId===46244732693&&v?.browserJobId===141289189005&&b?.status==='PASS'&&b?.checks?.length===10&&b?.checks?.includes('fastbus cap and financial reconciliation')&&b?.pageErrors===0&&v?.terminal?.quarters===20&&v?.terminal?.teamQuarters===160&&v?.terminal?.tests===1104&&v?.terminal?.passed===1104,'AUD-33 scoped verification missing');
 require(v?.actualTripCostVerified===false&&v?.liveWorkshopVerified===false&&['Q03','Q16'].every(id=>d.requirements.find(q=>q.id===id)?.status==='partial')&&d.tasks.find(t=>t.id==='AUD-29')?.status==='external','AUD-33 unresolved scope must remain open');}
 const aud17=d.tasks.find(t=>t.id==='AUD-17');if(aud17?.status==='closed_software'){
  const v=aud17.closure?.verification,b=v?.browser;
  require(aud17.scope==='software_only'&&aud17.closure.evidence.includes('evidence/audit-v5/aud17-formative-closure-verification.json')&&v?.scope==='local_voluntary_formative_learning_and_private_evidence'&&v?.sourceHead==='8f0767ca9aef1e741d8c85a3051cbcfbda7215fd'&&v?.mergedCommit==='eac6f8efcc53834d1c1bde457618ff6ebc97457e'&&v?.sourceRunId===46331062899&&v?.sourceJobId===141560729629&&v?.sourceConclusion==='success'&&v?.tests===1162&&v?.passed===1162&&v?.failed===0&&v?.skipped===0&&v?.cancelled===0&&v?.auditPassed===13&&v?.syntheticCaseCombinations===1458,'AUD-17 scoped source evidence missing');
  require(v?.browserRunId===46256821806&&v?.browserJobId===141327198220&&b?.status==='PASS'&&b?.nativeBrowser===true&&b?.consentingFixtureMembers===48&&b?.nativeGroupSave===true&&b?.nativeGroupWithdrawal===true&&b?.pageErrors===0,'AUD-17 scoped native evidence incomplete');
  require(['realIdentityVerified','psychometricValidityVerified','liveWorkshopVerified','recordingPrivacyApproved','realNinetyDayTransferVerified'].every(k=>v?.[k]===false)&&['Q02','Q08','Q11','Q13','Q21','Q31','Q35','Q36','Q37'].every(id=>d.requirements.find(q=>q.id===id)?.status==='partial')&&['AUD-19','AUD-29'].every(id=>d.tasks.find(t=>t.id===id)?.status==='external')&&d.tasks.find(t=>t.id==='AUD-25')?.status==='partial','AUD-17 unresolved scope must remain open');
 }
 for(const id of ['AUD-13','AUD-14']){
  const t=d.tasks.find(x=>x.id===id);if(t?.status!=='closed_software')continue;
  const v=t.closure?.verification,b=v?.browser;
  require(t.scope==='software_only'&&t.closure.evidence.includes('evidence/audit-v5/aud13-14-market-native-closure.json')&&v?.scope==='representative_teaching_cohort_and_external_competition'&&v?.sourceHead==='21c375d143e34b134c99a660ebb1a3ba0db3446c'&&v?.mergedCommit==='1ecc31aee2ee34e79ca777c3cbd12602886b7613'&&v?.sourceRunId===46339620913&&v?.sourceJobId===141587926100&&v?.sourceConclusion==='success'&&v?.tests===1164&&v?.passed===1164&&v?.failed===0&&v?.cancelled===0&&v?.skipped===0&&v?.auditPassed===14&&v?.seasonQuarters===92&&JSON.stringify(v?.seasonYears)==='[5,8,10]',id+' scoped source evidence missing');
  require(v?.browserRunId===46339621079&&v?.browserJobId===141587926713&&b?.status==='PASS'&&b?.nativeBrowser===true&&b?.teamsApproved===8&&b?.settledQuarters===1&&b?.pools===8&&b?.businesses===11&&b?.lines===10&&b?.pageErrors===0&&['hostAuditVerified','cohortConservation','externalCompetitionVisible','fastbusPriceEdited','fastbusTicketPolicy','teamIsolation','financialReconciliation'].every(k=>b?.[k]===true),id+' scoped native evidence incomplete');
  require(['realCustomerDataVerified','realTransportDataVerified','fullRegionalNetworkVerified','liveWorkshopVerified','actualNamedCustomersVerified'].every(k=>v?.[k]===false)&&['Q07','Q39','Q43','Q44'].every(q=>d.requirements.find(x=>x.id===q)?.status==='partial')&&d.tasks.find(x=>x.id==='AUD-29')?.status==='external',id+' unresolved scope must remain open');
 }
 for(const id of ['AUD-16','AUD-26']){
  const t=d.tasks.find(x=>x.id===id);if(t?.status!=='closed_software')continue;
  const v=t.closure?.verification,b=v?.browser;
  require(t.scope==='software_only'&&t.closure.evidence.includes('evidence/audit-v5/aud16-26-bounded-closure-verification.json')&&v?.sourceHead==='d9820d78721b012f1d7e2cd10988dd5c7c8dd232'&&v?.mergedCommit==='2e2e17d894a6d111ef01aa2da2524cea3623d785'&&v?.sourceRunId===46340822603&&v?.sourceJobId===141591792479&&v?.sourceConclusion==='success'&&v?.tests===1165&&v?.passed===1165&&v?.failed===0&&v?.cancelled===0&&v?.skipped===0&&v?.auditPassed===15&&v?.identicalTree==='fdc2e75e1d5202e152a0728ab9e48ad2aa72686e',id+' scoped source evidence missing');
  const hasChecks=ns=>Array.isArray(v?.sourceChecks)&&ns.every(n=>v.sourceChecks.some(x=>x.number===n&&typeof x.label==='string'&&x.label.length>0));
  if(id==='AUD-16'){
   require(v?.scope==='fixed_teaching_seat_templates_and_draft_authority'&&hasChecks([164,165,166,167,168,169,567,864,865,868,964,965,966,967,968,969,1045])&&v?.browserRunId===46256821806&&v?.browserJobId===141327198220&&b?.status==='PASS'&&b?.nativeBrowser===true&&b?.nativeCredentialStop===true&&b?.reissueAPI===true&&b?.pageErrors===0,id+' scoped organization evidence incomplete');
   require(['arbitraryHierarchyVerified','ceoSubstituteSignatureVerified','liveWorkshopVerified'].every(k=>v?.[k]===false)&&['Q02','Q05','Q06','Q13','Q16','Q30','Q34','Q36','Q37'].every(q=>d.requirements.find(x=>x.id===q)?.status==='partial'),id+' unresolved scope must remain open');
  }else{
   require(v?.scope==='local_compatible_season_recovery_and_readonly_historical_archive'&&v?.processKillVerified===true&&hasChecks([192,194,218,219,220,752,753,754,755,757,758,759,760,960,963,972,973,974,975,976,977,978,993,995,996,997]),id+' scoped recovery evidence incomplete');
   require(['physicalPowerLossVerified','actualLegacyAnnualArchiveVerified','offsiteDisasterRecoveryVerified','longTermCapacityVerified','liveWorkshopVerified'].every(k=>v?.[k]===false)&&d.requirements.find(x=>x.id==='Q26')?.status==='partial',id+' unresolved scope must remain open');
  }
  require(d.tasks.find(x=>x.id==='AUD-29')?.status==='external',id+' live workshop gate must remain open');
 }
 for(const id of ['AUD-10','AUD-12']){
  const t=d.tasks.find(x=>x.id===id);if(t?.status!=='closed_software')continue;
  const v=t.closure?.verification,ns=id==='AUD-10'?[201,202,1093,1165,1166,1167,1169,1171,1172]:[193,194,195,198,205,206,1082,1084,1086,1169,1171,1172,1182];
  require(t.scope==='software_only'&&t.closure?.evidence?.includes('evidence/audit-v5/dec01-capital-crisis-closeout-verification.json')&&t.closure?.evidence?.includes('docs/V5-bounded-capital-crisis-closure.md')&&v?.sourceHead==='91841b6f69e2726d184f9f283a629f3043407b33'&&v?.sourceRunId===46597787036&&v?.sourceJobId===142471133301&&v?.sourceConclusion==='success'&&v?.tests===1457&&v?.passed===1457&&v?.failed===0&&v?.skipped===0&&v?.cancelled===0&&v?.todo===0&&v?.auditPassed===18&&v?.workflowsPassed===14,id+' scoped source evidence missing');
  require(v?.scope===(id==='AUD-10'?'enumerated_capital_equity_reconciliation':'enumerated_crisis_lifecycle')&&Array.isArray(v?.sourceChecks)&&ns.every(n=>v.sourceChecks.some(c=>c.number===n&&typeof c.label==='string'&&c.label.length>0)),id+' original acceptance evidence incomplete');
  require(['liveWorkshopVerified','actualLegalValuationVerified','complexIntercompanyDebtToEquityVerified','dividendPaymentVerified','complexInterestWriteoffVerified'].every(k=>v?.[k]===false)&&['Q29','Q46'].every(q=>d.requirements.find(x=>x.id===q)?.status==='partial')&&d.tasks.find(x=>x.id==='AUD-29')?.status==='external',id+' unresolved scope must remain open');
 }
 const ext=d.extensionTasks||[];require(ext.length===1&&ext[0].id==='AUD-37','AUD-37 extension task missing');for(const t of ext){require(t.priority==='P0'&&t.status==='partial'&&t.acceptance?.length>=5&&t.remaining&&t.relatedRequirements?.every(id=>sets.requirements.includes(id))&&t.evidence?.every(p=>Object.hasOwn(d.evidenceSha256,p)),t.id+' extension trace incomplete');}require(same(Object.entries(count(ext)).map(x=>x.join(':')),Object.entries(d.extensionCounts||{}).map(x=>x.join(':'))),'extension counts');
 require(d.releaseStatus==='candidate_only','candidate audit cannot authorize formal release');
 require(same((d.releaseGates||[]).map(g=>g.id),['G-01','G-02','G-03'])&&d.releaseGates.every(g=>g.status==='pending'),'external gates cannot be closed by this audit');
 const hist=['config/requirements-audit-17e.json','config/release-backlog-17e.json','config/fastbus-regression-matrix.json','config/transaction-coverage-17e.json','config/transaction-coverage-17j.json','docs/17J-融合验收状态.json'];
 require(same(Object.keys(d.historicalSources||{}),hist),'historical source registry');
 if(checkFiles) for(const [p,h] of Object.entries({...d.historicalSources,...d.evidenceSha256})){try{const resolved=path.resolve(root,p);require(resolved.startsWith(root+path.sep)&&fs.realpathSync(resolved).startsWith(root+path.sep)&&hash(p)===h,'hash mismatch '+p)}catch{errors.push('missing evidence '+p)}}
 return {ok:!errors.length,errors,counts:Object.fromEntries(Object.keys(sets).map(k=>[k,count(d[k])]))};
}
module.exports={validate,load:()=>read('config/audit-v5.json')};
