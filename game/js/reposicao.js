// Reposição da branca: mesma geometria para interface, física e PeerJS.
import { jogo as $jogo } from './estado.js';

export function placementRegion() {
  const d=$jogo.pt(157.8,179.8); // centro da marcação D desenhada no pano
  return $jogo.gameMode==='bolinho'
    ? {kind:'half', x:($jogo.PLAY_X+$jogo.PLAY_W/2), y:d.y}
    : {kind:'d',x:d.x,y:d.y,rx:44.7*$jogo.IMAGE_SCALE,ry:49.5*$jogo.IMAGE_SCALE};
}
export function placementEntitled() {
  return !!($jogo.openingShot || ($jogo.gameMode==='par_impar' && $jogo.cuePlacementAfterScratch));
}
export function canPlaceCue() {
  return placementEntitled() && !$jogo.isMoving && !$jogo.gameOver && !!$jogo.cueBall
    && $jogo.startScreen.classList.contains('hidden') && !$jogo.turnLocked();
}
export function legalCuePosition(x,y) {
  if(!Number.isFinite(x)||!Number.isFinite(y)) return false;
  const r=$jogo.cueBall?.r || $jogo.BALL_R, eps=1e-5;
  if(x<$jogo.PLAY_X+r+.25-eps || x>$jogo.PLAY_X+$jogo.PLAY_W-r-.25+eps ||
     y<$jogo.PLAY_Y+r+.25-eps || y>$jogo.PLAY_Y+$jogo.PLAY_H-r-.25+eps) return false;
  const region=placementRegion();
  if(x>region.x+eps) return false;
  if(region.kind==='d' && ((x-region.x)/region.rx)**2+((y-region.y)/region.ry)**2>1+eps) return false;
  for(const b of $jogo.balls || []) {
    if(b.isCue||b.pocketed) continue;
    if(Math.hypot(x-b.x,y-b.y)<r+b.r+.2) return false;
  }
  for(const s of $jogo.CUSHION_SEGMENTS){
    const along=$jogo.clamp((x-s.ax)*s.tx+(y-s.ay)*s.ty,0,s.len);
    if(Math.hypot(x-s.ax-along*s.tx,y-s.ay-along*s.ty)<r+.2) return false;
  }
  for(const p of $jogo.POCKETS) {
    if($jogo.pocketAtPosition({x,y,r,vx:0,vy:0},p)) return false;
  }
  return true;
}
export function clampCuePosition(x,y) {
  const r=$jogo.cueBall?.r || $jogo.BALL_R, region=placementRegion();
  x=$jogo.clamp(x,$jogo.PLAY_X+r+.25,region.x);
  y=$jogo.clamp(y,$jogo.PLAY_Y+r+.25,$jogo.PLAY_Y+$jogo.PLAY_H-r-.25);
  if(region.kind==='d'){
    const k=Math.hypot((x-region.x)/region.rx,(y-region.y)/region.ry);
    if(k>1){x=region.x+(x-region.x)/k;y=region.y+(y-region.y)/k;}
  }
  return {x,y};
}
export function defaultCuePosition(){
  const reg=placementRegion();
  return reg.kind==='d' ? {x:reg.x-reg.rx*.48,y:reg.y} :
    {x:$jogo.PLAY_X+$jogo.PLAY_W*.28,y:$jogo.PLAY_Y+$jogo.PLAY_H*.5};
}
export function findCuePosition() {
  const origin=defaultCuePosition();
  if(legalCuePosition(origin.x,origin.y)) return origin;
  const reg=placementRegion();
  const minX=reg.kind==='d'?reg.x-reg.rx:$jogo.PLAY_X+$jogo.BALL_R+.25;
  const minY=reg.kind==='d'?reg.y-reg.ry:$jogo.PLAY_Y+$jogo.BALL_R+.25;
  const maxY=reg.kind==='d'?reg.y+reg.ry:$jogo.PLAY_Y+$jogo.PLAY_H-$jogo.BALL_R-.25;
  let best=null,distance=Infinity;
  for(let y=minY;y<=maxY;y+=2) for(let x=minX;x<=reg.x;x+=2){
    const d=(x-origin.x)**2+(y-origin.y)**2;
    if(d<distance&&legalCuePosition(x,y)){best={x,y};distance=d;}
  }
  return best;
}
export function applyCuePosition(x,y) {
  if(!legalCuePosition(x,y))return false;
  const b=$jogo.cueBall;
  b.x=x;b.y=y;b.vx=b.vy=0;b.pocketed=false;b.fall=null;
  b.rollX=b.rollY=0;b.sideSpin=0;b.rollEffectX=b.rollEffectY=0;b.rollEffectActive=false;
  $jogo.guideKey='';$jogo.guideMemo=null;
  return true;
}
export function clearPlacementMode() {
  const id=$jogo.placementPointer;
  $jogo.placementMode=false;$jogo.placementPointer=null;$jogo.placementChanged=false;$jogo.placementOffset=null;
  if(id!=null && $jogo.canvas.hasPointerCapture?.(id))$jogo.canvas.releasePointerCapture?.(id);
  $jogo.canvas.classList.remove('placing-cue','cue-grabbable');
}
export function syncPlacementUI() {
  const allowed=canPlaceCue();
  if(!allowed&&$jogo.placementMode)clearPlacementMode();
  if(!allowed)$jogo.canvas.classList.remove('cue-grabbable');
  $jogo.canvas.classList.toggle('placing-cue',!!$jogo.placementMode);
}
function publishPosition(){
  if(!$jogo.placementChanged||$jogo.matchType!=='online')return;
  const {x,y}=$jogo.cueBall;
  $jogo.netMatchSend($jogo.netRole==='host'?'cue-place':'cue-place-request',{seq:$jogo.netSeq,x,y});
}
export function finishPlacement() {
  publishPosition();clearPlacementMode();$jogo.updateHUD();
}
// Só a própria bola branca inicia a reposição. O restante do canvas
// permanece livre para os controles normais da mira, inclusive no touch.
function hitsCue(p,pointerType){
  const b=$jogo.cueBall;
  if(!b||b.pocketed)return false;
  const tolerance=pointerType==='touch'||pointerType==='pen'?4:1;
  return Math.hypot(p.x-b.x,p.y-b.y)<=b.r+tolerance;
}
function moveAt(e){
  const p=$jogo.getCanvasPoint(e), offset=$jogo.placementOffset||{x:0,y:0};
  const q=clampCuePosition(p.x+offset.x,p.y+offset.y);
  const b=$jogo.cueBall;
  if(Math.hypot(q.x-b.x,q.y-b.y)<1e-5)return;
  if(applyCuePosition(q.x,q.y))$jogo.placementChanged=true;
}
export function placementPointerDown(e){
  if($jogo.placementMode)return true;
  if(!canPlaceCue() || $jogo.stickDrag || $jogo.activeAimPointerId!=null ||
    (e.button!==0 && e.button!==undefined) || e.isPrimary===false)return false;
  const p=$jogo.getCanvasPoint(e);
  if(!hitsCue(p,e.pointerType))return false;
  e.preventDefault();
  // Preserva o ponto agarrado: tocar na borda não desloca a bola.
  const offset={x:$jogo.cueBall.x-p.x,y:$jogo.cueBall.y-p.y};
  $jogo.clearAimPointer();$jogo.cancelStickDrag();$jogo.heldDir=null;
  $jogo.placementMode=true;$jogo.placementPointer=e.pointerId;
  $jogo.placementChanged=false;$jogo.placementOffset=offset;
  $jogo.canvas.setPointerCapture?.(e.pointerId);
  $jogo.updateHUD();
  return true;
}
export function placementPointerMove(e){
  if(!$jogo.placementMode){
    const eligible=canPlaceCue()&&!$jogo.stickDrag&&$jogo.activeAimPointerId==null;
    $jogo.canvas.classList.toggle('cue-grabbable',eligible&&hitsCue($jogo.getCanvasPoint(e),e.pointerType));
    return false;
  }
  if(canPlaceCue()&&$jogo.placementPointer===e.pointerId){e.preventDefault();moveAt(e);}
  return true;
}
export function placementPointerEnd(e){
  if(!$jogo.placementMode)return false;
  if($jogo.placementPointer===e.pointerId){
    if(e.type==='pointerup'&&canPlaceCue())moveAt(e);
    finishPlacement();
  }
  return true;
}
export function drawPlacementZone(){
  if(!$jogo.placementMode&&!$jogo.remotePreviewPlacing){
    if(!canPlaceCue()||$jogo.cueBall.pocketed||$jogo.stickDrag||$jogo.activeAimPointerId!=null)return;
    // Contorno discreto indica que a branca pode ser agarrada, sem botão.
    const c=$jogo.ctx,b=$jogo.cueBall;
    c.save();c.strokeStyle='rgba(205,255,218,.78)';c.lineWidth=1.5;c.setLineDash([3,3]);
    c.beginPath();c.arc(b.x,b.y,b.r+4,0,Math.PI*2);c.stroke();c.restore();
    return;
  }
  const c=$jogo.ctx,reg=placementRegion(),r=$jogo.BALL_R;
  c.save();c.fillStyle='rgba(148,255,186,.13)';c.strokeStyle='rgba(204,255,215,.85)';c.lineWidth=1.8;c.setLineDash([7,5]);
  c.beginPath();
  if(reg.kind==='half'){
    c.rect($jogo.PLAY_X+r+.25,$jogo.PLAY_Y+r+.25,reg.x-$jogo.PLAY_X-r-.25,$jogo.PLAY_H-2*r-.5);
  }else {
    c.moveTo(reg.x,reg.y-reg.ry);c.ellipse(reg.x,reg.y,reg.rx,reg.ry,0,-Math.PI/2,Math.PI/2,true);c.closePath();
  }
  c.fill();c.stroke();c.restore();
}
export function iniciarReposicao(){
  $jogo.placementMode=false;$jogo.placementPointer=null;$jogo.placementChanged=false;$jogo.placementOffset=null;$jogo.cuePlacementAfterScratch=false;
  $jogo.canvas.addEventListener('pointerleave',()=>{$jogo.canvas.classList.remove('cue-grabbable');});
}
