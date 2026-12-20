// Previsão de trajetória, raios, direção da mira e arraste na mesa.
// $jogo é o contexto compartilhado (não é uma variável global do navegador).
import { jogo as $jogo } from './estado.js';
import { railBounce, cueLaunch, advanceCueRoll } from './fisica.js';
import { cueProfile } from './tacos.js';
import { placementPointerDown, placementPointerMove, placementPointerEnd } from './reposicao.js';

export function rayCircle(ox, oy, dx, dy, cx, cy, r) {
        const fx = ox - cx, fy = oy - cy;
        const projection = fx * dx + fy * dy;
        const c = fx * fx + fy * fy - r * r;
        const disc = projection * projection - c;
        if (disc <= 0 || projection >= 0) return Infinity;
        return Math.max(0, -projection - Math.sqrt(disc));
      }

export function traceTable(ox, oy, dx, dy, r = $jogo.BALL_R, speed = 0) {
        let t = 2 * $jogo.LOGICAL_W, type = 'rail', normal = null;
        for (const seg of $jogo.CUSHION_SEGMENTS) {
          const dist = (ox - seg.ax) * seg.nx + (oy - seg.ay) * seg.ny;
          const vn = dx * seg.nx + dy * seg.ny;
          if (vn < -1e-8 && dist >= r - 0.01) {
            const hit = Math.max(0, (r - dist) / vn);
            const along = (ox + dx * hit - seg.ax) * seg.tx + (oy + dy * hit - seg.ay) * seg.ty;
            if (along >= 0 && along <= seg.len && hit < t) {
              t = hit; normal = { nx:seg.nx, ny:seg.ny, jaw:seg.jaw };
            }
          }
          for (const [ex, ey] of [[seg.ax, seg.ay], [seg.bx, seg.by]]) {
            const hit = $jogo.rayCircle(ox, oy, dx, dy, ex, ey, r);
            if (hit < t) {
              const nx = ox + dx * hit - ex, ny = oy + dy * hit - ey;
              const len = Math.hypot(nx, ny);
              t = hit; normal = len > 1e-8 ? { nx:nx/len, ny:ny/len, jaw:seg.jaw } : null;
            }
          }
        }
        for (const p of $jogo.POCKETS) {
          const vn = dx * p.nx + dy * p.ny;
          if (vn >= -1e-8) continue;
          const dist = (ox - p.ax) * p.nx + (oy - p.ay) * p.ny;
          if (dist < -0.01) continue;
          const side = speed * (dx * p.tx + dy * p.ty);
          const depth = $jogo.pocketDropDepth(p, speed, side);
          for (const d of [depth, 0]) {
            const hit = Math.max(0, (d - dist) / vn);
            const inward = dist + vn * hit;
            const along = (ox + dx * hit - p.ax) * p.tx + (oy + dy * hit - p.ay) * p.ty;
            const clear = d === 0 && $jogo.tableDifficulty === 'mole' ? p.len / 2 : $jogo.pocketHalfClearance(p, Math.max(0, inward), r);
            if (hit < t && Math.abs(along - p.len / 2) <= clear) { t = hit; type = 'pocket'; normal = null; }
          }
        }
        return { t, type, normal };
      }

export function castAimRay() {
        const ox = $jogo.cueBall.x, oy = $jogo.cueBall.y;
        const dx = Math.cos($jogo.aimAngle), dy = Math.sin($jogo.aimAngle);
        const tableHit = $jogo.traceTable(ox, oy, dx, dy);
        let bestT = tableHit.t, type = tableHit.type, hitBall = null;
        for (const b of $jogo.balls) {
          if (b.isCue || b.pocketed) continue;
          const t = $jogo.rayCircle(ox, oy, dx, dy, b.x, b.y, $jogo.cueBall.r + b.r);
          if (t < bestT) { bestT = t; hitBall = b; type = 'ball'; }
        }
        return { x: ox + dx * bestT, y: oy + dy * bestT, hitBall, type, normal:type === 'rail' ? tableHit.normal : null };
      }

export function rollingDistance(v) {
        let distance = 0;
        for (; v >= $jogo.STOP_SPEED; v = $jogo.nextRollSpeed(v)) distance += v;
        return distance;
      }

export function speedAfterDistance(v, d) {
        while (v >= $jogo.STOP_SPEED && d > v) { d -= v; v = $jogo.nextRollSpeed(v); }
        return v >= $jogo.STOP_SPEED ? v : 0;
      }

function flightToDistance(speed, distance) {
        let frames = 0;
        while (speed >= $jogo.STOP_SPEED && distance > speed) {
          distance -= speed; speed = $jogo.nextRollSpeed(speed); frames++;
        }
        return { speed: speed >= $jogo.STOP_SPEED ? speed : 0, frames:frames+1 };
      }

// Acrescenta a previsão de uma tabela à linha já existente sem trocar
// o círculo de contato da primeira tabela ou a indicação da bola-alvo.
function appendRailPreview(guide, initialSpeed, frames, remainingCurve = 0) {
        if (!cueProfile().bankGuide || guide.type !== 'rail' || !guide.normal || guide.arrivalSpeed <= 0) return guide;
        const n = guide.normal;
        const spin = $jogo.spinX * initialSpeed * cueProfile().spinGain * Math.pow(0.994, frames);
        const bounce = railBounce(guide.dx * guide.arrivalSpeed, guide.dy * guide.arrivalSpeed, n.nx, n.ny, n.jaw, spin, cueProfile().railGrip);
        let speed = Math.hypot(bounce.vx, bounce.vy);
        if (speed < $jogo.STOP_SPEED || bounce.impact <= 0) return guide;
        let a = Math.atan2(bounce.vy,bounce.vx), rate = remainingCurve * 0.20;
        let x=guide.x+n.nx*0.025, y=guide.y+n.ny*0.025;
        if (Math.abs(rate) < 0.00005) {
          const dx=Math.cos(a), dy=Math.sin(a);
          let table=$jogo.traceTable(x,y,dx,dy,$jogo.BALL_R,speed);
          for(let k=0;k<2;k++) table=$jogo.traceTable(x,y,dx,dy,$jogo.BALL_R,$jogo.speedAfterDistance(speed,table.t));
          let t=table.t;
          for(const b of $jogo.balls) {
            if(b.isCue || b.pocketed) continue;
            t=Math.min(t,$jogo.rayCircle(x,y,dx,dy,b.x,b.y,$jogo.cueBall.r+b.r));
          }
          const d=Math.min(t,$jogo.rollingDistance(speed));
          guide.path.push({x:x+dx*d,y:y+dy*d});
          return guide;
        }
        // Primeiro rebote somente: a previsão termina na próxima bola,
        // caçapa, tabela ou quando a branca perder toda a velocidade.
        for (let i=0; i<1000 && speed >= $jogo.STOP_SPEED; i++) {
          a += rate; rate *= $jogo.CURVE_DECAY;
          const dx=Math.cos(a), dy=Math.sin(a);
          let t=$jogo.traceTable(x,y,dx,dy,$jogo.BALL_R,speed).t;
          for(const b of $jogo.balls) {
            if (b.isCue || b.pocketed) continue;
            t=Math.min(t,$jogo.rayCircle(x,y,dx,dy,b.x,b.y,$jogo.cueBall.r+b.r));
          }
          const d=Math.min(speed,t); x+=dx*d; y+=dy*d;
          if (i%3===0 || t<=speed) guide.path.push({x,y});
          if(t<=speed) break;
          speed=$jogo.nextRollSpeed(speed);
        }
        if(guide.path.at(-1)?.x!==x || guide.path.at(-1)?.y!==y) guide.path.push({x,y});
        return guide;
      }

// Para massê com giro contrário, a velocidade muda de sinal mesmo sem
// tocar uma bola. Integra a mesma fricção por subpasso da física real.
// A linha termina no primeiro contato/caçapa, ou no repouso da branca.
function masseGuide(power){
        const {curveRate,...motion}=cueLaunch($jogo.aimAngle,power);
        const b={...$jogo.cueBall,...motion};
        let rate=curveRate,path=[],x=b.x,y=b.y,dx=Math.cos($jogo.aimAngle),dy=Math.sin($jogo.aimAngle);
        const targets=$jogo.balls.filter(o=>!o.isCue&&!o.pocketed);
        for(let frame=0;frame<1000;frame++){
          const subSteps=Math.max(8,Math.ceil(Math.hypot(b.vx,b.vy)/(b.r*.13)));
          if(Math.abs(rate)>.00005){
            const c=Math.cos(rate),sn=Math.sin(rate),vx=b.vx,vy=b.vy;
            b.vx=vx*c-vy*sn;b.vy=vx*sn+vy*c;rate*=$jogo.CURVE_DECAY;
          }
          for(let n=0;n<subSteps;n++){
            advanceCueRoll(b,1/subSteps,true);
            const speed=Math.hypot(b.vx,b.vy),dist=speed/subSteps;
            if(dist<1e-10)continue;
            dx=b.vx/speed;dy=b.vy/speed;
            // Só precisa testar a tabela quando o pequeno segmento está
            // próximo do contorno; as bolas-alvo são fixas até o contato.
            const margin=b.r+dist+96;
            let table={t:Infinity,type:'rail',normal:null};
            if(b.x<$jogo.PLAY_X+margin||b.x>$jogo.PLAY_X+$jogo.PLAY_W-margin||
                b.y<$jogo.PLAY_Y+margin||b.y>$jogo.PLAY_Y+$jogo.PLAY_H-margin)
              table=$jogo.traceTable(b.x,b.y,dx,dy,b.r,speed);
            let t=table.t,type=table.type,hitBall=null;
            for(const o of targets){
              if(Math.abs(o.x-b.x)>b.r+o.r+dist||Math.abs(o.y-b.y)>b.r+o.r+dist)continue;
              const root=$jogo.rayCircle(b.x,b.y,dx,dy,o.x,o.y,b.r+o.r);
              if(root<t){t=root;type='ball';hitBall=o;}
            }
            if(t<=dist){
              x=b.x+dx*t;y=b.y+dy*t;path.push({x,y});
              return appendRailPreview({x,y,path,type,hitBall,arrivalSpeed:speed,normal:table.normal,dx,dy,ideal:null},Math.hypot(motion.vx,motion.vy),frame+1,rate);
            }
            b.x+=dx*dist;b.y+=dy*dist;
          }
          // Guarda pontos a cada frame para mostrar também o retorno e a curva.
          x=b.x;y=b.y;path.push({x,y});
          const speed=Math.hypot(b.vx,b.vy),next=$jogo.nextRollSpeed(speed);
          const rolling=Math.hypot(b.rollEffectX-b.vx,b.rollEffectY-b.vy)<.04;
          if(next<$jogo.STOP_SPEED){
            b.vx=b.vy=0;
            if(rolling||Math.hypot(b.rollEffectX,b.rollEffectY)<=.04)break;
          }else{
            b.vx*=next/speed;b.vy*=next/speed;
            if(rolling){b.rollEffectX=b.vx;b.rollEffectY=b.vy;}
          }
        }
        return {x,y,path,type:'stop',hitBall:null,arrivalSpeed:0,dx,dy,ideal:null};
      }

export function getAimGuide() {
        const key = [$jogo.tableDifficulty,cueProfile().id,$jogo.aimAngle, $jogo.spinX, $jogo.spinY, $jogo.cueElevation, $jogo.shotPower, ...$jogo.balls.map(b => [b.x, b.y, b.pocketed].join(','))].join('|');
        if (key === $jogo.guideKey && $jogo.guideMemo) return $jogo.guideMemo;
        // Enquanto não puxa o taco, uma força nominal permite ver a curva
        // (não desenha uma falsa linha reta em tacada elevada).
        const power=$jogo.shotPower||.65;
        const motion=cueLaunch($jogo.aimAngle,power);
        if(motion.masse){
          $jogo.guideKey=key;return $jogo.guideMemo=masseGuide(power);
        }
        if ($jogo.shotPower === 0 && Math.abs(motion.curveRate)<.00005) {
          const ideal = $jogo.castAimRay();
          $jogo.guideKey = key;
          const guide = { ...ideal, path: [{ x: ideal.x, y: ideal.y }], arrivalSpeed: 0,
            dx: Math.cos($jogo.aimAngle), dy: Math.sin($jogo.aimAngle), ideal };
          // Sem puxar o taco: uma força de referência permite comparar efeitos.
          if (cueProfile().bankGuide && ideal.type === 'rail' && Math.abs($jogo.shotCurve()) < 0.00005) {
            const nominal=$jogo.shotSpeed(.65);
            const flight = flightToDistance(nominal,Math.hypot(ideal.x-$jogo.cueBall.x,ideal.y-$jogo.cueBall.y));
            guide.arrivalSpeed = flight.speed;
            appendRailPreview(guide,nominal,flight.frames);
          }
          return $jogo.guideMemo = guide;
        }
        let x = $jogo.cueBall.x, y = $jogo.cueBall.y, a = $jogo.aimAngle, speed = $jogo.shotSpeed(power), rate = $jogo.shotCurve(power);
        let path = [], type = 'stop', hitBall = null, arrivalSpeed = 0, normal = null, frames = 0;
        const initialSpeed = speed; 
        const straight = Math.abs(rate) < 0.00005;
        let ideal = null;
        if (straight) {
          ideal = $jogo.castAimRay();
          const distance = $jogo.rollingDistance(speed);
          const dx = Math.cos(a), dy = Math.sin(a);
          let table = $jogo.traceTable(x, y, dx, dy, $jogo.BALL_R, speed);
          for (let k = 0; k < 2; k++) table = $jogo.traceTable(x, y, dx, dy, $jogo.BALL_R, $jogo.speedAfterDistance(speed, table.t));
          let t = table.t, kind = table.type, hit = null;
          for (const b of $jogo.balls) {
            if (b.isCue || b.pocketed) continue;
            const root = $jogo.rayCircle(x, y, dx, dy, b.x, b.y, $jogo.BALL_R + b.r);
            if (root < t) { t = root; kind = 'ball'; hit = b; }
          }
          const d = Math.min(distance, t);
          x += dx * d; y += dy * d;
          if (t <= distance) {
            type = kind; hitBall = hit;
            const flight=flightToDistance(speed,t);
            arrivalSpeed = flight.speed; frames = flight.frames;
            if(kind==='rail') normal=table.normal;
          }
          path.push({ x, y });
        } else {
          for (let i = 0; i < 450 && speed >= $jogo.STOP_SPEED; i++) {
            a += rate; rate *= $jogo.CURVE_DECAY;
            const dx = Math.cos(a), dy = Math.sin(a);
            const table = $jogo.traceTable(x, y, dx, dy, $jogo.BALL_R, speed);
            let t = table.t, kind = table.type, hit = null;
            for (const b of $jogo.balls) {
              if (b.isCue || b.pocketed) continue;
              const root = $jogo.rayCircle(x, y, dx, dy, b.x, b.y, $jogo.BALL_R + b.r);
              if (root < t) { t = root; kind = 'ball'; hit = b; }
            }
            const d = Math.min(speed, t); x += dx * d; y += dy * d;
            if (i % 3 === 0 || t <= speed) path.push({ x, y });
            if (t <= speed) { type = kind; hitBall = hit; arrivalSpeed = speed; frames=i+1; if(kind==='rail') normal=table.normal; break; }
            speed = $jogo.nextRollSpeed(speed);
          }
          if (!path.length || path[path.length - 1].x !== x || path[path.length - 1].y !== y) path.push({ x, y });
        }
        $jogo.guideKey = key;
        return $jogo.guideMemo = appendRailPreview({ x, y, path, type, hitBall, arrivalSpeed, ideal, normal, dx: Math.cos(a), dy: Math.sin(a) }, initialSpeed, frames, straight?0:rate);
      }

export function getCanvasPoint(e) {
        const rect = $jogo.canvas.getBoundingClientRect();
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const clientY = e.touches ? e.touches[0].clientY : e.clientY;
        return {
          x: ((clientX - rect.left) / rect.width) * $jogo.LOGICAL_W,
          y: ((clientY - rect.top) / rect.height) * $jogo.LOGICAL_H,
        };
      }

export function normAngleDiff(a, b) {
        let d = a - b;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        return d;
      }

export function aimAt(p) {
        if ($jogo.isMoving || $jogo.gameOver || $jogo.cueBall.pocketed || $jogo.turnLocked()) return;
        if ($jogo.touchRelAim && $jogo.lastTouchPt && p) {
          const dx = p.x - $jogo.lastTouchPt.x;
          const dy = p.y - $jogo.lastTouchPt.y;
          if (Math.hypot(dx, dy) > 0.25) {
            const prevA = Math.atan2($jogo.lastTouchPt.y - $jogo.cueBall.y, $jogo.lastTouchPt.x - $jogo.cueBall.x);
            const currA = Math.atan2(p.y - $jogo.cueBall.y, p.x - $jogo.cueBall.x);
            let delta = $jogo.normAngleDiff(currA, prevA);
            if (!Number.isFinite(delta)) delta = 0;
            $jogo.aimAngle += delta;
            $jogo.lastTouchPt = p;
          }
          return;
        }
        if (p && Math.hypot(p.x - $jogo.cueBall.x, p.y - $jogo.cueBall.y) > 5) {
          $jogo.aimAngle = Math.atan2($jogo.cueBall.y - p.y, $jogo.cueBall.x - p.x) + $jogo.aimGrabOffset;
        }
      }

export function clearAimPointer() {
        const id = $jogo.activeAimPointerId;
        $jogo.activeAimPointerId = null;
        $jogo.touchRelAim = false;
        $jogo.lastTouchPt = null;
        $jogo.setAimingState(false);
        if (id !== null && typeof id === 'number' && $jogo.canvas.hasPointerCapture?.(id)) $jogo.canvas.releasePointerCapture(id);
      }

export function releaseAimPointer(e) {
        if ($jogo.activeAimPointerId === e.pointerId) $jogo.clearAimPointer();
      }

Object.assign($jogo, { rayCircle, traceTable, castAimRay, rollingDistance, speedAfterDistance, getAimGuide, getCanvasPoint, normAngleDiff, aimAt, clearAimPointer, releaseAimPointer });

export function iniciarCacheMira() {
      $jogo.guideKey = '';
      $jogo.guideMemo = null;
      $jogo.activeAimPointerId = null;
      $jogo.aimGrabOffset = 0;
      $jogo.touchRelAim = false;
      $jogo.lastTouchPt = null;
      $jogo.canvas.addEventListener('pointerdown', e => {
        if(placementPointerDown(e))return;
        if (e.button !== 0 || $jogo.isMoving || $jogo.gameOver || $jogo.stickDrag || $jogo.activeAimPointerId !== null ||
            !$jogo.startScreen.classList.contains('hidden') || $jogo.turnLocked()) return;
        const p = $jogo.getCanvasPoint(e);
        const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
        if (!isTouch && !$jogo.isPointNearCue(p)) return;
        e.preventDefault();
        $jogo.activeAimPointerId = e.pointerId;
        $jogo.touchRelAim = isTouch;
        $jogo.lastTouchPt = isTouch ? p : null;
        $jogo.aimGrabOffset = isTouch ? 0 : $jogo.aimAngle - Math.atan2($jogo.cueBall.y - p.y, $jogo.cueBall.x - p.x);
        $jogo.setAimingState(true);
        $jogo.canvas.setPointerCapture?.(e.pointerId);
      });
      $jogo.canvas.addEventListener('pointermove', e => {
        if(placementPointerMove(e))return;
        if (!$jogo.isAimingHold || $jogo.activeAimPointerId !== e.pointerId) return;
        if ($jogo.isMoving || $jogo.gameOver) { $jogo.clearAimPointer(); return; }
        $jogo.aimAt($jogo.getCanvasPoint(e));
      });
      $jogo.canvas.addEventListener('pointerup',e=>{if(!placementPointerEnd(e))$jogo.releaseAimPointer(e);});
      $jogo.canvas.addEventListener('pointercancel',e=>{if(!placementPointerEnd(e))$jogo.releaseAimPointer(e);});
      $jogo.canvas.addEventListener('lostpointercapture',e=>{if(!placementPointerEnd(e))$jogo.releaseAimPointer(e);});
      $jogo.canvas.addEventListener('touchstart', e => {
        if($jogo.placementMode){e.preventDefault();return;}
        if ($jogo.activeAimPointerId !== null || $jogo.isMoving || $jogo.gameOver || $jogo.stickDrag ||
            !$jogo.startScreen.classList.contains('hidden') || $jogo.turnLocked()) return;
        const p = $jogo.getCanvasPoint(e);
        e.preventDefault();
        $jogo.activeAimPointerId = 'touch';
        $jogo.touchRelAim = true;
        $jogo.lastTouchPt = p;
        $jogo.setAimingState(true);
      }, { passive: false });
      $jogo.canvas.addEventListener('touchmove', e => {
        if ($jogo.activeAimPointerId !== 'touch' || !$jogo.isAimingHold) return;
        e.preventDefault();
        $jogo.aimAt($jogo.getCanvasPoint(e));
      }, { passive: false });
      $jogo.canvas.addEventListener('touchend', () => {
        if ($jogo.activeAimPointerId === 'touch') $jogo.clearAimPointer();
      });
      $jogo.canvas.addEventListener('touchcancel', () => {
        if ($jogo.activeAimPointerId === 'touch') $jogo.clearAimPointer();
      });
}
