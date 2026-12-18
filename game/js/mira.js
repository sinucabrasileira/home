// Previsão de trajetória, raios, direção da mira e arraste na mesa.
// $jogo é o contexto compartilhado (não é uma variável global do navegador).
import { jogo as $jogo } from './estado.js';

export function rayCircle(ox, oy, dx, dy, cx, cy, r) {
        const fx = ox - cx, fy = oy - cy;
        const projection = fx * dx + fy * dy;
        const c = fx * fx + fy * fy - r * r;
        const disc = projection * projection - c;
        if (disc < 0 || projection >= 0) return Infinity;
        return Math.max(0, -projection - Math.sqrt(disc));
      }

export function traceTable(ox, oy, dx, dy, r = $jogo.BALL_R, speed = 0) {
        let t = 2 * $jogo.LOGICAL_W, type = 'rail';
        for (const seg of $jogo.CUSHION_SEGMENTS) {
          const dist = (ox - seg.ax) * seg.nx + (oy - seg.ay) * seg.ny;
          const vn = dx * seg.nx + dy * seg.ny;
          if (vn < -1e-8 && dist >= r - 0.01) {
            const hit = Math.max(0, (r - dist) / vn);
            const along = (ox + dx * hit - seg.ax) * seg.tx + (oy + dy * hit - seg.ay) * seg.ty;
            if (along >= 0 && along <= seg.len && hit < t) t = hit;
          }
          t = Math.min(t, $jogo.rayCircle(ox, oy, dx, dy, seg.ax, seg.ay, r),
                          $jogo.rayCircle(ox, oy, dx, dy, seg.bx, seg.by, r));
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
            if (hit < t && Math.abs(along - p.len / 2) <= clear) { t = hit; type = 'pocket'; }
          }
        }
        return { t, type };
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
        return { x: ox + dx * bestT, y: oy + dy * bestT, hitBall, type };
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

export function getAimGuide() {
        const key = [$jogo.aimAngle, $jogo.spinX, $jogo.spinY, $jogo.cueElevation, $jogo.shotPower, ...$jogo.balls.map(b => [b.x, b.y, b.pocketed].join(','))].join('|');
        if (key === $jogo.guideKey && $jogo.guideMemo) return $jogo.guideMemo;
        if ($jogo.shotPower === 0) {
          const ideal = $jogo.castAimRay();
          $jogo.guideKey = key;
          return $jogo.guideMemo = { ...ideal, path: [{ x: ideal.x, y: ideal.y }], arrivalSpeed: 0,
            dx: Math.cos($jogo.aimAngle), dy: Math.sin($jogo.aimAngle), ideal };
        }
        let x = $jogo.cueBall.x, y = $jogo.cueBall.y, a = $jogo.aimAngle, speed = $jogo.shotSpeed(), rate = $jogo.shotCurve();
        let path = [], type = 'stop', hitBall = null, arrivalSpeed = 0;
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
            arrivalSpeed = $jogo.speedAfterDistance(speed, t);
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
            if (t <= speed) { type = kind; hitBall = hit; arrivalSpeed = speed; break; }
            speed = $jogo.nextRollSpeed(speed);
          }
          if (!path.length || path[path.length - 1].x !== x || path[path.length - 1].y !== y) path.push({ x, y });
        }
        $jogo.guideKey = key;
        return $jogo.guideMemo = { x, y, path, type, hitBall, arrivalSpeed, ideal, dx: Math.cos(a), dy: Math.sin(a) };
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
        if (!$jogo.isAimingHold || $jogo.activeAimPointerId !== e.pointerId) return;
        if ($jogo.isMoving || $jogo.gameOver) { $jogo.clearAimPointer(); return; }
        $jogo.aimAt($jogo.getCanvasPoint(e));
      });
      $jogo.canvas.addEventListener('pointerup', $jogo.releaseAimPointer);
      $jogo.canvas.addEventListener('pointercancel', $jogo.releaseAimPointer);
      $jogo.canvas.addEventListener('lostpointercapture', $jogo.releaseAimPointer);
      $jogo.canvas.addEventListener('touchstart', e => {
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
