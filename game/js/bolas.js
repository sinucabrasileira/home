// Cores, criação, reposição e sorteio das bolas.
// $jogo é o contexto compartilhado (não é uma variável global do navegador).
import { jogo as $jogo } from './estado.js';

export function createCueBall() {
        return {
          id: 0,
          name: 'Branca',
          x: $jogo.PLAY_X + $jogo.PLAY_W * 0.28,
          y: $jogo.PLAY_Y + $jogo.PLAY_H * 0.5,
          vx: 0, vy: 0, r: $jogo.BALL_R,
          color: '#f8fafc',
          pocketed: false,
          isCue: true,
          isPenalty: false,
          rollX: 0, rollY: 0,
        };
      }

export function respawnCueBall() {
        $jogo.cueBall.x = $jogo.PLAY_X + $jogo.PLAY_W * 0.28;
        $jogo.cueBall.y = $jogo.PLAY_Y + $jogo.PLAY_H * 0.5;
        $jogo.cueBall.vx = 0;
        $jogo.cueBall.vy = 0;
        $jogo.cueBall.pocketed = false;
        $jogo.cueBall.fall = null;
        for (let step = 0; step < 30; step++) {
          const hit = $jogo.balls.some(b => !b.isCue && !b.pocketed && Math.hypot(b.x - $jogo.cueBall.x, b.y - $jogo.cueBall.y) < $jogo.BALL_R * 2.2);
          if (!hit) break;
          $jogo.cueBall.y = $jogo.PLAY_Y + $jogo.PLAY_H * 0.5 + (step % 2 === 0 ? 1 : -1) * Math.ceil(step / 2) * ($jogo.BALL_R * 1.4);
          $jogo.cueBall.y = $jogo.clamp($jogo.cueBall.y, $jogo.PLAY_Y + $jogo.BALL_R * 2, $jogo.PLAY_Y + $jogo.PLAY_H - $jogo.BALL_R * 2);
        }
      }

Object.assign($jogo, { createCueBall, respawnCueBall });

export function iniciarCoresBolas() {
      $jogo.BALL_COLORS = {
        1: '#facc15', 2: '#2563eb', 3: '#dc2626', 4: '#7c3aed', 5: '#f97316',
        6: '#16a34a', 7: '#7f1d1d', 8: '#18181b', 9: '#facc15', 10: '#2563eb',
        11: '#dc2626', 12: '#7c3aed', 13: '#f97316', 14: '#16a34a', 15: '#7f1d1d',
      };
}
