// Motor de competição, independente de DOM, rede e física.
export const FORMATS={campeonato:'Campeonato',torneio:'Torneio',copa:'Copa'};
export const LIMIT=32;
export function sizes(format,max){
  return format==='campeonato'?[4,6,8,10,12,14,16].filter(n=>n<=max):
    [4,8,16,32].filter(n=>n<=max&&(format!=='copa'||n>=8));
}
export function validConfig(c,max=LIMIT){
  return !!c&&Object.hasOwn(FORMATS,c.format)&&sizes(c.format,max).includes(c.count)&&
    ['bolinho','par_impar'].includes(c.mode)&&['mole','media','dura'].includes(c.table)&&
    [1,3,5,7,15].includes(c.target)&&Number.isSafeInteger(c.entry)&&c.entry>=0&&c.entry<=1000000;
}
export function prizes(entry,count){
  const gross=entry*count,fee=Math.floor(gross*5/100),net=gross-fee;
  if(count===4){const first=Math.floor(net*6/10);return {gross,fee,net,places:[first,net-first,0]};}
  const first=Math.floor(net/2),second=Math.floor(net*3/10);
  return {gross,fee,net,places:[first,second,net-first-second]};
}
export function shuffle(items,rng=Math.random){
  const a=items.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;
}
function match(c,a,b,phase,group=null){return {id:'m'+(++c.serial),a,b,phase,group,score:null};}
function roundRobin(c,ids,phase,group){
  // Método do círculo: todos se enfrentam uma vez (folga se ímpar).
  const a=ids.slice();if(a.length%2)a.push(null);
  for(let r=0;r<a.length-1;r++){
    for(let i=0;i<a.length/2;i++)if(a[i]&&a[a.length-1-i])c.matches.push(match(c,a[i],a[a.length-1-i],phase,group));
    a.splice(1,0,a.pop());
  }
}
const roundName=n=>n===2?'Final':n===4?'Semifinal':n===8?'Quartas de final':n===16?'Oitavas de final':'16 avos de final';
function knockout(c,ids){c.stage=roundName(ids.length);for(let i=0;i<ids.length;i+=2)c.matches.push(match(c,ids[i],ids[i+1],c.stage));}
export function createCompetition(config,participants,rng=Math.random){
  if(!validConfig(config,participants.length)||participants.length!==config.count||new Set(participants.map(p=>p.id)).size!==participants.length)throw Error('Participantes ou condições inválidas.');
  const c={config:{...config},participants:shuffle(participants,rng),matches:[],groups:[],stage:'',serial:0,podium:null};
  const ids=c.participants.map(p=>p.id);
  if(config.format==='campeonato'){c.stage='Pontos corridos';roundRobin(c,ids,c.stage,null);}
  else if(config.format==='copa'){
    c.stage='Fase de grupos';
    for(let i=0;i<ids.length;i+=4){const group=String.fromCharCode(65+i/4),members=ids.slice(i,i+4);c.groups.push({name:group,ids:members});roundRobin(c,members,c.stage,group);}
  }else knockout(c,ids);
  return c;
}
export function standings(c,ids=c.participants.map(p=>p.id),group=null){
  const rows=ids.map((id,index)=>({id,index,played:0,wins:0,losses:0,points:0,pro:0,against:0}));
  const by=new Map(rows.map(r=>[r.id,r]));
  for(const m of c.matches){
    if(!m.score||group!==null&&m.group!==group||!by.has(m.a)||!by.has(m.b))continue;
    const a=by.get(m.a),b=by.get(m.b),[x,y]=m.score;
    for(const [r,p,q] of [[a,x,y],[b,y,x]]){r.played++;r.pro+=p;r.against+=q;if(p>q){r.wins++;r.points+=3;}else r.losses++;}
  }
  return rows.sort((a,b)=>b.points-a.points||(b.pro-b.against)-(a.pro-a.against)||b.pro-a.pro||
    // Confronto direto quando critérios anteriores empatam.
    head(c,a.id,b.id,group)||a.index-b.index);
}
function head(c,a,b,group){const m=c.matches.find(m=>m.score&&(group===null||m.group===group)&&((m.a===a&&m.b===b)||(m.a===b&&m.b===a)));return !m?0:(m.a===a?m.score[1]-m.score[0]:m.score[0]-m.score[1]);}
export const winner=m=>m.score[0]>m.score[1]?m.a:m.b;
export const loser=m=>m.score[0]>m.score[1]?m.b:m.a;
export const nextFixture=c=>c.matches.find(m=>!m.score)||null;
export function recordResult(c,id,score,{parallel=false}={}){
  const m=parallel?c.matches.find(f=>f.id===id&&!f.score):nextFixture(c),t=c.config.target;
  if(!m||m.id!==id||!Array.isArray(score)||score.length!==2||!score.every(n=>Number.isInteger(n)&&n>=0&&n<=t)||Math.max(...score)!==t||score[0]===score[1])return false;
  m.score=[...score];
  if(nextFixture(c))return true;
  if(c.config.format==='campeonato'){c.podium=standings(c).slice(0,3).map(r=>r.id);c.stage='Encerrado';return true;}
  if(c.stage==='Fase de grupos'){
    const winners=c.groups.map(g=>standings(c,g.ids,g.name).slice(0,2).map(r=>r.id));
    const ids=[];for(let i=0;i<winners.length;i+=2)ids.push(winners[i][0],winners[i+1][1],winners[i+1][0],winners[i][1]);
    knockout(c,ids);return true;
  }
  if(c.stage==='Final'){
    const final=c.matches.find(m=>m.phase==='Final'),third=c.matches.find(m=>m.phase==='Terceiro lugar');
    c.podium=[winner(final),loser(final),winner(third)];c.stage='Encerrado';return true;
  }
  const ms=c.matches.filter(m=>m.phase===c.stage);
  if(c.stage==='Semifinal'){
    c.matches.push(match(c,loser(ms[0]),loser(ms[1]),'Terceiro lugar'));
    c.matches.push(match(c,winner(ms[0]),winner(ms[1]),'Final'));
    c.stage='Final';
  }else knockout(c,ms.map(winner));
  return true;
}
export function simulateFixture(c,m,rng=Math.random,previous=[0,0]){
  const a=c.participants.find(p=>p.id===m.a),b=c.participants.find(p=>p.id===m.b);
  const p=1/(1+Math.exp(-.43*((a.level||3)-(b.level||3))));
  let [x,y]=previous;while(x<c.config.target&&y<c.config.target){if(rng()<p)x++;else y++;}
  return [x,y];
}
