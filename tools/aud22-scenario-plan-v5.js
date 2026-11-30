'use strict';
// 45 distinct effective event profiles, each rotated through all eight seats; not executed evidence.
function scenarios(){const out=[];for(const demand of [.8,1,1.2])for(const fuel of [.9,1,1.2])for(const electric of [.8,.9,1,1.1,1.25]){const events={};for(let q=5;q<=12;q++){const e={};if(demand!==1)e.demand=demand;if(fuel!==1){e.diesel=fuel;e.gasoline=fuel;}if(electric!==1)e.electric=electric;if(Object.keys(e).length)events[q]=e;}out.push({id:'d'+Math.round(demand*100)+'-f'+Math.round(fuel*100)+'-e'+Math.round(electric*100),events});}return out;}
function plan(hashes){return require('../src/fairness-v5').makePlan({...hashes,years:8,seeds:[17],scenarios:scenarios()});}
module.exports={scenarios,plan};
