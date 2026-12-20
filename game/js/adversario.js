import { MAX_CUE_ELEVATION } from './limites.js';
// Prévias de movimento online. Não disparam a física nem alteram a vez.
import { jogo as $jogo } from './estado.js';
import { cueById, cueProfile, setCueForPlayer } from './tacos.js';
import { placementEntitled, legalCuePosition, applyCuePosition } from './reposicao.js';

const SEND_INTERVAL=40; // até 25 atualizações por segundo, somente quando muda
let lastKey='', lastSent=-Infinity, sendContext='';
let remote=null;
const normalize=a=>Math.atan2(Math.sin(a),Math.cos(a));

function activeMatch(){
  return $jogo.matchType==='online' && $jogo.netActive && $jogo.netConn?.open &&
    !$jogo.netWaiting && !$jogo.netRematch && !$jogo.isMoving && !$jogo.gameOver &&
    !!$jogo.cueBall && !$jogo.cueBall.pocketed && $jogo.startScreen.classList.contains('hidden');
}
export function watchingOpponent(){
  return activeMatch() && $jogo.currentPlayer!==$jogo.netPlayer;
}
export function resetOpponentPreview(){
  remote=null;lastKey='';lastSent=-Infinity;sendContext='';
  $jogo.remotePreviewPlacing=false;$jogo.remotePreviewAiming=false;
}
export function sendAimPreview(now){
  if(!activeMatch() || $jogo.currentPlayer!==$jogo.netPlayer)return;
  const context=$jogo.netMatch+':'+$jogo.netSeq+':'+$jogo.currentPlayer;
  if(context!==sendContext){sendContext=context;lastKey='';lastSent=-Infinity;}
  if(now-lastSent<SEND_INTERVAL)return;
  // Não enfileira prévias quando o canal está congestionado.
  if(($jogo.netConn.dataChannel?.bufferedAmount||0)>32768)return;
  const p=$jogo.shotPacket();
  p.aimAngle=normalize(p.aimAngle);
  p.aiming=!!$jogo.isAimingHold;
  p.placing=!!$jogo.placementMode;
  const key=JSON.stringify(p);
  if(key===lastKey)return;
  if($jogo.netMatchSend('aim-preview',{seq:$jogo.netSeq,player:$jogo.currentPlayer,aim:p})){
    lastKey=key;lastSent=now;
  }
}
export function receiveAimPreview(d){
  if(!watchingOpponent() || d.seq!==$jogo.netSeq || d.player!==$jogo.currentPlayer)return false;
  const a=d.aim,profile=a&&cueById(a.cueId);
  if(!profile || !['aimAngle','spinX','spinY','cueElevation','shotPower','cueX','cueY'].every(k=>Number.isFinite(a[k])) ||
     Math.abs(a.aimAngle)>Math.PI+.001 || Math.hypot(a.spinX,a.spinY)>profile.spinLimit+.001 ||
     a.cueElevation<0||a.cueElevation>MAX_CUE_ELEVATION||a.shotPower<0||a.shotPower>1 ||
     typeof a.aiming!=='boolean'||typeof a.placing!=='boolean')return false;
  if(placementEntitled()){
    if(!legalCuePosition(a.cueX,a.cueY))return false;
    if(Math.hypot(a.cueX-$jogo.cueBall.x,a.cueY-$jogo.cueBall.y)>.0001)applyCuePosition(a.cueX,a.cueY);
  }else if(a.placing||Math.hypot(a.cueX-$jogo.cueBall.x,a.cueY-$jogo.cueBall.y)>.001)return false;

  const first=!remote||remote.seq!==d.seq||remote.player!==d.player;
  const previousPower=first?$jogo.shotPower:remote.displayPower;
  if(cueProfile().id!==profile.id){
    setCueForPlayer(d.player,profile.id);
    $jogo.syncCueSelector();
  }
  $jogo.applySpinPosition(a.spinX,a.spinY);
  $jogo.cueElevation=a.cueElevation;
  $jogo.syncElevationUI();
  remote={seq:d.seq,player:d.player,targetAngle:a.aimAngle,targetPower:a.shotPower,
    displayPower:first?a.shotPower:previousPower};
  if(first)$jogo.aimAngle=a.aimAngle;
  $jogo.remotePreviewAiming=a.aiming;
  $jogo.remotePreviewPlacing=a.placing&&placementEntitled();
  return true;
}
export function advanceOpponentPreview(elapsedMs){
  if(!remote)return;
  if(!watchingOpponent()||remote.seq!==$jogo.netSeq||remote.player!==$jogo.currentPlayer){
    remote=null;$jogo.remotePreviewAiming=false;$jogo.remotePreviewPlacing=false;return;
  }
  const k=1-Math.exp(-Math.max(0,elapsedMs)/45);
  const delta=normalize(remote.targetAngle-$jogo.aimAngle);
  $jogo.aimAngle=Math.abs(delta)<.00002?remote.targetAngle:$jogo.aimAngle+delta*k;
  const diff=remote.targetPower-remote.displayPower;
  remote.displayPower=Math.abs(diff)<.0005?remote.targetPower:remote.displayPower+diff*k;
  const max=cueProfile().powerMax,rounded=Math.round(remote.displayPower*max)/max;
  if(rounded!==$jogo.shotPower){$jogo.shotPower=rounded;$jogo.syncPowerUI();}
  $jogo.cuePullback=remote.displayPower*$jogo.MAX_CUE_PULLBACK;
}
