// Cores, criação, reposição e sorteio das bolas.
// $jogo é o contexto compartilhado (não é uma variável global do navegador).
import { jogo as $jogo } from './estado.js';
import { defaultCuePosition, findCuePosition, applyCuePosition } from './reposicao.js';

export function createCueBall() {
        const position=defaultCuePosition();
        return {
          id: 0,
          name: 'Branca',
          x: position.x,
          y: position.y,
          vx: 0, vy: 0, r: $jogo.BALL_R,
          color: '#f8fafc',
          pocketed: false,
          isCue: true,
          isPenalty: false,
          rollX: 0, rollY: 0,
        };
      }

export function respawnCueBall() {
        $jogo.cuePlacementAfterScratch=$jogo.gameMode==='par_impar';
        const position=findCuePosition();
        if(position)applyCuePosition(position.x,position.y);
        else $jogo.showToast('Não há espaço livre para a branca no D.',3200);
      }

Object.assign($jogo, { createCueBall, respawnCueBall });

export function iniciarCoresBolas() {
      $jogo.BALL_COLORS = {
        1: '#facc15', 2: '#2563eb', 3: '#dc2626', 4: '#7c3aed', 5: '#f97316',
        6: '#16a34a', 7: '#7f1d1d', 8: '#18181b', 9: '#facc15', 10: '#2563eb',
        11: '#dc2626', 12: '#7c3aed', 13: '#f97316', 14: '#16a34a', 15: '#7f1d1d',
      };
}
