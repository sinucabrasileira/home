// Somente leitura: transmite posições reais e mira, nunca entradas do espectador.
import {jogo} from './estado.js';
import {clockSnapshot,restoreClock} from './competition-clock.js';
import {cueProfile,setCueForPlayer} from './tacos.js';
export function captureFrame(){
  return {...jogo.onlineSnapshot(),clockLeft:clockSnapshot(),netSeq:jogo.netSeq||0,curveRate:jogo.curveRate||0,firstHit:jogo.firstHitBall?.id??null,pocketedIds:jogo.pocketedThisTurn.map(b=>b.id),scratchThisTurn:!!jogo.scratchThisTurn,hitRailBeforeFirstBall:!!jogo.hitRailBeforeFirstBall,moving:!!jogo.isMoving,spinX:jogo.spinX,spinY:jogo.spinY,
    cueElevation:jogo.cueElevation,shotPower:jogo.shotPower,cuePullback:jogo.cuePullback,
    aiming:!!(jogo.botAimPlan||jogo.isAimingHold||jogo.remotePreviewAiming),cueId:cueProfile().id};
}
function renderViewFrame(s){
  if(!s||!Array.isArray(s.balls)||s.balls.length!==(jogo.gameMode==='bolinho'?4:16)||![1,2].includes(s.currentPlayer)||!s.balls.some(b=>b.isCue))return;
  const prev=jogo.viewHUDKey;
  jogo.balls=s.balls.map(b=>({...b}));jogo.cueBall=jogo.balls.find(b=>b.isCue);jogo.penaltyBall=jogo.balls.find(b=>b.isPenalty)||null;
  jogo.currentPlayer=s.currentPlayer;jogo.playerParity=s.playerParity||{1:null,2:null};jogo.openingShot=!!s.openingShot;
  jogo.isMoving=!!s.moving;jogo.gameOver=!!s.gameOver;jogo.seriesFinished=!!s.seriesFinished;jogo.seriesWins={...s.seriesWins};
  jogo.aimAngle=Number(s.aimAngle)||0;jogo.spinX=Number(s.spinX)||0;jogo.spinY=Number(s.spinY)||0;
  jogo.cueElevation=Number(s.cueElevation)||0;jogo.shotPower=Number(s.shotPower)||0;jogo.cuePullback=Number(s.cuePullback)||0;
  jogo.competitionClockLeft=s.clockLeft??null;jogo.remotePreviewAiming=!!s.aiming;if(cueProfile().id!==s.cueId)setCueForPlayer(jogo.currentPlayer,s.cueId);
  // getAimGuide já compõe sua chave com posição, ângulo, força e efeito.
  jogo.viewHUDKey=JSON.stringify([s.currentPlayer,s.playerParity,s.seriesWins,s.gameOver,s.balls.map(b=>b.pocketed)]);
  if(prev!==jogo.viewHUDKey)jogo.updateHUD();
  jogo.gameOverModal.classList.add('hidden');
}


// Buffer de apresentação: o estado recebido é imutável e não roda a física local.
const DELAY=120,MAX_GAP=400;
let queue=[],viewFixture='',lastRendered=-1;
const finite=(a,b,t)=>Number.isFinite(a)&&Number.isFinite(b)?a+(b-a)*t:a;
const angle=(a,b,t)=>Number.isFinite(a)&&Number.isFinite(b)?a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t:a;
function quaternion(a,b,t){
  if(!Array.isArray(a)||!Array.isArray(b)||a.length!==4||b.length!==4||!a.every(Number.isFinite)||!b.every(Number.isFinite))return a;
  const sign=a.reduce((sum,v,i)=>sum+v*b[i],0)<0?-1:1;
  const q=a.map((v,i)=>v+(sign*b[i]-v)*t),n=Math.hypot(...q);return n>1e-8?q.map(v=>v/n):a;
}
export function resetViewFrames(){queue=[];viewFixture='';lastRendered=-1;}
export function interpolateFrame(a,b,t){
  if(t>=1)return b;if(t<=0)return a;
  if(a.currentPlayer!==b.currentPlayer||a.gameOver!==b.gameOver||a.openingShot!==b.openingShot||a.seriesWins?.[1]!==b.seriesWins?.[1]||a.seriesWins?.[2]!==b.seriesWins?.[2])return a;
  const byId=new Map(b.balls.map(ball=>[ball.id,ball]));
  const balls=a.balls.map(x=>{
    const y=byId.get(x.id);
    if(!y||x.pocketed!==y.pocketed||(!a.moving&&!b.moving&&Math.hypot(y.x-x.x,y.y-x.y)>10))return x;
    return {...x,x:finite(x.x,y.x,t),y:finite(x.y,y.y,t),rollX:finite(x.rollX,y.rollX,t),rollY:finite(x.rollY,y.rollY,t),visualRoll:quaternion(x.visualRoll,y.visualRoll,t),
      fall:x.fall&&y.fall?{...x.fall,age:finite(x.fall.age,y.fall.age,t)}:x.fall};
  });
  return {...a,balls,aimAngle:angle(a.aimAngle,b.aimAngle,t),cuePullback:finite(a.cuePullback,b.cuePullback,t),shotPower:finite(a.shotPower,b.shotPower,t),
    cueElevation:finite(a.cueElevation,b.cueElevation,t),spinX:finite(a.spinX,b.spinX,t),spinY:finite(a.spinY,b.spinY,t),clockLeft:Number.isFinite(a.clockLeft)&&Number.isFinite(b.clockLeft)?finite(a.clockLeft,b.clockLeft,t):a.clockLeft};
}
export function applyViewFrame(s,now=Date.now()){
  if(!s||!Array.isArray(s.balls)||s.balls.length!==(jogo.gameMode==='bolinho'?4:16)||![1,2].includes(s.currentPlayer)||!s.balls.some(b=>b?.isCue)||!s.balls.every(b=>b&&Number.isFinite(b.x)&&Number.isFinite(b.y)))return false;
  const fixture=jogo.competitionMatch?.id;
  if(viewFixture!==fixture){resetViewFrames();viewFixture=fixture;}
  const last=queue.at(-1);
  if(last&&now-last.at>MAX_GAP){queue=[];}
  const at=Math.max(now,(queue.at(-1)?.at??-Infinity)+1);
  queue.push({at,s});if(queue.length>32)queue.shift();
  if(queue.length===1){renderViewFrame(s);lastRendered=at;}
  return true;
}
export function viewFrameTick(now=Date.now()){
  if(!jogo.competitionMatch?.remote||!queue.length)return;
  const time=now-DELAY;
  while(queue.length>2&&queue[1].at<=time)queue.shift();
  const a=queue[0],b=queue[1];
  if(!b||time<=a.at){if(lastRendered<a.at){renderViewFrame(a.s);lastRendered=a.at;}return;}
  if(time>=b.at){if(lastRendered<b.at){renderViewFrame(b.s);lastRendered=b.at;}return;}
  if(time<=lastRendered)return;
  renderViewFrame(interpolateFrame(a.s,b.s,(time-a.at)/(b.at-a.at)));lastRendered=time;
}

// Reposição autoritativa, inclusive durante a trajetória de uma tacada.
export function restoreMatchFrame(s){
  jogo.applyOnlineSnapshot(s);jogo.isMoving=!!s.moving;jogo.curveRate=Number(s.curveRate)||0;jogo.netSeq=s.netSeq||0;
  jogo.firstHitBall=jogo.balls.find(b=>b.id===s.firstHit)||null;jogo.pocketedThisTurn=(s.pocketedIds||[]).map(id=>jogo.balls.find(b=>b.id===id)).filter(Boolean);jogo.scratchThisTurn=!!s.scratchThisTurn;jogo.hitRailBeforeFirstBall=!!s.hitRailBeforeFirstBall;
  restoreClock(s.clockLeft);jogo.updateHUD();
}
