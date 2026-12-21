import {jogo} from './estado.js';
const MS=30000;
let key='',deadline=0,remaining=MS,wasMoving=true,lastTurn=0,lastShown=-1;
const clocks=()=>[document.getElementById('compShotClock'),document.getElementById('compShotClock2')];
function hideClocks(){for(const el of clocks())el?.classList.add('hidden');}
export function resetCompetitionClock(){hideClocks();key='';deadline=0;remaining=MS;wasMoving=true;lastTurn=0;lastShown=-1;jogo.competitionClockLeft=null;}
export function clockSnapshot(){return Number.isFinite(jogo.competitionClockLeft)?jogo.competitionClockLeft:null;}
export function restoreClock(ms){remaining=Number.isFinite(ms)?Math.max(0,Math.min(MS,ms)):MS;deadline=Date.now()+remaining;lastTurn=jogo.currentPlayer;wasMoving=!!jogo.isMoving;key=jogo.competitionMatch?.id||'';jogo.competitionClockLeft=remaining;}
export function setCompetitionPaused(paused){
  if(paused===!!jogo.competitionPaused)return;
  if(paused){if(deadline)remaining=Math.max(0,deadline-Date.now());jogo.cancelStickDrag?.();jogo.resetPowerControl?.();clearTimeout(jogo.netTimeout);clearTimeout(jogo.botThinkTimer);jogo.botAimPlan=null;}
  else{deadline=Date.now()+remaining;if(!jogo.isMoving&&!jogo.gameOver)jogo.scheduleBotMoveIfNeeded?.();}
  jogo.competitionPaused=paused;jogo.updateHUD?.();
}
export function competitionClockTick(){
  const m=jogo.competitionMatch;
  const online=!!m?.timed;
  if(!online){hideClocks();return;}
  if(key!==m.id){resetCompetitionClock();key=m.id;}
  const now=Date.now(),authority=!m.remote&&(m.bot||m.worker||m.side===1);
  if(authority){
    if(jogo.isMoving||jogo.gameOver||jogo.confrontoActive||(!m.bot&&!m.worker&&!jogo.netActive)){wasMoving=true;deadline=0;jogo.competitionClockLeft=null;}
    else if(!jogo.competitionPaused){
      if(wasMoving||lastTurn!==jogo.currentPlayer||!deadline){deadline=now+MS;wasMoving=false;lastTurn=jogo.currentPlayer;lastShown=-1;}
      remaining=Math.max(0,deadline-now);jogo.competitionClockLeft=remaining;
      if(!remaining){
        // Tempo esgotado equivale a uma tacada sem contato, pela regra vigente.
        wasMoving=true;deadline=0;clearTimeout(jogo.botThinkTimer);jogo.botAimPlan=null;
        jogo.cancelStickDrag?.();jogo.resetPowerControl?.();jogo.firstHitBall=null;jogo.pocketedThisTurn=[];jogo.scratchThisTurn=false;jogo.hitRailBeforeFirstBall=false;jogo.openingShot=false;
        jogo.noneShotClockFoul=true;jogo.evaluateTurn();jogo.noneShotClockFoul=false;
        if(jogo.matchType==='online'&&jogo.netRole==='host')jogo.netMatchSend('state',{seq:jogo.netSeq,state:jogo.onlineSnapshot()});
        jogo.showToast?.('Tempo esgotado · falta',2500);
      }
    }
  }
  const left=jogo.competitionClockLeft,sec=Number.isFinite(left)?Math.ceil(left/1000):null;
  // Reserva o mesmo espaço dos dois lados, sem deslocar nomes ou avatares
  // quando muda a vez. Só o relógio do jogador atual fica visível.
  const turn=jogo.currentPlayer===2?2:1;
  for(const [i,el] of clocks().entries()){
    if(!el)continue;
    const active=i+1===turn&&!jogo.gameOver;
    el.classList.remove('hidden');el.classList.toggle('clock-idle',!active);
    el.setAttribute('aria-hidden',String(!active));
    if(!active)continue;
    const reconnect=!!jogo.competitionPaused;
    const text=reconnect?'↻ '+Math.max(0,Math.ceil(((jogo.competitionPauseUntil||now+60000)-now)/1000))+'s':sec===null?'—':String(sec).padStart(2,'0')+'s';
    if(el.textContent!==text)el.textContent=text;
    el.title=reconnect?'Reconectando à partida':'Tempo para tacar';
    el.classList.toggle('clock-reconnecting',reconnect);
    el.classList.toggle('clock-warning',!reconnect&&sec!==null&&sec<=15);
    el.classList.toggle('clock-danger',!reconnect&&sec!==null&&sec<=10);
  }
  if(sec!==null&&sec<=5&&sec>0&&lastShown!==sec&&!jogo.competitionPaused&&!m.remote){jogo.playSound?.('clock',0.25);}
  lastShown=sec;
}
