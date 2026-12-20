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
function evaluatePlan(result,plan,profile,allowed,canTactical){
  const own=new Set(allowed.map(b=>b.id)),first=result.first;
  const ownPots=result.pocketed.filter(b=>own.has(b.id)).length;
  const wrongPots=result.pocketed.filter(b=>!own.has(b.id)).length;
  const legal=first&&own.has(first.id);
  const par=$jogo.gameMode==='par_impar';
  if(!par){
    if(result.scratch||!first)return 10000;
    if(!groupBalls(result.balls,2).length)return -10000;
  }else{
    if(result.pocketed.some(b=>b.isPenalty)&&!own.has(1))return 10000;
    if(result.pocketed.some(b=>b.isPenalty)&&legal&&!result.scratch)return -10000;
  }
  const opponent=groupBalls(result.balls,1);
  const deliberate=plan.kind==='tactical-foul';
  if(deliberate){
    if(!canTactical||result.scratch||first||result.pocketed.length)return 12000;
    const lowest=opponent.filter(b=>!b.isPenalty).sort((a,b)=>a.id-b.id)[0];
    if(!lowest||opponent.length<=1)return 12000;
    const remaining=opponent.filter(b=>b!==lowest);
    return 265+directOpportunity(result.cue,remaining,result.balls.filter(b=>b!==lowest))*900;
  }
  if(result.scratch)return 7000;
  if(!legal)return first&&!result.rail?5500:4200;
  if(par&&$jogo.playerParity[2]&&wrongPots)return 3400+wrongPots*200;
  const mixed=par&&!$jogo.playerParity[2]&&result.pocketed.some(b=>!b.isPenalty&&b.id%2===0)&&result.pocketed.some(b=>!b.isPenalty&&b.id%2===1);
  if(mixed)return 250+directOpportunity(result.cue,opponent,result.balls)*600;
  if(ownPots){
    let next=0;
    if(profile.defense)next=directOpportunity(result.cue,groupBalls(result.balls,2),result.balls);
    return -1000-ownPots*270-next*270+plan.power*22;
  }
  if(!profile.defense)return 350+(plan.hit?.rails||0)*12+plan.power*24;
  const danger=directOpportunity(result.cue,opponent,result.balls);
  const distance=opponent.length?Math.min(...opponent.map(b=>Math.hypot(b.x-result.cue.x,b.y-result.cue.y))):0;
  // Evita deixar a adversária fácil e valoriza branca longe/obstruída.
  const preparation=par?directOpportunity(result.cue,groupBalls(result.balls,2),result.balls):0;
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

export function chooseBotShot(){
  const opening=chooseBolinhoOpening();if(opening)return opening;
  const profile=botProfile(),cue=$jogo.cueBall,candidates=groupBalls($jogo.balls,2);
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
  if(!profile.rails){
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
  // Variações de força e efeito usam a física real, com limite de tempo.
  const deadline=Date.now()+profile.budget;
  const shortlist=[];
  const add=(p,extra={})=>{if(p)shortlist.push({...p,...extra});};
  // Prioriza encaçapes e seus ajustes de força; também compara defesas.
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
  const opponent=groupBalls($jogo.balls,1);
  const lowest=opponent.filter(b=>!b.isPenalty).sort((a,b)=>a.id-b.id)[0];
  const canTactical=profile.tacticalFoul&&$jogo.gameMode==='par_impar'&&!!$jogo.playerParity[2]&&opponent.length>1&&lowest&&directOpportunity(cue,[lowest],$jogo.balls)>.48;
  const tactical=[];
  if(canTactical){
    // Testa faltas de uma bola apenas, nunca no Bolinho ou com o rival na Bola 1.
    for(let i=0;i<16;i++){
      const angle=i*Math.PI/8,power=i%2?.22:.12,h=traceBotShot(angle,power,0);
      if(h.type==='stop')tactical.push({angle,power,kind:'tactical-foul',hit:h});
    }
  }
  if(tactical.length){const early=tactical.filter((_,i)=>i%Math.max(1,Math.floor(tactical.length/5))===0).slice(0,5);shortlist.splice(Math.min(4,shortlist.length),0,...early);shortlist.push(...tactical);}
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
        if ($jogo.confrontoActive || $jogo.matchType !== 'bot' || $jogo.currentPlayer !== 2 || $jogo.gameOver || $jogo.isMoving || !$jogo.startScreen.classList.contains('hidden')) return;
        $jogo.botThinkTimer = setTimeout(() => {
          if ($jogo.matchType !== 'bot' || $jogo.currentPlayer !== 2 || $jogo.gameOver || $jogo.isMoving || $jogo.cueBall.pocketed) return;
          const fromAngle=$jogo.aimAngle;
          const profile=botProfile(),skill=($jogo.botLevel-1)/5;
          $jogo.resetShotModifiersAfterShot();
          const choice=chooseBotShot();
          const defensiveOpening=choice.kind==='bolinho-defesa';
          const burstOpening=choice.kind==='bolinho-estouro';
          if(defensiveOpening&&choice.placement)applyCuePosition(choice.placement.x,choice.placement.y);
          let angle=choice.angle+(defensiveOpening||burstOpening?0:(Math.random()-.5)*profile.error);
          let power=defensiveOpening||burstOpening?choice.power:$jogo.clamp(choice.power+(Math.random()-.5)*profile.forceError,.10,1);
          // Nos níveis avançados, não estrague uma rota legal com o
          // ruído aleatório de execução dos níveis iniciantes.
          if(profile.defense && choice.hit && !choice.elevation && choice.kind!=='tactical-foul'){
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

export function iniciarNiveisBot(){iniciarCatalogoBots();}

export function iniciarTemporizadorBot() {
      $jogo.botThinkTimer = null;
      $jogo.botAimPlan = null;
}
