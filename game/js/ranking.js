// Ranking local recreativo: pontos de habilidade separados das fichas.
export const INITIAL_RP=100;
export const RANKS=Object.freeze([
  {level:1,min:0,name:'Iniciante',color:'#39bf6b'},
  {level:2,min:300,name:'Amador',color:'#438ff5'},
  {level:3,min:600,name:'Intermediário',color:'#cd8b50'},
  {level:4,min:1000,name:'Profissional',color:'#bdc4cd'},
  {level:5,min:1500,name:'Mestre',color:'#f1bc36'},
  {level:6,min:2200,name:'Lendário',color:'#f04444'}
]);
export const PODIUM_RP=[100,60,30];
export function safeRP(value){
  return Number.isSafeInteger(value)&&value>=0?Math.min(value,1000000):INITIAL_RP;
}
export function rankLevel(rp){
  const points=safeRP(rp);
  for(let i=RANKS.length-1;i>=0;i--)if(points>=RANKS[i].min)return i+1;
  return 1;
}
export function rankFor(person){
  const level=Number.isInteger(person?.level)&&person.level>=1&&person.level<=6?person.level:rankLevel(person?.rp);
  return RANKS[level-1];
}
export function rankDelta(own,opponent,won){
  const d=Math.max(-2,Math.min(2,opponent-own));
  return (won?[5,10,20,30,40]:[-30,-20,-15,-10,-5])[d+2];
}
export function newRP(rp,delta){return Math.max(0,Math.min(1000000,safeRP(rp)+delta));}
// Idempotência: um resultado de nega nunca paga RP duas vezes.
export function applyRankChange(account,key,delta){
  if(typeof key!=='string'||!Number.isSafeInteger(delta))return false;
  const entries=Array.isArray(account.rankEvents)?account.rankEvents:[];
  if(entries.includes(key))return false;
  const before=safeRP(account.rp);
  account.rp=newRP(before,delta);
  account.rankEvents=[...entries.slice(-255),key];
  account.lastRankDelta=account.rp-before;
  return true;
}
// Não altera dimensões nem conteúdo da foto; as seis estrelas são CSS.
export function styleRankAvatar(el,person){
  if(!el||el.classList.contains('confronto-reel-cell'))return;
  for(const r of RANKS)el.classList.remove('rank-level-'+r.level);
  el.classList.toggle('rank-avatar',!!person);
  if(!person)return;
  const r=rankFor(person);
  el.classList.add('rank-level-'+r.level);
  el.title=r.name+' · '+r.level+' de 6 estrelas';
}
