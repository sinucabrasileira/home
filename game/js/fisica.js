// Velocidade, curva, disparo, colisões, atrito e simulação.
// $jogo é o contexto compartilhado (não é uma variável global do navegador).
import { jogo as $jogo } from './estado.js';

export function nextRollSpeed(v) {
        if (v <= 0) return 0;
        const smoothFactor = v < 0.25 ? $jogo.clamp(v / 0.25, 0.18, 1) : 1;
        return Math.max(0, v - $jogo.ROLL_DECEL * smoothFactor - v * $jogo.ROLL_DRAG);
      }

export function shotSpeed() {
        const effectivePower = Math.max(0.01, $jogo.shotPower);
        const t = $jogo.clamp((effectivePower - 0.01) / 0.99, 0, 1);
        return ($jogo.MIN_SHOT_SPEED + Math.pow(t, $jogo.POWER_EXPONENT) *
          ($jogo.MAX_SHOT_SPEED - $jogo.MIN_SHOT_SPEED)) *
          (1 - 0.28 * Math.sin($jogo.radians($jogo.cueElevation)));
      }

export function shotCurve() {
        return $jogo.spinX * Math.sin($jogo.radians($jogo.cueElevation)) * (0.024 + 0.026 * (1 - $jogo.shotPower));
      }

export function shoot(fromRemoteOrBot = false) {
        if (!fromRemoteOrBot && getComputedStyle(document.getElementById("rotateNotice")).display !== "none") return;
        if ($jogo.isMoving || $jogo.gameOver || $jogo.cueBall.pocketed || !$jogo.startScreen.classList.contains('hidden')) return;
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
          } else {
            breakVariation = { angle:(Math.random()-0.5)*.05, speed:1+(Math.random()-0.5)*.08 };
          }
        }
        $jogo.openingShot = false;
        $jogo.remoteBreakVariation = null;

        if($jogo.matchType==='online' && $jogo.netRole==='host') {
          $jogo.netSeq++;
          if(!$jogo.netMatchSend('shot-start',{seq:$jogo.netSeq,shot:$jogo.shotPacket(),variation:breakVariation})) return;
        }

        const speed = $jogo.shotSpeed() * breakVariation.speed;
        $jogo.curveRate = $jogo.shotCurve();
        $jogo.cueBall.vx = Math.cos($jogo.aimAngle + breakVariation.angle) * speed;
        $jogo.cueBall.vy = Math.sin($jogo.aimAngle + breakVariation.angle) * speed;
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
        const impact = -vn;
        const restitution = seg.jaw
          ? 0.48 + 0.19 * $jogo.clamp(impact / 16, 0, 1)
          : 0.76 + 0.08 * $jogo.clamp(impact / 18, 0, 1);
        ball.vx -= (1 + restitution) * vn * nx;
        ball.vy -= (1 + restitution) * vn * ny;
        const tx = -ny, ty = nx, vt = ball.vx * tx + ball.vy * ty;
        const loss = Math.min(Math.abs(vt) * (seg.jaw ? 0.17 : 0.06), impact * (seg.jaw ? 0.14 : 0.035));
        ball.vx -= Math.sign(vt) * loss * tx;
        ball.vy -= Math.sign(vt) * loss * ty;
        if (ball.isCue) $jogo.curveRate *= 0.20;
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

export function stepPhysics() {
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
        if (!$jogo.cueBall.pocketed && Math.abs($jogo.curveRate) > 0.00005) {
          const c = Math.cos($jogo.curveRate), sn = Math.sin($jogo.curveRate);
          const vx = $jogo.cueBall.vx, vy = $jogo.cueBall.vy;
          $jogo.cueBall.vx = vx * c - vy * sn;
          $jogo.cueBall.vy = vx * sn + vy * c;
          $jogo.curveRate *= $jogo.CURVE_DECAY;
        }

        for (let s = 0; s < subSteps; s++) {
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
              if (ds > 0 && ds < minDist * minDist) {
                const dist = Math.sqrt(ds);
                const nx = dx / dist, ny = dy / dist;
                const overlap = (minDist - dist) / 2;
                a.x -= nx * overlap; a.y -= ny * overlap;
                b.x += nx * overlap; b.y += ny * overlap;

                const dvx = b.vx - a.vx, dvy = b.vy - a.vy;
                const velAlongNormal = dvx * nx + dvy * ny;
                if (velAlongNormal < 0) {
                  const restitution = 0.94;
                  const impulse = (-(1 + restitution) * velAlongNormal) / 2;
                  a.vx -= impulse * nx; a.vy -= impulse * ny;
                  b.vx += impulse * nx; b.vy += impulse * ny;

                  const firstCueContact = !$jogo.firstHitBall && (a.isCue || b.isCue);
                  if (firstCueContact) $jogo.firstHitBall = a.isCue ? b : a;

                  if (firstCueContact) {
                    $jogo.curveRate = 0;
                    const c = a.isCue ? a : b;
                    const dirX = Math.cos($jogo.aimAngle), dirY = Math.sin($jogo.aimAngle);
                    const perpX = -dirY, perpY = dirX;
                    c.vx += (dirX * (-$jogo.spinY) * 1.4 + perpX * $jogo.spinX * 1.2) * Math.abs(impulse) * 0.25;
                    c.vy += (dirY * (-$jogo.spinY) * 1.4 + perpY * $jogo.spinX * 1.2) * Math.abs(impulse) * 0.25;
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
            if (!b.pocketed && previous.has(b)) $jogo.keepOnTable(b, previous.get(b));
          }
        }

        for (const b of $jogo.balls) {
          if (b.pocketed) { if (b.fall) anyMoving = true; continue; }
          const speed = Math.hypot(b.vx, b.vy), next = $jogo.nextRollSpeed(speed);
          if (next < $jogo.STOP_SPEED) {
            b.vx = b.vy = 0;
            if ($jogo.atPocket(b)) anyMoving = true;
          } else {
            b.vx *= next / speed; b.vy *= next / speed;
            anyMoving = true;
          }
        }

        if (!anyMoving) {
          $jogo.isMoving = false;
          $jogo.curveRate = 0;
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
