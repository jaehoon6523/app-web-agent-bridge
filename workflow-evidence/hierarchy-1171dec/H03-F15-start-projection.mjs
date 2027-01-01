import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const source=execFileSync('git',['show','1171dec:public/dashboard-start-actions.js'],{encoding:'utf8'});
const project=new Function('RunListKnowledgeStatus',source.replace(/^import[^\n]*\n/u,'').replace('export function','function')+';return projectDashboardStartActions;')(
  {AVAILABLE_EMPTY:'AVAILABLE_EMPTY',AVAILABLE_NONEMPTY:'AVAILABLE_NONEMPTY'});
const input={stateAvailable:true,runListKnowledge:{status:'AVAILABLE_NONEMPTY'},runtimeAvailable:true,
  extensionAuthenticated:true,preparationStartCapability:true,workflowStage:'START',preparationActive:false};
assert.equal(project({...input,hasUnfinishedRun:true}).canStartPreparation,false);
assert.equal(project({...input,hasUnfinishedRun:false}).canStartPreparation,true);
assert.equal(project(input).canStartPreparation,true);
console.log(JSON.stringify({scope:'fixed UI projection; synthetic inputs',unknownPermitsStart:true,
  actualRenderSuppliesBoolean:true},null,2));
