import assert from 'node:assert/strict';
import {createCompetition,recordResult,nextFixture,standings,prizes,sizes} from '../js/competicoes.js';
for(const format of ['campeonato','torneio','copa'])for(const count of sizes(format,32)){
 const participants=Array.from({length:count},(_,i)=>({id:'p'+i,level:i%6+1,human:i===0}));
 const c=createCompetition({format,count,mode:'bolinho',table:'mole',target:3,entry:10},participants,()=>.7);
 let m;while(m=nextFixture(c)){
  assert(!recordResult(c,m.id,[2,2]));assert(recordResult(c,m.id,[3,1]));
  assert(!recordResult(c,m.id,[3,1]));
 }
 assert.equal(c.podium.length,3);assert.equal(new Set(c.podium).size,3);
 assert.equal(c.matches.length,format==='campeonato'?count*(count-1)/2:format==='torneio'?count:count*2);
 if(format==='campeonato')assert(standings(c).every(r=>r.played===count-1));
 const p=prizes(10,count);assert.equal(p.places.reduce((s,v)=>s+v,0)+p.fee,p.gross);
}
console.log('PASS all league / knockout / cup sizes, rounds, podium, duplicate result and prize sums');
