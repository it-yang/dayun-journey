'use strict';
const fs=require('node:fs'),C=require('../src/calibration-440');
const [profilePath,years='8',output]=process.argv.slice(2);const profile=profilePath&&profilePath!=='--defaults'?JSON.parse(fs.readFileSync(profilePath,'utf8')):undefined;
const {report}=C.build(profile,Number(years));if(output)fs.writeFileSync(output,JSON.stringify(report,null,2));console.log(JSON.stringify({profileId:report.profileId,parameterHash:report.parameterHash,fields:report.fields.length,editableCandidates:report.fields.filter(f=>f.modelUsage==='quarter_model_candidate').length,changed:report.changed,externallyVerified:report.externallyVerified,productionReady:report.productionReady}));
