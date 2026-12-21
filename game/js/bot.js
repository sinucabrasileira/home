// Nomes, níveis e decisões dos adversários automáticos.
// $jogo é o contexto compartilhado (não é uma variável global do navegador).
import { jogo as $jogo } from './estado.js';
import { railBounce, stepPhysics, cueLaunch } from './fisica.js';
import { cueProfile } from './tacos.js';
import { botProfile, iniciarCatalogoBots } from './bot-perfis.js';
import { legalCuePosition, applyCuePosition } from './reposicao.js';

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

function pathClear(x,y,tx,ty,ignoreA,ignoreB,balls=$jogo.balls){
  const dx=tx-x,dy=ty-y,len=Math.hypot(dx,dy);
  if(len<.01)return true;
  return !balls.some(b=>{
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
// Simula uma tacada em cópias, com a MESMA física e sem eventos, UI, sons,
// castigos, estatísticas ou mudança de turno. Estado restaurado mesmo em timeout.
export function simulateBotShot(plan,deadline=Infinity){
  const keys=['balls','cueBall','penaltyBall','firstHitBall','hitRailBeforeFirstBall','pocketedThisTurn','scratchThisTurn','curveRate','isMoving','physicsStepCounter','playSound','shotPower','spinX','spinY','cueElevation'];
  const saved=Object.fromEntries(keys.map(k=>[k,$jogo[k]]));
  try{
    $jogo.balls=saved.balls.map(b=>({...b,vx:0,vy:0,fall:null}));
    $jogo.cueBall=$jogo.balls.find(b=>b.isCue);
    if(plan.placement){$jogo.cueBall.x=plan.placement.x;$jogo.cueBall.y=plan.placement.y;}
    $jogo.penaltyBall=$jogo.balls.find(b=>b.isPenalty)||null;
    $jogo.firstHitBall=null;$jogo.hitRailBeforeFirstBall=false;$jogo.pocketedThisTurn=[];$jogo.scratchThisTurn=false;
    $jogo.playSound=()=>{};$jogo.shotPower=plan.power;$jogo.spinX=plan.spinX||0;$jogo.spinY=plan.spinY||0;$jogo.cueElevation=plan.elevation||0;
    const cue=$jogo.cueBall,{curveRate,...motion}=cueLaunch(plan.angle,plan.power);
    Object.assign(cue,motion);$jogo.curveRate=curveRate;$jogo.isMoving=true;
    for(let i=0;i<900&&$jogo.isMoving;i++){
      if((i%8===0)&&Date.now()>deadline)return null;
      stepPhysics(true);
    }
    if($jogo.isMoving)return null;
    return {balls:$jogo.balls,cue,first:$jogo.firstHitBall,rail:$jogo.hitRailBeforeFirstBall,pocketed:[...$jogo.pocketedThisTurn],scratch:$jogo.scratchThisTurn};
  }finally{for(const k of keys)$jogo[k]=saved[k];}
}
const botSide=()=> $jogo.competitionMatch?.spectator?$jogo.currentPlayer:2;
const botTurn=()=> $jogo.matchType==='bot'&&($jogo.competitionMatch?.spectator||$jogo.currentPlayer===2);
function groupBalls(balls,player){
  const parity=$jogo.playerParity[player];
  const normal=balls.filter(b=>!b.isCue&&!b.isPenalty&&!b.pocketed);
  if($jogo.gameMode==='bolinho'||!parity)return normal;
  const own=normal.filter(b=>$jogo.matchesParity(b,parity));
  return own.length?own:balls.filter(b=>b.isPenalty&&!b.pocketed);
}
function directOpportunity(cue,targets,balls){
  if(!cue||cue.pocketed)return 1;
  let best=0;
  for(const b of targets)for(const p of $jogo.POCKETS){
    const dx=p.centerX-b.x,dy=p.centerY-b.y,d=Math.hypot(dx,dy);if(d<1)continue;
    const ux=dx/d,uy=dy/d,gx=b.x-ux*(b.r+cue.r),gy=b.y-uy*(b.r+cue.r);
    const ax=gx-cue.x,ay=gy-cue.y,l=Math.hypot(ax,ay);if(l<1)continue;
    const cut=(ax*ux+ay*uy)/l;if(cut<.28)continue;
    if(gx<$jogo.PLAY_X+cue.r||gx>$jogo.PLAY_X+$jogo.PLAY_W-cue.r||gy<$jogo.PLAY_Y+cue.r||gy>$jogo.PLAY_Y+$jogo.PLAY_H-cue.r)continue;
    if(!pathClear(cue.x,cue.y,gx,gy,cue,b,balls)||!pathClear(b.x,b.y,p.centerX,p.centerY,b,cue,balls))continue;
    best=Math.max(best,cut*Math.max(.18,1-d/1050)*Math.max(.45,1-l/1600));
  }
  return best;
}
// Estratégia do Par ou Ímpar (mesa já definida). Trabalha com posições
// previstas: nunca move bolas reais, não altera o castigo nem o placar.
function mouthDistance(b){return Math.min(...$jogo.POCKETS.map(p=>Math.hypot(b.x-p.centerX,b.y-p.centerY)));}
function mouthThreat(b,balls){
  return !!b&&!b.isPenalty&&$jogo.POCKETS.some(p=>{
    const d=Math.hypot(b.x-p.centerX,b.y-p.centerY);
    return d<=80&&pathClear(b.x,b.y,p.centerX,p.centerY,b,balls.find(x=>x.isCue),balls);
  });
}
function inside(x,y,r=$jogo.BALL_R){
  return x>=$jogo.PLAY_X+r+.3&&x<=$jogo.PLAY_X+$jogo.PLAY_W-r-.3&&
    y>=$jogo.PLAY_Y+r+.3&&y<=$jogo.PLAY_Y+$jogo.PLAY_H-r-.3;
}
// Mede a possibilidade de acertar a bola (inclusive pelos finos), não
// apenas a possibilidade de encaçapá-la. Identifica quem faz a barreira.
function defenseView(cue,targets,balls,ownIds,samples=7){
  if(!targets.length)return {open:0,lanes:0,cover:0};
  const ids=new Set(targets.map(b=>b.id));let open=0,lanes=0,cover=0;
  for(const b of targets){
    const d=Math.hypot(b.x-cue.x,b.y-cue.y);
    if(d<cue.r+b.r-.1){open++;lanes+=1;continue;}
    const a=Math.atan2(b.y-cue.y,b.x-cue.x),span=Math.asin(Math.min(.999,(b.r+cue.r)/d));
    let visible=0,blocked=0;
    for(let i=0;i<samples;i++){
      const offset=.995*(2*i/(samples-1)-1);
      const angle=a+span*offset,dx=Math.cos(angle),dy=Math.sin(angle);
      const hit=$jogo.rayCircle(cue.x,cue.y,dx,dy,b.x,b.y,cue.r+b.r);
      let t=hit,first=b;
      for(const o of balls){
        if(o.isCue||o.pocketed||o.id===b.id)continue;
        const root=$jogo.rayCircle(cue.x,cue.y,dx,dy,o.x,o.y,cue.r+o.r);
        if(root<t){t=root;first=o;}
      }
      if(!Number.isFinite(t))continue;
      // Uma branca junto aos bicos pode não ter acesso nem à bola que
      // parece livre num teste puramente geométrico.
      const edge=Math.min(cue.x-$jogo.PLAY_X,$jogo.PLAY_X+$jogo.PLAY_W-cue.x,cue.y-$jogo.PLAY_Y,$jogo.PLAY_Y+$jogo.PLAY_H-cue.y);
      if(edge<85&&$jogo.traceTable(cue.x,cue.y,dx,dy,cue.r,10).t<t)continue;
      if(ids.has(first.id))visible++;else if(ownIds.has(first.id))blocked++;
    }
    if(visible)open++;
    lanes+=visible/samples;cover+=blocked/samples;
  }
  return {open:open/targets.length,lanes:lanes/targets.length,cover:cover/targets.length};
}
function powerForTravel(distance,flight=0,transfer=1){
  let lo=.015,hi=1;
  function reach(p){
    const speed=$jogo.speedAfterDistance($jogo.shotSpeed(p),flight);
    return $jogo.rollingDistance(speed*transfer);
  }
  if(reach(1)<distance)return null;
  for(let i=0;i<13;i++){const m=(lo+hi)/2;if(reach(m)<distance)lo=m;else hi=m;}
  return hi;
}
function prepareMouthPlans(own,profile){
  const cue=$jogo.cueBall,plans=[];
  for(const b of own){
    if(b.isPenalty)continue;
    for(const p of $jogo.POCKETS){
      const before=Math.hypot(b.x-p.centerX,b.y-p.centerY);
      if(before<48||before>(profile.rails?620:250))continue;
      // Três alvos perto da boca, sem obrigar a bola a atravessar o
      // bico. Os deslocamentos laterais ajudam em ângulos fechados.
      for(const shift of [0,-17,17]){
        const depth=p.central?49:61;
        const x=p.centerX+p.nx*depth+p.tx*shift,y=p.centerY+p.ny*depth+p.ty*shift;
        if(!inside(x,y,b.r))continue;
        const dx=x-b.x,dy=y-b.y,dist=Math.hypot(dx,dy);
        if(dist<12)continue;
        const nx=dx/dist,ny=dy/dist,gx=b.x-nx*(b.r+cue.r),gy=b.y-ny*(b.r+cue.r);
        const ax=gx-cue.x,ay=gy-cue.y,flight=Math.hypot(ax,ay);
        if(flight<1||!inside(gx,gy,cue.r)||!pathClear(cue.x,cue.y,gx,gy,cue,b)||!pathClear(b.x,b.y,x,y,b,cue))continue;
        const cut=(ax*nx+ay*ny)/flight;
        if(cut<(profile.rails?.23:.72))continue;
        const angle=Math.atan2(ay,ax);
        if($jogo.traceTable(b.x,b.y,nx,ny,b.r,5).t<dist-2)continue;
        for(const offset of [0,-10,10]){
          const power=powerForTravel(Math.max(8,dist+offset),flight,cut*.97);
          if(power===null)continue;
          const hit=traceBotShot(angle,power,0);
          if(hit.ball!==b||hit.cut<.15)continue;
          const score=flight*.15+dist*.14+(1-cut)*80+Math.abs(offset)*.55+Math.abs(shift)*.17;
          plans.push({kind:'prepare-mouth',angle,power,hit,score,precise:true,preparedId:b.id});
        }
      }
    }
  }
  plans.sort((a,b)=>a.score-b.score);
  const first=[],rest=[],seen=new Set();
  for(const p of plans){const k=p.angle.toFixed(3);if(seen.has(k))rest.push(p);else{seen.add(k);first.push(p);}}
  return first.concat(rest);
}
function foulPlans(own,remaining,strong){
  const cue=$jogo.cueBall,ownIds=new Set(own.map(b=>b.id)),plans=[],seen=new Set();
  const X=$jogo.PLAY_X,Y=$jogo.PLAY_Y,W=$jogo.PLAY_W,H=$jogo.PLAY_H,R=cue.r;
  const balls=$jogo.balls.filter(b=>!b.pocketed);
  const rivalIds=new Set(remaining.map(b=>b.id));
  const viewBalls=balls.filter(b=>b.isCue||b.isPenalty||ownIds.has(b.id)||rivalIds.has(b.id));
  function add(x,y,bank=false){
    if(!inside(x,y,R)||balls.some(b=>!b.isCue&&Math.hypot(b.x-x,b.y-y)<R+b.r+2))return;
    const dx=x-cue.x,dy=y-cue.y,d=Math.hypot(dx,dy);if(d<12)return;
    if(!bank&&!pathClear(cue.x,cue.y,x,y,cue,null))return;
    const angle=Math.atan2(dy,dx),power=powerForTravel(d);
    if(power===null)return;
    const hit=traceBotShot(angle,power,0);if(hit.type!=='stop')return;
    const key=[angle.toFixed(3),power.toFixed(3)].join('|');if(seen.has(key))return;seen.add(key);
    const v=defenseView({...cue,x,y},remaining,viewBalls,ownIds);
    const danger=directOpportunity({...cue,x,y},remaining,viewBalls.filter(b=>!b.isCue));
    const distance=Math.min(...remaining.map(b=>Math.hypot(b.x-x,b.y-y)));
    const edge=Math.min(x-X-R,X+W-R-x,y-Y-R,Y+H-R-y);
    const score=v.open*250+v.lanes*220+danger*260-distance*.12+(strong?-v.cover*180:edge*.09);
    plans.push({kind:'tactical-foul',angle,power,hit,score,precise:true,goal:{x,y}});
  }
  // Posicionamento direto em regiões seguras, sem acertar absolutamente
  // nenhuma bola. Os pontos atrás das próprias bolas são priorizados.
  for(const b of own.slice(0,5))for(const target of remaining.slice(0,5)){
    const a=Math.atan2(b.y-target.y,b.x-target.x);
    for(const da of [0,-.18,.18,-.4,.4])for(const distance of [R*2.2,R*3.4]){
      if(!strong&&(da!==0||distance!==R*2.2))continue;
      add(b.x+Math.cos(a+da)*distance,b.y+Math.sin(a+da)*distance);
    }
  }
  for(const fx of [.025,.25,.50,.75,.975])for(const fy of [.04,.5,.96])add(X+W*fx,Y+H*fy);
  for(let i=0;i<16;i++){
    const a=i*Math.PI/8;for(const d of [60,140,270])add(cue.x+Math.cos(a)*d,cue.y+Math.sin(a)*d);
  }
  plans.sort((a,b)=>a.score-b.score);
  return plans;
}
// Estimativa rápida do ponto de repouso após uma batida de tabela. É
// usada só para propor tacadas; a física completa valida o resultado.
function projectedRest(x,y,vx,vy,r,rails=1){
  for(let leg=0;leg<=rails;leg++){
    const speed=Math.hypot(vx,vy);if(speed<$jogo.STOP_SPEED)return {x,y};
    const dx=vx/speed,dy=vy/speed,dist=$jogo.rollingDistance(speed),hit=$jogo.traceTable(x,y,dx,dy,r,speed);
    if(dist<hit.t)return {x:x+dx*dist,y:y+dy*dist};
    x+=dx*hit.t;y+=dy*hit.t;
    if(hit.type!=='rail'||!hit.normal)return {x,y};
    const arrival=$jogo.speedAfterDistance(speed,hit.t);
    const n=hit.normal,bounce=railBounce(dx*arrival,dy*arrival,n.nx,n.ny,n.jaw,0);
    x+=n.nx*.04;y+=n.ny*.04;vx=bounce.vx;vy=bounce.vy;
  }
  return {x,y};
}
// Uma tabela sem contato também pode esconder a branca. Alvo espelhado
// nas tabelas retas, depois ajusta a força pela perda no rebote.
function bankFoulPlans(own,remaining){
  const cue=$jogo.cueBall,R=cue.r,X=$jogo.PLAY_X,Y=$jogo.PLAY_Y,W=$jogo.PLAY_W,H=$jogo.PLAY_H;
  const ownIds=new Set(own.map(b=>b.id)),balls=$jogo.balls.filter(b=>!b.pocketed),plans=[];
  const rivalIds=new Set(remaining.map(b=>b.id));
  const viewBalls=balls.filter(b=>b.isCue||b.isPenalty||ownIds.has(b.id)||rivalIds.has(b.id));
  const goals=[];
  for(const b of own.slice(0,5))for(const target of remaining.slice(0,5)){
    const a=Math.atan2(b.y-target.y,b.x-target.x);
    const x=b.x+Math.cos(a)*R*2.6,y=b.y+Math.sin(a)*R*2.6;
    if(inside(x,y)&&!balls.some(o=>!o.isCue&&Math.hypot(x-o.x,y-o.y)<R+o.r+2)){
      const v=defenseView({...cue,x,y},remaining,viewBalls,ownIds);
      goals.push({x,y,score:v.open*200+v.lanes*160-v.cover*180});
    }
  }
  goals.sort((a,b)=>a.score-b.score);
  for(const g of goals.slice(0,8))for(const [axis,border] of [['x',X+R],['x',X+W-R],['y',Y+R],['y',Y+H-R]]){
    const mx=axis==='x'?2*border-g.x:g.x,my=axis==='y'?2*border-g.y:g.y;
    const angle=Math.atan2(my-cue.y,mx-cue.x),dx=Math.cos(angle),dy=Math.sin(angle);
    const hit=$jogo.traceTable(cue.x,cue.y,dx,dy,R,15);
    if(hit.type!=='rail'||!hit.normal||hit.normal.jaw)continue;
    const hx=cue.x+dx*hit.t,hy=cue.y+dy*hit.t;
    if(!pathClear(cue.x,cue.y,hx,hy,cue,null)||!pathClear(hx,hy,g.x,g.y,cue,null))continue;
    const second=Math.hypot(g.x-hx,g.y-hy);
    const power=powerForTravel(second,hit.t,.80);
    if(power===null)continue;
    for(const p of [power,Math.min(1,power+.025)]){
      const check=traceBotShot(angle,p,2);
      if(check.type!=='stop'||check.rails!==1)continue;
      const rest=projectedRest(cue.x,cue.y,dx*$jogo.shotSpeed(p),dy*$jogo.shotSpeed(p),R,2);
      const v=defenseView({...cue,...rest},remaining,viewBalls,ownIds);
      plans.push({kind:'tactical-foul',angle,power:p,hit:check,score:v.open*250+v.lanes*220-v.cover*180+Math.hypot(rest.x-g.x,rest.y-g.y)*.3,precise:true});
    }
  }
  return plans.sort((a,b)=>a.score-b.score);
}
// Toques legais: afina ou empurra uma bola própria com força calibrada;
// a branca deve parar atrás de uma bola própria ou junto de uma tabela.
function legalSnookerPlans(own,opponent,profile){
  const cue=$jogo.cueBall,ownIds=new Set(own.map(b=>b.id)),plans=[];
  for(const b of own){
    if(b.isPenalty)continue;
    const d=Math.hypot(b.x-cue.x,b.y-cue.y),a=Math.atan2(b.y-cue.y,b.x-cue.x),span=Math.asin(Math.min(.999,(b.r+cue.r)/d));
    for(const cut of [-.96,-.78,-.48,0,.48,.78,.96]){
      const angle=a+span*cut,dx=Math.cos(angle),dy=Math.sin(angle);
      for(const travel of [38,120,250,420]){
        const p=powerForTravel(travel,Math.max(0,d-2*cue.r),Math.max(.40,Math.abs(cut)));
        if(p===null)continue;
        const hit=traceBotShot(angle,p,0);if(hit.type!=='ball'||hit.ball!==b||hit.cut<.08)continue;
        const v=hit.arrival,imp=v*hit.cut*.97;
        const cx=b.x-hit.nx*(b.r+cue.r),cy=b.y-hit.ny*(b.r+cue.r);
        const rest=projectedRest(cx,cy,v*dx-imp*hit.nx,v*dy-imp*hit.ny,cue.r,1);
        const obj=projectedRest(b.x,b.y,imp*hit.nx,imp*hit.ny,b.r,1);
        const balls=$jogo.balls.map(o=>o===b?{...o,...obj}:o);
        const v2=defenseView({...cue,...rest},opponent,balls,ownIds);
        const score=v2.open*230+v2.lanes*170-v2.cover*190+Math.min(1,p)*15;
        plans.push({kind:'legal-snooker',angle,power:p,hit,score,precise:true});
      }
    }
  }
  return plans.sort((a,b)=>a.score-b.score);
}

function evaluatePlan(result,plan,profile,allowed,canTactical){
  const own=new Set(allowed.map(b=>b.id)),first=result.first;
  const ownPots=result.pocketed.filter(b=>own.has(b.id)).length;
  const wrongPots=result.pocketed.filter(b=>!own.has(b.id)).length;
  const legal=first&&own.has(first.id);
  const par=$jogo.gameMode==='par_impar';
  if(!par){
    if(result.scratch||!first)return 10000;
    if(!groupBalls(result.balls,botSide()).length)return -10000;
  }else{
    if(result.pocketed.some(b=>b.isPenalty)&&!own.has(1))return 10000;
    if(result.pocketed.some(b=>b.isPenalty)&&legal&&!result.scratch)return -10000;
  }
  const opponent=groupBalls(result.balls,3-botSide());
  const deliberate=plan.kind==='tactical-foul';
  if(deliberate){
    if(!canTactical||result.scratch||first||result.pocketed.length)return 12000;
    const lowest=opponent.filter(b=>!b.isPenalty).sort((a,b)=>a.id-b.id)[0];
    if(!lowest||opponent.length<=1)return 12000;
    const remaining=opponent.filter(b=>b!==lowest),after=result.balls.filter(b=>b!==lowest);
    const view=defenseView(result.cue,remaining,after,own,21);
    const danger=directOpportunity(result.cue,remaining,after);
    const distance=Math.min(...remaining.map(b=>Math.hypot(b.x-result.cue.x,b.y-result.cue.y)));
    // Remove virtualmente a bola entregue pelo castigo ANTES de avaliar
    // a defesa. A menor já boa tem pouco valor a proteger.
    const strong=profile.id==='muito-dificil'||profile.id==='lendario';
    return -1770+danger*820+view.open*(strong?380:180)+view.lanes*260-view.cover*(strong?260:65)-Math.min(85,distance*.12);
  }
  if(result.scratch)return 7000;
  if(!legal)return first&&!result.rail?5500:4200;
  if(par&&$jogo.playerParity[botSide()]&&wrongPots)return 3400+wrongPots*200;
  const mixed=par&&!$jogo.playerParity[botSide()]&&result.pocketed.some(b=>!b.isPenalty&&b.id%2===0)&&result.pocketed.some(b=>!b.isPenalty&&b.id%2===1);
  if(mixed)return 250+directOpportunity(result.cue,opponent,result.balls)*600;
  if(ownPots){
    let next=0;
    if(profile.defense)next=directOpportunity(result.cue,groupBalls(result.balls,botSide()),result.balls);
    return -1000-ownPots*270-next*270+plan.power*22;
  }
  if(par&&$jogo.playerParity[botSide()]){
    const remainingOwn=groupBalls(result.balls,botSide());
    const view=defenseView(result.cue,opponent,result.balls,own,21);
    const danger=directOpportunity(result.cue,opponent,result.balls);
    let prepare=0;
    for(const b of remainingOwn){
      if(b.isPenalty)continue;
      const original=allowed.find(o=>o.id===b.id);if(!original)continue;
      const before=mouthDistance(original),after=mouthDistance(b);
      if(before-after>12&&after<100&&mouthThreat(b,result.balls))
        prepare=Math.max(prepare,Math.min(1,(before-after)/65)*Math.max(0,1-(after-30)/115));
    }
    const strong=profile.id==='muito-dificil'||profile.id==='lendario';
    // Preparar a boca vale mais que um toque sem finalidade. Uma sinuca
    // legal vale muito, especialmente quando nenhuma bola deve ser cedida.
    const snooker=view.open===0?260+view.cover*170:0;
    return 140+danger*680+view.open*160+view.lanes*140-view.cover*(strong?145:55)
      -prepare*520-snooker+plan.power*120+plan.power*plan.power*500+(plan.kind==='pot'?100:0)-(plan.kind==='prepare-mouth'?prepare*90:0);
  }
  if(!profile.defense)return 350+(plan.hit?.rails||0)*12+plan.power*24;
  const danger=directOpportunity(result.cue,opponent,result.balls);
  const distance=opponent.length?Math.min(...opponent.map(b=>Math.hypot(b.x-result.cue.x,b.y-result.cue.y))):0;
  // Evita deixar a adversária fácil e valoriza branca longe/obstruída.
  const preparation=par?directOpportunity(result.cue,groupBalls(result.balls,botSide()),result.balls):0;
  return 100+danger*900-Math.min(100,distance*.13)-preparation*45+plan.power*12;
}
function curveContact(angle,power,spin,elevation){
  const cue=$jogo.cueBall,balls=$jogo.balls.filter(b=>!b.isCue&&!b.pocketed);
  let x=cue.x,y=cue.y,a=angle,v=$jogo.shotSpeed(power)*(1-.28*Math.sin(elevation*Math.PI/180));
  let rate=spin*Math.sin(elevation*Math.PI/180)*(.024+.026*(1-power));
  for(let i=0;i<230&&v>$jogo.STOP_SPEED;i++){
    a+=rate;rate*=$jogo.CURVE_DECAY;
    const dx=Math.cos(a),dy=Math.sin(a);
    let first=null,t=v;
    for(const b of balls){const d=$jogo.rayCircle(x,y,dx,dy,b.x,b.y,b.r+cue.r);if(d<t){t=d;first=b;}}
    if(first){const hx=x+dx*t,hy=y+dy*t,nx=first.x-hx,ny=first.y-hy,l=Math.hypot(nx,ny)||1;
      return {type:'ball',ball:first,cut:(dx*nx+dy*ny)/l,arrival:v,rails:0,distance:Math.hypot(hx-cue.x,hy-cue.y),jawHits:0};}
    x+=dx*v;y+=dy*v;
    if(x<$jogo.PLAY_X+cue.r||x>$jogo.PLAY_X+$jogo.PLAY_W-cue.r||y<$jogo.PLAY_Y+cue.r||y>$jogo.PLAY_Y+$jogo.PLAY_H-cue.r)return null;
    v=$jogo.nextRollSpeed(v);
  }
  return null;
}
function findCurves(candidates,acceptable){
  const cue=$jogo.cueBall,plans=[];
  for(const b of candidates.slice(0,5)){
    const dx=b.x-cue.x,dy=b.y-cue.y,d=Math.hypot(dx,dy),center=Math.atan2(dy,dx);
    for(const spin of [-.7,.7])for(const power of [.55,.8])for(const elevation of [30,50]){
      const travel=d/Math.max(3,$jogo.shotSpeed(power))*.58;
      const correction=spin*Math.sin(elevation*Math.PI/180)*(.024+.026*(1-power))*travel;
      for(const offset of [-.22,-.11,0,.11,.22]){
        const angle=center-correction+offset,h=curveContact(angle,power,spin,elevation);
        if(h&&acceptable(h))plans.push({angle,power,spinX:spin,elevation,hit:h,kind:'curve',score:legalScore(h,power)+60});
      }
    }
  }
  return plans.sort((a,b)=>a.score-b.score).slice(0,5);
}
function ranked(plans,profile){
  if(!plans.length)return null;
  plans.sort((a,b)=>a.score-b.score);
  const n=profile.id==='muito-facil'?3:profile.id==='facil'?2:1;
  return plans[Math.floor(Math.random()*Math.min(n,plans.length))];
}
// Aberturas calibradas com stepPhysics nas três mesas existentes.
// Cada plano tem x/y de reposição LEGAL, ângulo, força normalizada e efeito.
// A branca só é posicionada antes da tacada; depois tudo é física normal.
// As duas primeiras defesas afinam e trazem a branca ao D / atrás do D;
// as próximas procuram a tabela de trás / tabelas opostas.
const BOLINHO_OPENINGS={
  mole: [
    [[292.1972835114226,209.9600132022053,0.2901493453429946,0.9512012771502137,0],[484.6965299253352,238.63611089996994,0.3788905854090093,0.9867591324076056,0]],
    [[341.5275265146047,302.82587888278067,0.13661567681111228,0.6945599472057074,0],[512.0544752720743,446.2945290450007,-0.5580857430953184,0.9190620381664485,0]],
    [[309.70076864175496,391.2915187461302,-0.06863099309487215,0.8432592018100433,0],[268.3389475043863,419.4821804398671,-0.11795275505765947,0.8807636971010826,0]],
    [[268.2214313343167,420.47919538002463,-0.11845948934055539,0.8816814597654157,0],[272.57028683628886,419.9836155544966,-0.11946857627819898,0.8760465785727837,0]]
  ],
  media: [
    [[484.6965299253352,238.63611089996994,0.3788905854090093,0.9867591324076056,0],[404.22069895174354,479.55353841371834,-0.481906107933968,0.9776066741067916,0]],
    [[430.1371949084103,462.5164506705478,-0.4717818977703431,0.9494805452132596,0],[430.80897499695425,461.26833419222385,-0.46886297992068315,0.9508142503911629,0]],
    [[428.32631000634285,463.2251473898068,-0.47087496254845496,0.9473310691399499,0],[88.38968738382682,360.2926961245015,-0.06091374294582621,0.9056000286834315,0]],
    [[270.80971371624616,418.91066591423004,-0.11646885163154128,0.8808137458941899,0],[273.52668421026317,418.52253016494217,-0.11662662448327663,0.8822580217004754,0]]
  ],
  dura: [
    [[484.6965299253352,238.63611089996994,0.3788905854090093,0.9867591324076056,0],[515.7480632940308,223.19128310382368,0.48704513631897095,0.9604666856761089,0]],
    [[512.0544752720743,446.2945290450007,-0.5580857430953184,0.9190620381664485,0],[510.28638895042246,218.60417786985636,0.4854052562963781,0.9544717687292955,0]],
    [[514.150662698038,219.5642381824553,0.4880973956486774,0.9572274652722291,0],[512.7409158971161,219.9704337278381,0.48033757395004906,0.9584145558913238,0]],
    [[312.99402684904635,411.9973985981196,-0.11221130661590631,0.88397037391318,0],[271.7367911543697,419.0839796643704,-0.11719827804289433,0.8793170096469112,0]],
    [[516.3646149283275,224.27838029507546,0.4845754240973485,0.9614090088912286,0]]
  ]
};
function isBolinhoRack(){
  const {PLAY_X:x,PLAY_Y:y,PLAY_W:w,PLAY_H:h,BALL_R:r}= $jogo;
  const originalX=x+w*.70,originalY=y+h*.5,gap=r*2+.25;
  const targets=$jogo.balls.filter(b=>!b.isCue&&!b.pocketed);
  if(targets.length!==3)return false;
  const apex=targets.find(b=>b.id===1);
  if(!apex||Math.abs(apex.x-originalX)>.36||Math.abs(apex.y-originalY)>.36)return false;
  const ax=apex.x,ay=apex.y;
  return targets.every(b=>{
    const expected=b.id===1?[ax,ay]:b.id===2?[ax+gap*.88,ay-gap*.52]:b.id===3?[ax+gap*.88,ay+gap*.52]:null;
    return expected&&Math.hypot(b.x-expected[0],b.y-expected[1])<.05;
  });
}
function openingQuality(result,index){
  const c=result.cue,bs=result.balls.filter(b=>!b.isCue&&!b.pocketed);
  const X=$jogo.PLAY_X,Y=$jogo.PLAY_Y,W=$jogo.PLAY_W,H=$jogo.PLAY_H,R=c.r;
  const railGap=b=>Math.min(...$jogo.CUSHION_SEGMENTS.map(s=>{
    const v=$jogo.clamp((b.x-s.ax)*s.tx+(b.y-s.ay)*s.ty,0,s.len);
    return Math.max(0,Math.hypot(b.x-s.ax-v*s.tx,b.y-s.ay-v*s.ty)-b.r);
  }));
  if(index===0)return {value:Math.hypot(c.x-$jogo.pt(137,0).x,c.y-Y-H/2),limit:65};
  if(index===1)return {value:Math.hypot(c.x-(X+60),c.y-Y-H/2),limit:60};
  if(index===2)return {value:Math.abs(c.x-X-R),limit:5.5};
  const opposite=bs.filter(b=>(c.y<Y+H*.3&&b.y>Y+H*.7)||(c.y>Y+H*.7&&b.y<Y+H*.3)||
                           (c.x<X+W*.3&&b.x>X+W*.7)||(c.x>X+W*.7&&b.x<X+W*.3));
  if(index===3)return {value:railGap(c)+Math.min(1000,...opposite.map(railGap)),limit:14};
  // Bico: testa várias linhas dentro da faixa de contato de cada bola.
  // A defesa só recebe pontuação máxima se não houver um corte direto.
  let visible=0;
  for(const b of bs){
    const d=Math.hypot(b.x-c.x,b.y-c.y),a=Math.atan2(b.y-c.y,b.x-c.x);
    const span=Math.asin(Math.min(.999,(R+b.r)/d));
    for(let i=0;i<=32;i++){
      const angle=a+span*(i/16-1),dx=Math.cos(angle),dy=Math.sin(angle);
      const hit=$jogo.rayCircle(c.x,c.y,dx,dy,b.x,b.y,R+b.r);
      if(Number.isFinite(hit)&&$jogo.traceTable(c.x,c.y,dx,dy,R,15).t>hit){visible++;break;}
    }
  }
  const value=visible*500+Math.max(0,c.x-X-40)*8+Math.min(c.y-Y,Y+H-c.y)*.2+railGap(c);
  return {value,limit:9};
}

export function chooseBolinhoOpening(){
  if($jogo.gameMode!=='bolinho'||!$jogo.openingShot||!isBolinhoRack())return null;
  const cue=$jogo.cueBall,apex=$jogo.balls.find(b=>b.id===1&&!b.isCue);
  const burst={kind:'bolinho-estouro',angle:Math.atan2(apex.y-cue.y,apex.x-cue.x),power:1};
  if($jogo.botLevel===1)return burst;
  const level=Math.min(6,Math.max(2,$jogo.botLevel));
  const table=BOLINHO_OPENINGS[$jogo.tableDifficulty]||BOLINHO_OPENINGS.mole;
  const index=level===6&&$jogo.tableDifficulty==='dura'?4:Math.min(level-2,3);
  const candidates=table[index];
  // Sorteia entre as rotas previamente calibradas. Confere a reposição e
  // o resultado com a física vigente, sem mexer nas bolas reais.
  const first=Math.floor(Math.random()*candidates.length);
  const ox=apex.x-($jogo.PLAY_X+$jogo.PLAY_W*.70),oy=apex.y-($jogo.PLAY_Y+$jogo.PLAY_H*.5);
  let best=null,bestValue=Infinity;
  // Translada a posição de saída com o triângulo. Se uma tabela mudou
  // o rebote, compara ajustes pequenos ANTES de mostrar/mirar a tacada.
  const variations=[[1,0,0],[0,0,0],[1,0,.0003],[1,0,-.0003],[1,.00012,0],[1,-.00012,0],
    [1,0,.0008],[1,0,-.0008],[1,.0003,.0004],[1,-.0003,-.0004],
    [1,.0006,0],[1,-.0006,0],[1,0,.0015],[1,0,-.0015]];
  for(const [shift,da,dp] of variations){
    for(let i=0;i<candidates.length;i++){
      const [px,py,a,p,spinY]=candidates[(first+i)%candidates.length];
      const x=px+ox*shift,y=py+oy*shift,angle=a+da,power=$jogo.clamp(p+dp,.10,1);
      if(!legalCuePosition(x,y))continue;
      const plan={kind:'bolinho-defesa',placement:{x,y},angle,power,spinY};
      const r=simulateBotShot(plan);
      if(!r||!r.first||r.scratch||r.pocketed.length)continue;
      const {value,limit}=openingQuality(r,index);
      if(value<bestValue){bestValue=value;best=plan;}
      if(value<=limit)return plan;
    }
  }
  if(best)return best;
  // Nunca força uma posição inválida. Se as dimensões forem alteradas,
  // volta a calcular uma tacada comum em vez de arriscar uma defesa antiga.
  return null;
}

// A saída do Par ou Ímpar é sempre um estouro, em qualquer nível.
// Mira no miolo da primeira fileira REAL (as posições variam na montagem).
// Não se aplica erro de execução depois que o taco já foi mirado.
export function chooseParImparOpening(){
  if($jogo.gameMode!=='par_impar'||!$jogo.openingShot)return null;
  const cue=$jogo.cueBall;
  const rack=$jogo.balls.filter(b=>!b.isCue&&!b.isPenalty&&!b.pocketed).sort((a,b)=>a.x-b.x);
  if(rack.length!==14)return null;
  const front=rack.slice(0,2).sort((a,b)=>a.y-b.y);
  const centerX=(front[0].x+front[1].x)/2,centerY=(front[0].y+front[1].y)/2;
  const level=Math.max(1,Math.min(6,$jogo.botLevel));
  const effects=level<=2?[[0,0]]:level===3?[[0,-.42],[0,0]]:
    level===4?[[.40,0],[-.40,0],[0,-.50]]:
    level===5?[[.55,0],[-.55,0],[0,-.55],[0,0]]:
      [[.53,-.32],[-.53,-.32],[0,-.65],[0,0]];
  const chosen=effects[Math.floor(Math.random()*effects.length)];
  const side=level===1?0:(Math.random()<.5?-1:1);
  // Escolha de mira deliberada, antes da animação; o centro da fileira
  // continua sendo o alvo, nunca a bola 1 de castigo no lado oposto.
  const offsets=[side*cue.r*.25,0,side*cue.r*.55,-side*cue.r*.55];
  const plans=[];
  for(let i=0;i<offsets.length;i++){
    const angle=Math.atan2(centerY+offsets[i]-cue.y,centerX-cue.x);
    const hit=traceBotShot(angle,1,0);
    if(hit.type!=='ball'||hit.ball.isPenalty||hit.cut<.65)continue;
    const effect=i===0?chosen:effects[(effects.indexOf(chosen)+i)%effects.length];
    plans.push({kind:'par-impar-estouro',angle,power:1,spinX:effect[0],spinY:effect[1],elevation:0});
  }
  const fallback=plans[0]||{kind:'par-impar-estouro',angle:Math.atan2(centerY-cue.y,centerX-cue.x),power:1,spinX:chosen[0],spinY:chosen[1],elevation:0};
  // Bots avançados testam algumas opções legais, SEM baixar a força,
  // para reduzir o risco de suicídio ou de matar a bola de castigo.
  if(level<4)return fallback;
  const deadline=Date.now()+botProfile().budget;
  for(const p of plans){
    const result=simulateBotShot(p,deadline);
    if(result?.first&&!result.first.isPenalty&&!result.scratch&&!result.pocketed.some(b=>b.isPenalty))return p;
    if(Date.now()>deadline)break;
  }
  return fallback;
}

export function chooseBotShot(){
  const opening=chooseBolinhoOpening()||chooseParImparOpening();if(opening)return opening;
  const profile=botProfile(),cue=$jogo.cueBall,candidates=groupBalls($jogo.balls,botSide());
  const allowed=new Set(candidates),acceptable=h=>h?.type==='ball'&&allowed.has(h.ball)&&h.cut>.065&&h.arrival>.09;
  const pots=[],direct=[],banks=[],fallback=[];
  for(const b of candidates)for(const p of $jogo.POCKETS){
    const dx=p.centerX-b.x,dy=p.centerY-b.y,d=Math.hypot(dx,dy);if(d<1)continue;
    const ux=dx/d,uy=dy/d,gx=b.x-ux*(b.r+cue.r),gy=b.y-uy*(b.r+cue.r);
    const ax=gx-cue.x,ay=gy-cue.y,l=Math.hypot(ax,ay);if(l<1)continue;
    const cut=(ax*ux+ay*uy)/l;
    if(cut<.25||(d>profile.near&&cut<profile.straight))continue;
    if(gx<$jogo.PLAY_X+cue.r||gx>$jogo.PLAY_X+$jogo.PLAY_W-cue.r||gy<$jogo.PLAY_Y+cue.r||gy>$jogo.PLAY_Y+$jogo.PLAY_H-cue.r)continue;
    if(!pathClear(cue.x,cue.y,gx,gy,cue,b)||!pathClear(b.x,b.y,p.centerX,p.centerY,b,cue))continue;
    const angle=Math.atan2(ay,ax),power=$jogo.clamp(.27+(l+d/cut)/$jogo.PLAY_W*.50,.18,.95),h=traceBotShot(angle,power,0);
    if(acceptable(h)&&h.ball===b)pots.push({angle,power,score:l+d+(1-cut)*500,hit:h,kind:'pot'});
  }
  pots.sort((a,b)=>a.score-b.score);
  for(const b of candidates){
    const dx=b.x-cue.x,dy=b.y-cue.y,d=Math.hypot(dx,dy);if(d<1)continue;
    const center=Math.atan2(dy,dx),span=Math.asin(Math.min(.999,(b.r+cue.r)/d));
    const base=$jogo.clamp(.24+d/$jogo.PLAY_W*.44,.15,.85);
    const cuts=profile.defense?[0,-.35,.35,-.68,.68,-.88,.88]:[0,-.5,.5];
    for(const offset of cuts)for(const power of profile.defense?[base,Math.max(.10,base*.67)]:[base]){
      const angle=center+span*offset,h=traceBotShot(angle,power,0);
      if(acceptable(h))direct.push({angle,power,score:profile.rails?legalScore(h,power):h.distance*.15+(1-h.cut)*180+power*20,hit:h,kind:'direct'});
    }
  }
  direct.sort((a,b)=>a.score-b.score);
  const strategic=$jogo.gameMode==='par_impar'&&!$jogo.openingShot&&!!$jogo.playerParity[botSide()]&&!!$jogo.playerParity[3-botSide()];
  const preparations=strategic?prepareMouthPlans(candidates,profile):[];
  if(!profile.rails){
    if(pots.length&&!preparations.length)return ranked(pots,profile);
    if(preparations.length){
      const deadline=Date.now()+160;
      for(const p of pots.slice(0,2)){
        const r=simulateBotShot(p,deadline);if(r?.first&&candidates.some(b=>b.id===r.first.id)&&!r.scratch&&r.pocketed.some(b=>candidates.some(c=>c.id===b.id))&&!r.pocketed.some(b=>!candidates.some(c=>c.id===b.id)))return p;
      }
      for(const p of preparations.slice(0,3)){
        const r=simulateBotShot(p,deadline);
        if(r?.first&&candidates.some(b=>b.id===r.first.id)&&!r.scratch&&!r.pocketed.some(b=>b.isPenalty||!candidates.some(c=>c.id===b.id))){
          const prepared=r.balls.find(b=>b.id===p.preparedId),old=candidates.find(b=>b.id===p.preparedId);
          if(prepared&&(prepared.pocketed||mouthDistance(old)-mouthDistance(prepared)>12&&mouthThreat(prepared,r.balls)))return p;
        }
      }
    }
    if(pots.length)return ranked(pots,profile);
    // Iniciantes não calculam tabelas nem efeitos. Podem acertar por acaso.
    if(direct.length)return ranked(direct,profile);
    const b=candidates[0];return {angle:b?Math.atan2(b.y-cue.y,b.x-cue.x):0,power:.25,kind:'attempt'};
  }
  // Busca tabelas quando a linha direta está obstruída.
  if(!direct.length){
    const angleStep=(profile.id==='lendario'?1:profile.defense?1.75:2.5)*Math.PI/180;
    for(const power of [.55,.76,.95])for(let angle=-Math.PI;angle<Math.PI;angle+=angleStep){
      const h=traceBotShot(angle,power,profile.rails);
      if(h.rails>0&&acceptable(h))banks.push({angle,power,score:legalScore(h,power),hit:h,kind:'bank'});
      else if(h.rails>0&&h.type==='ball'&&h.cut>.08)fallback.push({angle,power,score:h.distance*.12+h.rails*60+h.jawHits*150,hit:h,kind:'fallback'});
    }
    banks.sort((a,b)=>a.score-b.score);
    for(const best of banks.slice(0,6))for(const k of [-.5,-.25,.25,.5]){
      const angle=best.angle+angleStep*k,h=traceBotShot(angle,best.power,profile.rails);
      if(acceptable(h)&&h.rails>0)banks.push({angle,power:best.power,score:legalScore(h,best.power),hit:h,kind:'bank'});
    }
    banks.sort((a,b)=>a.score-b.score);
  }
  const curves=profile.curve&&!direct.length?findCurves(candidates,acceptable):[];
  const base=pots[0]||direct[0]||banks[0]||curves[0]||($jogo.gameMode==='par_impar'&&ranked(fallback,profile))||{angle:0,power:.12,kind:'attempt'};
  const opponent=groupBalls($jogo.balls,3-botSide());
  const lowest=opponent.filter(b=>!b.isPenalty).sort((a,b)=>a.id-b.id)[0];
  const canTactical=strategic&&$jogo.botLevel>=3&&opponent.length>1&&mouthThreat(lowest,$jogo.balls);
  const strong=$jogo.botLevel>=5;
  const remaining=canTactical?opponent.filter(b=>b!==lowest):[];
  const tactical=canTactical?foulPlans(candidates,remaining,strong):[];
  const tacticalBanks=canTactical&&strong?bankFoulPlans(candidates,remaining):[];
  const legal=strategic&&$jogo.botLevel>=3?legalSnookerPlans(candidates,opponent,profile):[];
  // A seleção mantém um orçamento de física e testa as novas estratégias
  // logo no início, em vez de consumir todo o tempo com tacadas fortes.
  const deadline=Date.now()+profile.budget;
  const shortlist=[];
  const add=(p,extra={})=>{if(p)shortlist.push({...p,...extra});};
  if(strategic){
    for(const p of pots.slice(0,2))add(p);
    if(canTactical){
      for(const p of tactical.slice(0,strong?3:2))add(p);
      for(const p of tacticalBanks.slice(0,2))add(p);
    }
    for(const p of preparations.slice(0,3))add(p);
    for(const p of legal.slice(0,3))add(p);
  }
  add(base);
  for(const p of pots.slice(0,profile.defense?4:2))add(p);
  for(const p of curves.slice(0,3))add(p);
  for(const p of banks.slice(0,3))add(p);
  for(const p of pots.slice(0,profile.defense?4:2)){
    add(p,{spinY:-.52});add(p,{spinY:.52});
    if(profile.defense){add(p,{power:Math.max(.14,p.power*.82)});if(profile.id==='lendario'){add(p,{angle:p.angle-.004});add(p,{angle:p.angle+.004});}}
  }
  const sampled=direct.filter((_,i)=>i===0||i%Math.max(1,Math.floor(direct.length/8))===0);
  if(!pots.length||profile.defense)for(const p of sampled.slice(0,3))add(p);
  if(strategic){
    for(const p of preparations.slice(3,8))add(p);
    for(const p of legal.slice(3,10))add(p);
    for(const p of tactical.slice(3,8))add(p);
    for(const p of tacticalBanks.slice(2,5))add(p);
  }
  if(!pots.length||profile.defense)for(const p of sampled.slice(3,9)){add(p);if(profile.spin)add(p,{spinY:.43});}
  let best=base,bestValue=Infinity;
  const seen=new Set();
  for(const p of shortlist){
    if(Date.now()>deadline)break;
    const key=[p.angle.toFixed(5),p.power.toFixed(4),p.spinX||0,p.spinY||0,p.elevation||0].join('|');if(seen.has(key))continue;seen.add(key);
    const prediction=simulateBotShot(p,deadline);if(!prediction)continue;
    const value=evaluatePlan(prediction,p,profile,candidates,canTactical);
    if(value<bestValue){bestValue=value;best=p;}
    if(value<=-10000)break;
  }
  return best;
}

export function scheduleBotMoveIfNeeded() {
        clearTimeout($jogo.botThinkTimer);
        $jogo.botAimPlan=null;
        if ($jogo.confrontoActive || !botTurn() || $jogo.gameOver || $jogo.isMoving || !$jogo.startScreen.classList.contains('hidden')) return;
        $jogo.botThinkTimer = setTimeout(() => {
          if (!botTurn() || $jogo.gameOver || $jogo.isMoving || $jogo.cueBall.pocketed) return;
          if($jogo.competitionMatch?.spectator)$jogo.botLevel=$jogo.competitionMatch.players[botSide()].level;
          const fromAngle=$jogo.aimAngle;
          const profile=botProfile(),skill=($jogo.botLevel-1)/5;
          $jogo.resetShotModifiersAfterShot();
          const choice=chooseBotShot();
          const defensiveOpening=choice.kind==='bolinho-defesa';
          const burstOpening=choice.kind==='bolinho-estouro'||choice.kind==='par-impar-estouro';
          if(defensiveOpening&&choice.placement)applyCuePosition(choice.placement.x,choice.placement.y);
          const precise=defensiveOpening||burstOpening||choice.precise;
          let angle=choice.angle+(precise?0:(Math.random()-.5)*profile.error);
          let power=precise?choice.power:$jogo.clamp(choice.power+(Math.random()-.5)*profile.forceError,.10,1);
          // Nos níveis avançados, não estrague uma rota legal com o
          // ruído aleatório de execução dos níveis iniciantes.
          if(!precise && profile.defense && choice.hit && !choice.elevation && choice.kind!=='tactical-foul'){
            const predicted=traceBotShot(angle,power,profile.rails);
            if(predicted.type!==choice.hit.type||
               (choice.hit.type==='ball'&&(predicted.ball!==choice.hit.ball||
               predicted.rails!==choice.hit.rails||predicted.cut<.10))){
              angle=choice.angle;power=choice.power;
            }
          }
          $jogo.applySpinPosition(choice.spinX||0,choice.spinY||0);
          $jogo.cueElevation=choice.elevation||0;$jogo.syncElevationUI();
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
  if(!botTurn()||$jogo.isMoving||$jogo.gameOver||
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

export function iniciarNiveisBot(){iniciarCatalogoBots();}

export function iniciarTemporizadorBot() {
      $jogo.botThinkTimer = null;
      $jogo.botAimPlan = null;
}
