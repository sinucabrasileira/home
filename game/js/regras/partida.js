// Encaminhamento da avaliação de regras conforme a modalidade.
// $jogo é o contexto compartilhado (não é uma variável global do navegador).
import { jogo as $jogo } from '../estado.js';

export function evaluateTurn() {
        const otherPlayer = $jogo.currentPlayer === 1 ? 2 : 1;
        if ($jogo.gameMode === 'bolinho') return $jogo.evaluateBolinhoTurn(otherPlayer);
        return $jogo.evaluateParImparTurn(otherPlayer);
      }

Object.assign($jogo, { evaluateTurn });
