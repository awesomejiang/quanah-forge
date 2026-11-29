import {test} from 'node:test';
import assert from 'node:assert/strict';
import {heroicCosts,equipmentCosts,attemptCost,calculate,exactExpectation,rate,resetStar} from '../engine.js';
test('Heroic base costs match GMS level 250 coefficients and retain the 19 to 20 spike',()=>{
 const costs=heroicCosts(250);
 assert.equal(costs.length,30);
 assert.deepEqual(costs.slice(15,22),[139289100,164060800,255250300,632932500,1130808000,290257600,526565100]);
 assert.ok(costs[19]>costs[20]*3);
 assert.equal(heroicCosts(200)[16],83999600);
 assert.deepEqual(heroicCosts(259),costs);
});
test('Heroic seven-tenths discount excludes safeguard premium and never discounts Quanah',()=>{
 const c=heroicCosts(250);
 assert.equal(attemptCost(18,c,4,false,'heroic','nearest',true),Math.round(c[18]*6.5*.7));
 assert.equal(attemptCost(17,c,1,true,'heroic','nearest',true),Math.round(c[17]*2.7));
 assert.equal(attemptCost(17,c,1,true,'heroic','nearest',false),c[17]*3);
 const q=equipmentCosts(250);
 assert.equal(attemptCost(17,q,1,true,'equipment','nearest',true),q[17]*3);
});
test('Heroic exact expectation and simulation use the same discounted attempt prices',()=>{
 const o={profile:'heroic',level:250,current:18,target:19,costs:heroicCosts(250),mesoDiscount:true,destructionEvent:true,trials:1,budget:1e12,mode:4,includeDistribution:true};
 const r=calculate(o,()=>0),cost=attemptCost(18,o.costs,4,false,'heroic','nearest',true);
 assert.equal(r.runs[0],cost);assert.equal(r.booms,0);
 assert.equal(r.mean,cost/rate(18,4).success);
 const target=24,options={...o,target,mode:1};
 const v=Array.from({length:target+1},(_,current)=>current===target?0:exactExpectation({...options,current}).mean);
 for(let s=0;s<target;s++){
  const {success:p,destroy:d}=rate(s,1,false,true);
  const next=attemptCost(s,o.costs,1,false,'heroic','nearest',true)+p*v[s+1]+(1-p-d)*v[s]+d*v[resetStar(s)];
  assert.ok(Math.abs(next-v[s])<.01);
 }
 assert.ok(Number.isFinite(calculate({...options,target:30}).mean));
});
