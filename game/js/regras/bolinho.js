// Avaliação de turnos do Bolinho.
// $jogo é o contexto compartilhado (não é uma variável global do navegador).
import { jogo as $jogo } from '../estado.js';

export function evaluateBolinhoTurn(otherPlayer) {
          if ($jogo.scratchThisTurn) {
            $jogo.endGame(otherPlayer, `${$jogo.playerName($jogo.currentPlayer)} suicidou a bola branca e perdeu na hora!`, false);
            return;
          }
          if (!$jogo.firstHitBall) {
            $jogo.endGame(otherPlayer, $jogo.noneShotClockFoul?`${$jogo.playerName($jogo.currentPlayer)} excedeu o tempo de tacada e perdeu a partida!`:`${$jogo.playerName($jogo.currentPlayer)} errou de bola (não acertou nenhuma bola alvo) e perdeu na hora!`, false);
            return;
          }
          const remainingTargets = $jogo.balls.filter(b => !b.isCue && !b.pocketed);
          if (remainingTargets.length === 0) {
            $jogo.endGame($jogo.currentPlayer, `${$jogo.playerName($jogo.currentPlayer)} matou a última bola e venceu a partida!`, true);
            return;
          }
          if ($jogo.pocketedThisTurn.length > 0) {
            $jogo.showToast(`Boa! ${$jogo.playerName($jogo.currentPlayer)} continua jogando.`);
          } else {
            $jogo.currentPlayer = otherPlayer;
            $jogo.showToast(`Vez do ${$jogo.playerName($jogo.currentPlayer)}`);
          }
          $jogo.updateHUD();
          $jogo.scheduleBotMoveIfNeeded();
          return;
        
      }

Object.assign($jogo, { evaluateBolinhoTurn });
