// Nomes, níveis e decisões dos adversários automáticos.
// $jogo é o contexto compartilhado (não é uma variável global do navegador).
import { jogo as $jogo } from './estado.js';
import { railBounce } from './fisica.js';

// Traça a branca até o primeiro contato, incluindo as tabelas reais e
// a perda de velocidade. Não movimenta bolas nem altera regras ou placar.
export function traceBotShot(angle,power,maxRails=2) {
  const cue=$jogo.cueBall,r=cue.r;
  let x=cue.x,y=cue.y,dx=Math.cos(angle),dy=Math.sin(angle);
  let speed=$jogo.shotSpeed(power),distance=0,rails=0,jawHits=0;
  const obstacles=$jogo.balls.filter(b=>!b.isCue&&!b.pocketed);
  for(let leg=0;leg<=maxRails;leg++){
    if(speed<$jogo.STOP_SPEED)return {type:'stop',rails,distance,jawHits};
    let table=$jogo.traceTable(x,y,dx,dy,r,speed);
    // A abertura efetiva de uma caçapa depende da velocidade de chegada.
    if(table.type==='pocket'){
      const arrival=$jogo.speedAfterDistance(speed,table.t);
      if(arrival>0)table=$jogo.traceTable(x,y,dx,dy,r,arrival);
    }
    let t=table.t,ball=null;
    for(const b of obstacles){
      const root=$jogo.rayCircle(x,y,dx,dy,b.x,b.y,r+b.r);
      if(root<t){t=root;ball=b;}
    }
    const arrival=$jogo.speedAfterDistance(speed,t);
    if(arrival<$jogo.STOP_SPEED)return {type:'stop',rails,distance,jawHits};
    x+=dx*t;y+=dy*t;distance+=t;
    if(ball){
      const len=Math.hypot(ball.x-x,ball.y-y)||1;
      const nx=(ball.x-x)/len,ny=(ball.y-y)/len;
      const cut=Math.max(0,dx*nx+dy*ny);
      return {type:'ball',ball,rails,distance,arrival,cut,nx,ny,jawHits};
    }
    if(table.type==='pocket')return {type:'pocket',rails,distance,jawHits};
    if(!table.normal||rails>=maxRails)return {type:'rail',rails,distance,jawHits};
    const n=table.normal;
    const bounce=railBounce(dx*arrival,dy*arrival,n.nx,n.ny,n.jaw,0);
    if(bounce.impact<=0)return {type:'stop',rails,distance,jawHits};
    speed=Math.hypot(bounce.vx,bounce.vy);
    if(speed<$jogo.STOP_SPEED)return {type:'stop',rails,distance,jawHits};
    dx=bounce.vx/speed;dy=bounce.vy/speed;
    // Afasta do contorno o mínimo necessário para não detectar a mesma
    // tabela novamente no ponto de saída.
    x+=n.nx*.04;y+=n.ny*.04;
    rails++;if(n.jaw)jawHits++;
  }
  return {type:'stop',rails,distance,jawHits};
}

function pathClear(x,y,tx,ty,ignoreA,ignoreB){
  const dx=tx-x,dy=ty-y,len=Math.hypot(dx,dy);
  if(len<.01)return true;
  return !$jogo.balls.some(b=>{
    if(b.pocketed||b===ignoreA||b===ignoreB)return false;
    const t=((b.x-x)*dx+(b.y-y)*dy)/(len*len);
    return t>0&&t<1&&Math.hypot(b.x-x-t*dx,b.y-y-t*dy)<$jogo.BALL_R+b.r+.5;
  });
}
function predictsPocket(hit){
  if(hit.type!=='ball'||hit.cut<.20)return false;
  const b=hit.ball,speed=hit.arrival*hit.cut*.97;
  const gate=$jogo.traceTable(b.x,b.y,hit.nx,hit.ny,b.r,speed);
  if(gate.type!=='pocket'||$jogo.speedAfterDistance(speed,gate.t)<.08)return false;
  return pathClear(b.x,b.y,b.x+hit.nx*gate.t,b.y+hit.ny*gate.t,b,$jogo.cueBall);
}
function legalScore(hit,power){
  // Contato firme, sem bicos e com energia suficiente; encaçapes têm
  // prioridade, mas um toque de defesa é melhor que cometer falta.
  return (predictsPocket(hit)?-850:0)+hit.rails*105+hit.jawHits*180+
    hit.distance*.12+(1-hit.cut)*180+Math.max(0,1-hit.arrival)*180+power*34;
}
function chooseRanked(plans,skill){
  plans.sort((a,b)=>a.score-b.score);
  return plans[Math.floor(Math.random()*Math.min(plans.length,1+Math.floor((1-skill)*3)))];
}

// Planejador: encaçape direto, contato direto seguro, uma/duas tabelas,
// e só então uma defesa que evite primeira colisão ilegal direta.
export function chooseBotShot() {
  const cue=$jogo.cueBall,parity=$jogo.playerParity[2];
  const skill=$jogo.clamp(($jogo.botLevel-1)/9,0,1);
  const targets=$jogo.balls.filter(b=>!b.isCue&&!b.pocketed&&!b.isPenalty);
  let candidates=parity&&$jogo.gameMode==='par_impar'?targets.filter(b=>$jogo.matchesParity(b,parity)):targets;
  if(parity&&!candidates.length)candidates=$jogo.balls.filter(b=>b.isPenalty&&!b.pocketed);
  const allowed=new Set(candidates);
  const acceptable=h=>h.type==='ball'&&allowed.has(h.ball)&&h.cut>.045&&h.arrival>.12;
  const pots=[];
  for(const b of candidates)for(const p of $jogo.POCKETS){
    const dx=p.centerX-b.x,dy=p.centerY-b.y,d=Math.hypot(dx,dy);if(d<1)continue;
    const ux=dx/d,uy=dy/d,gx=b.x-ux*(b.r+cue.r),gy=b.y-uy*(b.r+cue.r);
    const ax=gx-cue.x,ay=gy-cue.y,l=Math.hypot(ax,ay);if(l<1)continue;
    const cut=(ax*ux+ay*uy)/l;if(cut<.25)continue;
    if(gx<$jogo.PLAY_X+cue.r||gx>$jogo.PLAY_X+$jogo.PLAY_W-cue.r||
       gy<$jogo.PLAY_Y+cue.r||gy>$jogo.PLAY_Y+$jogo.PLAY_H-cue.r)continue;
    if(!pathClear(cue.x,cue.y,gx,gy,cue,b)||!pathClear(b.x,b.y,p.centerX,p.centerY,b,cue))continue;
    const angle=Math.atan2(ay,ax),power=$jogo.clamp(.32+(l+d/cut)/$jogo.PLAY_W*.52,.22,.95);
    const h=traceBotShot(angle,power,0);
    if(acceptable(h)&&h.ball===b)pots.push({angle,power,score:l+d+(1-cut)*500,hit:h,kind:'pot'});
  }
  if(pots.length&&(skill>=.67||Math.random()<.35+.65*skill))return chooseRanked(pots,skill);

  const direct=[];
  // Procura também os dois lados da bola: o centro pode estar tapado,
  // mas uma raspada legal pode evitar a falta.
  for(const b of candidates){
    const dx=b.x-cue.x,dy=b.y-cue.y,d=Math.hypot(dx,dy);if(d<1)continue;
    const center=Math.atan2(dy,dx),span=Math.asin(Math.min(.999,(b.r+cue.r)/d));
    const power=$jogo.clamp(.30+d/$jogo.PLAY_W*.48,.23,.82);
    const cuts=skill>=.55?[0,-.35,.35,-.65,.65,-.84,.84]:[0,-.55,.55];
    for(const offset of cuts){
      const angle=center+span*offset,h=traceBotShot(angle,power,0);
      if(acceptable(h))direct.push({angle,power,score:legalScore(h,power),hit:h,kind:'direct'});
    }
  }
  if(direct.length)return chooseRanked(direct,skill);

  const maxRails=skill>=.66?2:1;
  const powers=skill>=.66?[.55,.75,.95]:[.68,.9];
  const angleStep=(skill>=.88?.75:skill>=.55?1.35:2.5)*Math.PI/180;
  const banks=[],fallback=[];
  for(const power of powers)for(let angle=-Math.PI;angle<Math.PI;angle+=angleStep){
    const h=traceBotShot(angle,power,maxRails);
    if(h.rails>0&&acceptable(h)){
      banks.push({angle,power,score:legalScore(h,power),hit:h,kind:'bank'});
    }else if(h.rails>0&&h.type==='ball'&&!allowed.has(h.ball)&&h.cut>.08){
      // Só se não existe contato legal: tabela antes do adversário custa
      // um castigo em vez dos dois de um contato direto, no Par ou Ímpar.
      fallback.push({angle,power,score:h.distance*.12+h.rails*60+h.jawHits*150+(1-h.cut)*80,hit:h,kind:'fallback'});
    }
  }
  if(banks.length){
    // Refina os melhores rebotes para centralizar o contato e reduzir
    // a chance de a simulação real perder uma raspada muito apertada.
    banks.sort((a,b)=>a.score-b.score);
    if(skill>=.66)for(const best of banks.slice(0,8))for(const k of [-.6,-.3,.3,.6]){
      const angle=best.angle+angleStep*k,h=traceBotShot(angle,best.power,maxRails);
      if(acceptable(h)&&h.rails>0)banks.push({angle,power:best.power,score:legalScore(h,best.power),hit:h,kind:'bank'});
    }
    return chooseRanked(banks,skill);
  }
  if(fallback.length&&$jogo.gameMode==='par_impar')return chooseRanked(fallback,skill);
  // Sem rota encontrada, evite a caçapa e o contato direto com o rival.
  // Uma defesa curta evita conceder dois castigos desnecessariamente.
  for(let i=0;i<24;i++){
    const angle=i*Math.PI/12;
    const h=traceBotShot(angle,.12,1);
    if(h.type==='stop'||(h.type==='ball'&&allowed.has(h.ball)))return {angle,power:.12,kind:'defense',hit:h};
  }
  return {angle:0,power:.12,kind:'defense'};
}

export function scheduleBotMoveIfNeeded() {
        clearTimeout($jogo.botThinkTimer);
        $jogo.botAimPlan=null;
        if ($jogo.matchType !== 'bot' || $jogo.currentPlayer !== 2 || $jogo.gameOver || $jogo.isMoving || !$jogo.startScreen.classList.contains('hidden')) return;
        $jogo.botThinkTimer = setTimeout(() => {
          if ($jogo.matchType !== 'bot' || $jogo.currentPlayer !== 2 || $jogo.gameOver || $jogo.isMoving || $jogo.cueBall.pocketed) return;
          const fromAngle=$jogo.aimAngle;
          const skill=($jogo.botLevel-1)/9;
          $jogo.resetShotModifiersAfterShot();
          const choice=chooseBotShot();
          let angle=choice.angle+(Math.random()-.5)*(.16*(1-skill)+.004);
          let power=$jogo.clamp(choice.power+(Math.random()-.5)*.25*(1-skill),.12,1);
          // Nos níveis avançados, não estrague uma rota legal com o
          // ruído aleatório de execução dos níveis iniciantes.
          if(skill>=.66 && choice.hit){
            const predicted=traceBotShot(angle,power,2);
            if(predicted.type!==choice.hit.type||
               (choice.hit.type==='ball'&&(predicted.ball!==choice.hit.ball||
               predicted.rails!==choice.hit.rails||predicted.cut<.10))){
              angle=choice.angle;power=choice.power;
            }
          }
          $jogo.aimAngle=angle;$jogo.shotPower=power;
          const targetAngle=$jogo.aimAngle,targetPower=$jogo.shotPower;
          $jogo.aimAngle=fromAngle;$jogo.shotPower=0;
          $jogo.syncPowerUI();
          $jogo.botAimPlan={fromAngle,targetAngle,targetPower,elapsed:0,aimDuration:520+(1-skill)*180,pullDuration:430};
        }, 350);
      }

// Animação da preparação; usa a decisão original do bot sem mudar sua
// precisão ou força. O cronômetro é limitado pelo loop do jogo.
export function advanceBotAim(elapsedMs){
  const plan=$jogo.botAimPlan;
  if(!plan)return;
  if($jogo.matchType!=='bot'||$jogo.currentPlayer!==2||$jogo.isMoving||$jogo.gameOver||
      $jogo.cueBall.pocketed||!$jogo.startScreen.classList.contains('hidden')){
    $jogo.botAimPlan=null;return;
  }
  plan.elapsed+=Math.max(0,elapsedMs);
  const smooth=t=>t*t*(3-2*t);
  const t=$jogo.clamp(plan.elapsed/plan.aimDuration,0,1);
  const delta=Math.atan2(Math.sin(plan.targetAngle-plan.fromAngle),Math.cos(plan.targetAngle-plan.fromAngle));
  $jogo.aimAngle=plan.fromAngle+delta*smooth(t);
  const pull=$jogo.clamp((plan.elapsed-plan.aimDuration)/plan.pullDuration,0,1);
  const power=plan.targetPower*smooth(pull);
  const rounded=Math.round(power*100)/100;
  if($jogo.shotPower!==rounded){$jogo.shotPower=rounded;$jogo.syncPowerUI();}
  $jogo.cuePullback=power*$jogo.MAX_CUE_PULLBACK;
  if(pull>=1){
    $jogo.aimAngle=plan.targetAngle;$jogo.shotPower=plan.targetPower;
    $jogo.syncPowerUI();$jogo.botAimPlan=null;$jogo.shoot(true);
  }
}

Object.assign($jogo, { scheduleBotMoveIfNeeded });

export function iniciarNiveisBot() {
      $jogo.botNames = ['Katrina','Lobisomem','Nego Wallyson','Pernambuquinho','Brinquinho','Moranguinho','Noel','Maycon','Felipinho','Baianinho de Mauá'];
      $jogo.botLevel = 1;
}

export function iniciarTemporizadorBot() {
      $jogo.botThinkTimer = null;
      $jogo.botAimPlan = null;
}
