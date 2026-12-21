import { jogo as $jogo } from './estado.js';
import { BOT_LEVELS } from './bot-perfis.js';
import { account, accountRequired, changeAccount, record, closePending, awardRP } from './contas.js';
import { safeRP, rankLevel, rankDelta, applyRankChange, newRP } from './ranking.js';
const KEY='sinucaCreditosFicticiosV1',INITIAL=500;
let memoryBalance=INITIAL,active=null,online=null,loaded=false;
export const ONLINE_MAX=Math.floor(Number.MAX_SAFE_INTEGER/2);
export function validOnlineStake(n){return Number.isSafeInteger(n)&&(n===0||n>=10&&n<=ONLINE_MAX);}
export function canAffordOnlineStake(n){return validOnlineStake(n)&&readBalance()>=n;}
const buttons=[], format=n=>n.toLocaleString('pt-BR');
function readBalance(){
  const a=account();if(a)return a.balance;if(accountRequired())return 0;
  try{ const raw=localStorage.getItem(KEY);if(raw!==null){const n=Number(raw);if(Number.isSafeInteger(n)&&n>=0){memoryBalance=n;loaded=true;return n;}}}catch(_){}
  if(!loaded){loaded=true;writeBalance(INITIAL);}return memoryBalance;
}
function writeBalance(n){memoryBalance=n;loaded=true;try{localStorage.setItem(KEY,String(n));}catch(_){}}
export function botEntry(level=$jogo.botLevel){return BOT_LEVELS[level-1]?.entrada||0;}
export function creditBalance(){return readBalance();}
export function registerBotEntryButton(button,level){buttons.push({button,level});}
export function clearBotEntryButtons(){buttons.length=0;}
export function syncCreditUI(){
  const saldo=readBalance(),home=document.getElementById('walletHome');
  if(home)home.textContent=account() ? format(saldo) : 'Saldo: '+format(saldo)+' créditos fictícios';
  const select=document.getElementById('walletBot');if(select)select.textContent='Saldo: '+format(saldo)+' créditos fictícios'+(saldo<10?' • Saldo insuficiente para uma partida.':'');
  const match=document.getElementById('walletMatch');if(match){const isOnline=$jogo.matchType==='online';
    match.classList.toggle('hidden',$jogo.matchType!=='bot'&&!isOnline);
    if($jogo.competitionMatch){match.classList.remove('hidden');match.textContent=$jogo.competitionMatch.spectator?'Assistindo':'Competição';match.title='Inscrição única na competição';}else{
    const n=isOnline?($jogo.onlineStake||0):(active?.stake||botEntry()),stake=format(n);
    match.textContent=n?'Valendo '+stake+' créditos':'Sem aposta';
    match.title=n?'Entrada da nega: '+stake+' créditos fictícios · Saldo: '+format(saldo):'Jogo recreativo sem fichas em disputa';}}
  for(const {button,level} of buttons){const stake=botEntry(level);button.disabled=saldo<stake;button.title=saldo<stake?'Saldo insuficiente':('Aposte '+stake+' fichas');}
  $jogo.syncAccountUI?.();
  $jogo.refreshOnlineStakeUI?.();
}
$jogo.syncCreditUI=syncCreditUI;
export function startBotEntry(level){
  const stake=botEntry(level),saldo=readBalance(),a=account();if(!stake||saldo<stake)return false;
  if(a){
    const id=Date.now()+'-'+Math.random().toString(36).slice(2);
    try{if(!changeAccount(a=>{if(a.balance<stake)return false;closePending(a);a.balance-=stake;a.pending={stake,id,kind:'bot',level};record(a,'Entrada · '+BOT_LEVELS[level-1].nome+' · Quem bate '+$jogo.seriesTarget,-stake);}))return false;}catch(_){return false;}
    active={stake,id,accountId:a.id,level};
  }else{if(accountRequired())return false;active={stake};writeBalance(saldo-stake);}
  syncCreditUI();return true;
}
export function abandonBotEntry(){
  if(active?.accountId){const {id,accountId}=active;try{changeAccount(a=>{if(a.pending?.id!==id)return false;closePending(a);},accountId);}catch(e){console.error(e);}}
  active=null;syncCreditUI();
}
export function settleBotEntry(winner){
  if(!active)return null;const {stake,id,accountId,level}=active,won=winner===1;active=null;
  if(accountId){
    try{const a=changeAccount(a=>{
      if(a.pending?.id!==id)return false;a.pending=null;
      applyRankChange(a,'bot:'+id,rankDelta(rankLevel(a.rp),level||$jogo.botLevel,won));
      if(won){a.wins++;a.won+=stake;const prize=Math.min(stake*2,Number.MAX_SAFE_INTEGER-a.balance);a.balance+=prize;record(a,'Vitória · prêmio',prize);}
      else{a.losses++;a.lost+=stake;record(a,'Derrota (entrada já debitada)',0);}
    },accountId);if(!a)return null;}catch(e){console.error(e);$jogo.showToast?.('Não foi possível salvar o resultado local.',3500);return null;}
  }else if(won)writeBalance(Math.min(Number.MAX_SAFE_INTEGER,readBalance()+stake*2));
  syncCreditUI();$jogo.applyMatchTypeLabels?.();return {stake,won,balance:readBalance(),delta:won?stake:-stake};
}
// Reserva e liquidação de fichas ONLINE, separadas das entradas contra bot.
export function reserveOnlineEntry(stake){
  if(!validOnlineStake(stake))return false;
  if(stake===0)return !online;
  if(online)return online.stake===stake&&online.phase==='reserved';
  const a=account();if(!a||a.balance<stake)return false;
  const id='online-'+Date.now()+'-'+Math.random().toString(36).slice(2);
  try{
    if(!changeAccount(a=>{
      if(a.balance<stake||a.pending)return false;
      a.balance-=stake;a.pending={stake,id,kind:'online'};
      record(a,'Entrada · Nega online',-stake);
    }))return false;
  }catch(e){console.error(e);return false;}
  online={id,stake,accountId:a.id,phase:'reserved'};syncCreditUI();return true;
}
export function commitOnlineEntry(stake){
  if(stake===0)return !online;
  if(!online||online.stake!==stake||online.phase!=='reserved')return false;
  online.phase='playing';return true;
}
export function isOnlineReserved(){return online?.phase==='reserved';}
export function refundOnlineEntry(){
  if(!online)return false;
  const entry=online;
  try{
    const changed=changeAccount(a=>{
      if(a.pending?.id!==entry.id)return false;
      const amount=Math.min(entry.stake,Number.MAX_SAFE_INTEGER-a.balance);
      a.pending=null;a.balance+=amount;record(a,'Nega online cancelada · estorno',amount);
    },entry.accountId);
    online=null;syncCreditUI();return !!changed;
  }catch(e){console.error(e);return false;}
}
export function settleOnlineEntry(won){
  if(online?.phase!=='playing')return null;
  const entry=online,stake=entry.stake;
  try{
    const changed=changeAccount(a=>{
      if(a.pending?.id!==entry.id)return false;
      a.pending=null;
      if(won){a.wins++;a.won+=stake;const prize=Math.min(stake*2,Number.MAX_SAFE_INTEGER-a.balance);a.balance+=prize;record(a,'Vitória online · prêmio',prize);}
      else{a.losses++;a.lost+=stake;record(a,'Derrota online (entrada já debitada)',0);}
    },entry.accountId);
    online=null;syncCreditUI();if(!changed)return null;
    return {stake,won,balance:changed.balance,delta:won?stake:-stake};
  }catch(e){console.error(e);$jogo.showToast?.('Não foi possível salvar o resultado online.',3500);return null;}
}
export function describeCreditResult(result){if(!result)return '';return (result.won?'Ganho líquido: +':'Perda: −')+format(result.stake)+' créditos. Saldo: '+format(result.balance)+'.';}

export function settleOnlineRank(won){
  if($jogo.competitionMatch||!$jogo.netActive||!$jogo.netMatch||![1,2].includes($jogo.netPlayer))return null;
  const own=$jogo.netPlayer,other=3-own,a=account();
  if(!a)return null;
  const ranks=$jogo.netRanks||{1:100,2:100};
  const ownLevel=rankLevel(a.rp),oppLevel=rankLevel(ranks[other]);
  const result=awardRP('online:'+$jogo.netMatch+':'+($jogo.rankSeriesSeq||0),rankDelta(ownLevel,oppLevel,won));
  if(result){
    $jogo.netRanks={...ranks,[own]:safeRP(result.rp),[other]:newRP(ranks[other],rankDelta(oppLevel,ownLevel,!won))};
    $jogo.applyMatchTypeLabels?.();
  }
  return result;
}
