'use strict';
// Offline teaching-case quality gate. No learner records, answers or answer keys are exported.
const C=require('../src/talent-cases-v5');
const dimensions=['strategy','finance','market','operations','collaboration','reflection'];
function check(ok,message){if(!ok)throw Error(message);}
function inspect(phase){
 const questions=C.questions(phase),feedback=C.feedback(phase);
 check(questions.length===6&&feedback.length===6,'six dimensions required');
 check(questions.map(q=>q.id).join(',')===dimensions.join(','),'dimension ordering mismatch');
 check(feedback.map(q=>q.id).join(',')===dimensions.join(','),'feedback ordering mismatch');
 const keys=Object.fromEntries(feedback.map(q=>[q.id,q.correct]));
 const optionPositions=[0,0,0],scoreDistribution=Array(7).fill(0),perDimension=Object.fromEntries(dimensions.map(d=>[d,0]));
 for(const q of questions){
  check(Object.keys(q).sort().join(',')==='id,options,prompt','public question must not contain answers');
  check(typeof q.prompt==='string'&&q.prompt.trim().length>0,'missing question');
  check(q.options.length===3&&q.options.every(o=>typeof o==='string'&&o.trim().length>0)&&new Set(q.options).size===3,'invalid options');
  check(Number.isInteger(keys[q.id])&&keys[q.id]>=0&&keys[q.id]<3,'invalid key');
  optionPositions[keys[q.id]]++;
 }
 check(feedback.every(f=>typeof f.explanation==='string'&&f.explanation.trim().length>0),'missing explanation');
 // Enumerate every possible complete response, independently compare each dimension and total.
 for(let i=0;i<3**6;i++){
  let n=i;const answers={};for(const d of dimensions){answers[d]=n%3;n=Math.floor(n/3);}
  const before=JSON.stringify(answers),g=C.grade(phase,answers);
  const expected=dimensions.filter(d=>answers[d]===keys[d]);
  check(g.version===C.version&&g.total===6&&g.correctCount===expected.length,'grading total mismatch');
  check(g.items.length===6&&g.items.every((x,j)=>x.id===dimensions[j]&&x.correct===expected.includes(x.id)),'dimension score mismatch');
  check(JSON.stringify(answers)===before&&JSON.stringify(g.answers)===before&&g.answers!==answers,'answer mutation or alias');
  scoreDistribution[g.correctCount]++;for(const d of expected)perDimension[d]++;
 }
 check(scoreDistribution.join(',')==='64,192,240,160,60,12,1','score distribution mismatch');
 check(Object.values(perDimension).every(n=>n===243),'dimension distribution mismatch');
 check(optionPositions.every(n=>n===2),'answer positions are not balanced');
 // Reject incomplete, extra, out-of-range, fractional and wrong-type responses.
 const invalid=[null,[],{}, {...keys,extra:0},{...keys,strategy:-1},{...keys,strategy:3},{...keys,strategy:.5},{...keys,strategy:'0'}];
 for(const a of invalid){let rejected=false;try{C.grade(phase,a);}catch(e){rejected=e.code==='INVALID';}check(rejected,'invalid response accepted');}
 // Returned option arrays must be detached from the actual question bank.
 questions[0].options[0]='mutated';check(C.questions(phase)[0].options[0]!=='mutated','mutable question bank');
 return {phase,questionCount:6,combinations:729,scoreDistribution,balancedAnswerPositions:true,invalidCasesRejected:invalid.length,dimensionCount:6};
}
function run(){
 const pre=inspect('pre'),post=inspect('post');
 check(C.questions('pre').every((q,i)=>q.prompt!==C.questions('post')[i].prompt),'pre/post questions must be distinct');
 return {version:C.version,scope:'synthetic_scoring_consistency_only',forms:[pre,post],totalCombinations:pre.combinations+post.combinations,psychometricValidityVerified:false,realLearnerEffectVerified:false,independentApproval:false};
}
if(require.main===module)console.log(JSON.stringify(run(),null,2));
module.exports={run};
