import { account,changeAccount,record } from './contas.js';
import { syncCreditUI } from './creditos.js';
let reservation=null;
export function reserveCompetition(id,stake,online=false){
  if(reservation||!account()||!Number.isSafeInteger(stake)||stake<0)return false;
  const a=account();
  try{
    if(!changeAccount(x=>{if(x.pending||x.balance<stake)return false;x.balance-=stake;x.pending={kind:online?'competition-online':'competition',id,stake};record(x,'Inscrição · competição',-stake);},a.id))return false;
    reservation={id,stake,accountId:a.id};syncCreditUI();return true;
  }catch{return false;}
}
export function finishCompetitionEntry(prize=0,{refund=false}={}){
  if(!reservation)return false;
  const {id,stake,accountId}=reservation;
  try{
    const a=changeAccount(x=>{
      if(x.pending?.id!==id)return false;
      const value=refund?stake:prize;
      x.pending=null;x.balance+=Math.min(value,Number.MAX_SAFE_INTEGER-x.balance);
      if(!refund){if(prize>stake)x.won+=prize-stake;else x.lost+=Math.max(0,stake-prize);}
      record(x,refund?'Competição cancelada · estorno':prize?'Competição · premiação':'Competição encerrada',value);
    },accountId);
    reservation=null;syncCreditUI();return !!a;
  }catch{return false;}
}
export function restoreCompetitionEntry(id){
  const a=account();if(!a||a.pending?.kind!=='competition-online'||a.pending.id!==id)return false;
  reservation={id,stake:a.pending.stake,accountId:a.id};return true;
}
