// Velocidade, curva, disparo, colisões, atrito e simulação.
// $jogo é o contexto compartilhado (não é uma variável global do navegador).
import { jogo as $jogo } from './estado.js';
import { cueProfile } from './tacos.js';

export function nextRollSpeed(v) {
        if (v <= 0) return 0;
        const smoothFactor = v < 0.25 ? $jogo.clamp(v / 0.25, 0.18, 1) : 1;
        return Math.max(0, v - $jogo.ROLL_DECEL * smoothFactor - v * $jogo.ROLL_DRAG);
      }

export function shotSpeed(power=$jogo.shotPower) {
        const effectivePower=Math.max(.01,power*cueProfile().powerMax/100);
        const t=$jogo.clamp((effectivePower-.01)/.99,0,1);
        const base=$jogo.MIN_SHOT_SPEED+Math.pow(t,$jogo.POWER_EXPONENT)*($jogo.MAX_SHOT_SPEED-$jogo.MIN_SHOT_SPEED);
        const extra=Math.max(0,effectivePower-1)*$jogo.MAX_SHOT_SPEED;
        return (base+extra) *
          (1 - 0.28 * Math.sin($jogo.radians($jogo.cueElevation)));
      }

export function shotCurve() {
        return $jogo.spinX * cueProfile().spinGain * Math.sin($jogo.radians($jogo.cueElevation)) * (0.024 + 0.026 * (1 - Math.min(1,$jogo.shotPower*cueProfile().powerMax/100)));
      }

export function shoot(fromRemoteOrBot = false) {
        if (!fromRemoteOrBot && getComputedStyle(document.getElementById("rotateNotice")).display !== "none") return;
        if ($jogo.placementMode || $jogo.isMoving || $jogo.gameOver || $jogo.cueBall.pocketed || !$jogo.startScreen.classList.contains('hidden')) return;
        if (!fromRemoteOrBot && $jogo.turnLocked()) return;
        if ($jogo.shotPower <= 0) {
          $jogo.shotPower = 0;
          $jogo.cuePullback = 0;
          $jogo.syncPowerUI();
          $jogo.showToast('Tacada cancelada: ajuste a mira e puxe para baixo para disparar.', 2000);
          return;
        }
        if($jogo.matchType==='online' && $jogo.netRole==='guest' && !fromRemoteOrBot) {
          const packet=$jogo.shotPacket();
          $jogo.netWaiting=true;
          if($jogo.netMatchSend('shot-request',{seq:$jogo.netSeq,shot:packet})) {
            $jogo.resetPowerControl(); $jogo.clearAimPointer(); $jogo.updateHUD();
            $jogo.netTimer(15000,()=>$jogo.netLost('O anfitrião não respondeu à tacada.'));
          }
          return;
        }
        try { $jogo.ensureAudio(); } catch (e) {}
        $jogo.setAimingState(false);

        // Microvariações somente na abertura; o mesmo valor é transmitido ao adversário.
        let breakVariation = { angle:0, speed:1 };
        if ($jogo.openingShot) {
          if ($jogo.matchType === 'online' && $jogo.netRole==='guest' && fromRemoteOrBot) {
            const v = $jogo.remoteBreakVariation;
            if (v) breakVariation = { angle:$jogo.clamp(Number(v.angle)||0,-.025,.025), speed:$jogo.clamp(Number(v.speed)||1,.96,1.04) };
          } else if (!(fromRemoteOrBot && $jogo.matchType==='bot' && $jogo.currentPlayer===2 &&
                       $jogo.gameMode==='bolinho' && $jogo.botLevel>1)) {
            // A defesa de saída é calibrada. Não sorteia um desvio que
            // destruiria o fino ou a parada atrás do bico. O estouro
            // iniciante, jogadores humanos e Par ou Ímpar continuam aleatórios.
            breakVariation = { angle:(Math.random()-0.5)*.05, speed:1+(Math.random()-0.5)*.08 };
          }
        }
        $jogo.openingShot = false;
        $jogo.cuePlacementAfterScratch=false;
        $jogo.remoteBreakVariation = null;

        if($jogo.matchType==='online' && $jogo.netRole==='host') {
          $jogo.netSeq++;
          if(!$jogo.netMatchSend('shot-start',{seq:$jogo.netSeq,shot:$jogo.shotPacket(),variation:breakVariation})) return;
        }

        const speed = $jogo.shotSpeed() * breakVariation.speed;
        $jogo.curveRate = $jogo.shotCurve();
        // Spin ativo da branca: independente do seletor, que volta ao centro.
        const profile=cueProfile();
        $jogo.cueBall.sideSpin = $jogo.spinX * speed * profile.spinGain;
        $jogo.cueBall.sideGrip=profile.railGrip;
        const angle = $jogo.aimAngle + breakVariation.angle;
        $jogo.cueBall.vx = Math.cos(angle) * speed;
        $jogo.cueBall.vy = Math.sin(angle) * speed;
        // A rotação horizontal da branca é guardada em unidades de
        // velocidade equivalente de rolamento (R * omega).
        // O seletor tem Y positivo para baixo: puxadinha = giro negativo.
        const rollSpeed = -$jogo.spinY * speed * 2.05 * profile.spinGain;
        $jogo.cueBall.rollEffectActive = Math.abs($jogo.spinY) > 1e-5;
        $jogo.cueBall.rollEffectX = rollSpeed * Math.cos(angle);
        $jogo.cueBall.rollEffectY = rollSpeed * Math.sin(angle);
        $jogo.firstHitBall = null;
        $jogo.hitRailBeforeFirstBall = false;
        $jogo.pocketedThisTurn = [];
        $jogo.scratchThisTurn = false;
        $jogo.isMoving = true;
        $jogo.cueStrikeAnim = 1;
        $jogo.playSound('cue', Math.max(0.12, $jogo.shotPower));
        $jogo.resetShotModifiersAfterShot();
        $jogo.shotPower = 0;
        $jogo.cuePullback = 0;
        $jogo.syncPowerUI();
        $jogo.updateHUD();
      }

// Modelo compartilhado com a mira: restituição normal e atrito tangencial.
export function railBounce(vx, vy, nx, ny, jaw, sideSpin = 0, grip=1) {
        const vn = vx * nx + vy * ny;
        if (vn >= 0) return { vx, vy, sideSpin, impact:0 };
        const impact = -vn;
        const restitution = jaw
          ? 0.48 + 0.19 * $jogo.clamp(impact / 16, 0, 1)
          : 0.76 + 0.08 * $jogo.clamp(impact / 18, 0, 1);
        vx -= (1 + restitution) * vn * nx;
        vy -= (1 + restitution) * vn * ny;
        const tx = -ny, ty = nx, vt = vx * tx + vy * ty;
        const loss = Math.min(Math.abs(vt) * (jaw ? 0.17 : 0.06), impact * (jaw ? 0.14 : 0.035));
        vx -= Math.sign(vt) * loss * tx;
        vy -= Math.sign(vt) * loss * ty;
        // O giro altera a componente paralela à tabela; o impulso
        // é limitado pelo impacto normal e consome parte da rotação.
        const limit = impact * (jaw ? 0.18 : 0.34) * grip;
        const kick = $jogo.clamp(sideSpin * 0.43, -limit, limit);
        vx -= kick * tx; vy -= kick * ty;
        sideSpin = (sideSpin - kick) * (jaw ? 0.65 : 0.79);
        return { vx, vy, sideSpin, impact };
      }

export function decaySideSpin(spin) { return Math.abs(spin) < 0.001 ? 0 : spin * 0.994; }

export function resolveSegmentCollision(ball, seg) {
        const r = ball.r;
        if (ball.x < seg.minX - r || ball.x > seg.maxX + r || ball.y < seg.minY - r || ball.y > seg.maxY + r) return;
        const along = (ball.x - seg.ax) * seg.tx + (ball.y - seg.ay) * seg.ty;
        const t = Math.max(0, Math.min(seg.len, along));
        const dx = ball.x - (seg.ax + seg.tx * t);
        const dy = ball.y - (seg.ay + seg.ty * t);
        const ds = dx * dx + dy * dy;
        if (ds >= r * r) return;
        const dist = Math.sqrt(ds);
        let nx, ny, overlap;
        if (along > 0 && along < seg.len) {
          nx = seg.nx; ny = seg.ny;
          overlap = r - (dx * nx + dy * ny);
        } else if (dist > 1e-7) {
          nx = dx / dist; ny = dy / dist;
          overlap = r - dist;
        } else {
          nx = seg.nx; ny = seg.ny; overlap = r;
        }
        ball.x += nx * (overlap + 0.001);
        ball.y += ny * (overlap + 0.001);
        const vn = ball.vx * nx + ball.vy * ny;
        if (vn >= 0) return;
        if (ball.isCue && !$jogo.firstHitBall) $jogo.hitRailBeforeFirstBall = true;
        const rebound = railBounce(ball.vx, ball.vy, nx, ny, seg.jaw, ball.isCue ? (ball.sideSpin || 0) : 0, ball.isCue ? (ball.sideGrip || 1) : 1);
        ball.vx = rebound.vx; ball.vy = rebound.vy;
        const impact = rebound.impact;
        if (ball.isCue) {
          ball.sideSpin = rebound.sideSpin;
          $jogo.curveRate *= 0.20;
        }
        if (impact > 0.27 && !ball.railSoundPlayed) {
          $jogo.playSound('rail', Math.min(1, impact / 12));
          ball.railSoundPlayed = true;
        }
      }

export function pocketDropDepth(p, speed, tangential) {
        return p.lip - 3 - Math.min(p.lip - 4, speed * 0.23 + Math.abs(tangential) * 0.24);
      }

export function pocketHalfClearance(p, depth, r) {
        return Math.max(0, p.len / 2 - r + ($jogo.tableDifficulty === "mole" ? 4 + Math.max(0, depth) * 0.36 : 0));
      }

export function pocketAtPosition(b, p) {
        const dx = b.x - p.ax, dy = b.y - p.ay;
        const across = dx * p.tx + dy * p.ty, inward = dx * p.nx + dy * p.ny;
        if (inward > p.lip || inward < -b.r * 2.5 || across < 0 || across > p.len) return false;
        if (inward <= 0) return $jogo.tableDifficulty === "mole" || Math.abs(across-p.len/2)<=$jogo.pocketHalfClearance(p,0,b.r);
        const side = b.vx * p.tx + b.vy * p.ty, out = -(b.vx * p.nx + b.vy * p.ny);
        const speed = Math.hypot(b.vx, b.vy);
        if (Math.abs(across - p.len / 2) > $jogo.pocketHalfClearance(p, inward, b.r)) return false;
        const depth = $jogo.pocketDropDepth(p, speed, side);
        return inward <= depth && (out > 0.015 || speed <= $jogo.STOP_SPEED * 2);
      }

export function commitPocket(b, p) {
        const speed = Math.hypot(b.vx, b.vy);
        b.fall = { age:0, duration:$jogo.clamp(13 - speed * 0.21, 8, 13),
          fromX:b.x, fromY:b.y, toX:p.centerX - p.nx * 3, toY:p.centerY - p.ny * 3 };
        b.pocketed = true;
        b.pocketStep = $jogo.physicsStepCounter;
        b.vx = b.vy = 0;
        $jogo.playSound('pocket');
        if (b.isCue) $jogo.scratchThisTurn = true;
        else {
          $jogo.pocketedThisTurn.push(b);
        }
      }

export function atPocket(b) {
        for (const p of $jogo.POCKETS) {
          if ($jogo.pocketAtPosition(b, p)) { $jogo.commitPocket(b, p); return true; }
        }
        return false;
      }

export function keepOnTable(b, fallback) {
        for (let pass = 0; pass < 2; pass++)
          for (const seg of $jogo.CUSHION_SEGMENTS) $jogo.resolveSegmentCollision(b, seg);
        if ($jogo.atPocket(b)) return;
        if (b.x < $jogo.pt(36,0).x || b.x > $jogo.pt(565,0).x ||
            b.y < $jogo.pt(0,33).y || b.y > $jogo.pt(0,325).y) {
          b.x = fallback.x; b.y = fallback.y;
          b.vx *= -0.55; b.vy *= -0.55;
        }
      }

// Detecta um contato entre duas posições consecutivas (colisão contínua).
// Usado apenas como resgate do primeiro contato da branca, quando a
// amostragem normal não encontra uma aproximação válida.
export function sweptCueContact(a0, b0, a, b, radius) {
        if (!a0 || !b0) return null;
        const rx = b0.x - a0.x, ry = b0.y - a0.y;
        const mx = (b.x - b0.x) - (a.x - a0.x);
        const my = (b.y - b0.y) - (a.y - a0.y);
        const aa = mx * mx + my * my;
        const bb = rx * mx + ry * my;
        const cc = rx * rx + ry * ry - radius * radius;
        // Não reprocessa bolas já sobrepostas nem se afastando.
        if (aa < 1e-16 || bb >= 0 || cc < -1e-7) return null;
        const disc = bb * bb - aa * cc;
        if (disc <= 0) return null;
        const t = Math.max(0, (-bb - Math.sqrt(disc)) / aa);
        if (t > 1) return null;
        const x = rx + mx * t, y = ry + my * t;
        const length = Math.hypot(x, y);
        if (length <= 0) return null;
        return { t, nx: x / length, ny: y / length };
      }

// Atrito entre a branca e o pano. Antes do primeiro contato, o
// rolamento se aproxima da velocidade de translação sem mudar a
// curva de força já calibrada. Depois do contato, o pano converte a
// rotação residual em movimento de avanço/recuo (esfera I = 2/5 mR²).
export function advanceCueRoll(ball, dt, coupled) {
        if (!ball.rollEffectActive || ball.pocketed) return;
        const sx = ball.rollEffectX - ball.vx, sy = ball.rollEffectY - ball.vy;
        const slip = Math.hypot(sx, sy);
        if (slip < 1e-8) return;
        if (!coupled) {
          // O giro contrário desaparece progressivamente em tacadas longas.
          const k = Math.min(1, 0.78 * dt / slip);
          ball.rollEffectX -= sx * k;
          ball.rollEffectY -= sy * k;
        } else {
          // Impulso de atrito limitado: a translação muda na direção
          // do giro, e o giro perde energia simultaneamente.
          const k = Math.min(1 / 3.5, 0.35 * dt / slip);
          const dvx = sx * k, dvy = sy * k;
          ball.vx += dvx; ball.vy += dvy;
          ball.rollEffectX -= 2.5 * dvx;
          ball.rollEffectY -= 2.5 * dvy;
        }
      }

// Rotação exclusivamente visual das bolas numeradas. Composição por
// subpasso evita saltos de orientação quando há mudanças de direção.
// O quaternion acompanha a bola nas cópias de estado do multiplayer.
export function advanceBallVisualRotation(b, dx, dy) {
  if(b.isCue)return;
  const distance=Math.hypot(dx,dy);
  if(distance<1e-8)return;
  const angle=distance/b.r;
  const c=Math.cos(angle*.5),k=Math.sin(angle*.5)/distance;
  const ax=-dy*k,ay=dx*k;
  const q=b.visualRoll;
  const [w,x,y,z]=Array.isArray(q)&&q.length===4&&q.every(Number.isFinite)?q:[1,0,0,0];
  const next=[c*w-ax*x-ay*y,c*x+ax*w+ay*z,c*y+ay*w-ax*z,c*z+ax*y-ay*x];
  const len=Math.hypot(...next);
  b.visualRoll=len>1e-8?next.map(v=>v/len):[1,0,0,0];
}

export function stepPhysics(simulation=false) {
        if (!$jogo.isMoving) return;
        $jogo.physicsStepCounter++;
        const maxSpeed = Math.max(0, ...$jogo.balls.filter(b => !b.pocketed).map(b => Math.hypot(b.vx, b.vy)));
        const subSteps = Math.max(8, Math.ceil(maxSpeed / ($jogo.BALL_R * 0.13)));
        let anyMoving = false;
        for (const b of $jogo.balls) {
          b.railSoundPlayed = false; b.ballSoundPlayed = false;
          if (b.fall) {
            b.fall.age++;
            if (b.fall.age >= b.fall.duration) b.fall = null;
            else anyMoving = true;
          }
        }
        if (!$jogo.cueBall.pocketed) $jogo.cueBall.sideSpin = decaySideSpin($jogo.cueBall.sideSpin || 0);
        if (!$jogo.cueBall.pocketed && Math.abs($jogo.curveRate) > 0.00005) {
          const c = Math.cos($jogo.curveRate), sn = Math.sin($jogo.curveRate);
          const vx = $jogo.cueBall.vx, vy = $jogo.cueBall.vy;
          $jogo.cueBall.vx = vx * c - vy * sn;
          $jogo.cueBall.vy = vx * sn + vy * c;
          $jogo.curveRate *= $jogo.CURVE_DECAY;
        }

        for (let s = 0; s < subSteps; s++) {
          advanceCueRoll($jogo.cueBall, 1 / subSteps, Boolean($jogo.firstHitBall));
          const previous = new Map();
          for (const b of $jogo.balls) {
            if (b.pocketed) continue;
            const old = { x: b.x, y: b.y };
            previous.set(b, old);
            const stepDx = b.vx / subSteps;
            const stepDy = b.vy / subSteps;
            b.x += stepDx;
            b.y += stepDy;
            b.rollX = (b.rollX || 0) + stepDx / b.r;
            b.rollY = (b.rollY || 0) + stepDy / b.r;
            $jogo.keepOnTable(b, old);
          }

          for (let i = 0; i < $jogo.balls.length; i++) {
            const a = $jogo.balls[i];
            if (a.pocketed) continue;
            for (let j = i + 1; j < $jogo.balls.length; j++) {
              const b = $jogo.balls[j];
              if (b.pocketed) continue;
              const dx = b.x - a.x, dy = b.y - a.y;
              const minDist = a.r + b.r;
              const ds = dx * dx + dy * dy;
              const overlaps = ds > 0 && ds < minDist * minDist;
              const dist = Math.sqrt(ds);
              let nx = dist > 0 ? dx / dist : 0;
              let ny = dist > 0 ? dy / dist : 0;
              const dvx = b.vx - a.vx, dvy = b.vy - a.vy;
              let velAlongNormal = dvx * nx + dvy * ny;
              let swept = null;
              if (!$jogo.firstHitBall && (a.isCue || b.isCue) &&
                  (!overlaps || velAlongNormal >= 0)) {
                const hit = sweptCueContact(previous.get(a), previous.get(b), a, b, minDist);
                if (hit && dvx * hit.nx + dvy * hit.ny < 0) {
                  swept = hit;
                  nx = hit.nx; ny = hit.ny;
                  velAlongNormal = dvx * nx + dvy * ny;
                }
              }
              if (overlaps || swept) {
                if (!swept) {
                  const overlap = (minDist - dist) / 2;
                  a.x -= nx * overlap; a.y -= ny * overlap;
                  b.x += nx * overlap; b.y += ny * overlap;
                }
                if (velAlongNormal < 0) {
                  const oldAVx = a.vx, oldAVy = a.vy, oldBVx = b.vx, oldBVy = b.vy;
                  const restitution = 0.94;
                  const impulse = (-(1 + restitution) * velAlongNormal) / 2;
                  a.vx -= impulse * nx; a.vy -= impulse * ny;
                  b.vx += impulse * nx; b.vy += impulse * ny;

                  const firstCueContact = !$jogo.firstHitBall && (a.isCue || b.isCue);
                  if (firstCueContact) $jogo.firstHitBall = a.isCue ? b : a;

                  // O choque muda a velocidade de translação, não zera
                  // a rotação vertical armazenada. O pano fará a seguida
                  // ou puxadinha nos próximos subpassos.
                  if (firstCueContact) $jogo.curveRate = 0;

                  // A energia é aplicada no ponto de impacto, não depois de
                  // a branca já ter passado. Corrige apenas o resto do subpasso.
                  if (swept) {
                    const remaining = (1 - swept.t) / subSteps;
                    a.x += (a.vx - oldAVx) * remaining;
                    a.y += (a.vy - oldAVy) * remaining;
                    b.x += (b.vx - oldBVx) * remaining;
                    b.y += (b.vy - oldBVy) * remaining;
                  }

                  if (Math.abs(impulse) > 0.25 && !a.ballSoundPlayed && !b.ballSoundPlayed) {
                    $jogo.playSound('ball', Math.min(1, Math.abs(impulse) / 10));
                    a.ballSoundPlayed = b.ballSoundPlayed = true;
                  }
                }
              }
            }
          }
          for (const b of $jogo.balls) {
            const old=previous.get(b);
            if(!old)continue;
            if(!b.pocketed)$jogo.keepOnTable(b,old);
            if(!simulation)advanceBallVisualRotation(b,b.x-old.x,b.y-old.y);
          }
        }

        for (const b of $jogo.balls) {
          if (b.pocketed) { if (b.fall) anyMoving = true; continue; }
          const speed = Math.hypot(b.vx, b.vy), next = $jogo.nextRollSpeed(speed);
          const activeRoll = b.isCue && b.rollEffectActive;
          const coupled = activeRoll && Boolean($jogo.firstHitBall);
          const rolling = activeRoll && Math.hypot(b.rollEffectX-b.vx,b.rollEffectY-b.vy)<0.04;
          if (next < $jogo.STOP_SPEED) {
            b.vx = b.vy = 0;
            // Não encerrar a tacada enquanto a branca está quase parada
            // mas ainda tem giro suficiente para voltar.
            if (coupled && !rolling && Math.hypot(b.rollEffectX,b.rollEffectY)>0.04) anyMoving = true;
            else if (activeRoll) b.rollEffectX = b.rollEffectY = 0;
            if ($jogo.atPocket(b)) anyMoving = true;
          } else {
            b.vx *= next / speed; b.vy *= next / speed;
            if (rolling) { b.rollEffectX=b.vx; b.rollEffectY=b.vy; }
            anyMoving = true;
          }
        }

        if (!anyMoving) {
          $jogo.isMoving = false;
          $jogo.cueBall.sideSpin = 0;
          $jogo.cueBall.sideGrip=1;
          $jogo.cueBall.rollEffectActive = false;
          $jogo.cueBall.rollEffectX = $jogo.cueBall.rollEffectY = 0;
          $jogo.curveRate = 0;
          if(simulation)return; // Previsão do bot: nunca avaliar regras ou alterar placar.
          if($jogo.matchType==='online' && $jogo.netRole==='guest') {
            // A simulação local serve à animação; somente o anfitrião decide regras e resultado.
            $jogo.updateHUD();
          } else {
            $jogo.evaluateTurn();
            if($jogo.matchType==='online' && $jogo.netRole==='host') $jogo.netMatchSend('state',{seq:$jogo.netSeq,state:$jogo.onlineSnapshot()});
          }
        }
      }

Object.assign($jogo, { nextRollSpeed, shotSpeed, shotCurve, shoot, resolveSegmentCollision, pocketDropDepth, pocketHalfClearance, pocketAtPosition, commitPocket, atPocket, keepOnTable, stepPhysics });

export function iniciarContadorFisica() {
      $jogo.physicsStepCounter = 0;
}
