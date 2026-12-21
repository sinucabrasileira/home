// Definição de paridade, castigos e regras do Par ou Ímpar.
// $jogo é o contexto compartilhado (não é uma variável global do navegador).
import { jogo as $jogo } from '../estado.js';

export function matchesParity(ball, parity) {
        if (!parity || ball.isCue || ball.isPenalty) return false;
        return parity === 'even' ? ball.id % 2 === 0 : ball.id % 2 === 1;
      }

export function getRemainingGroupBalls(player) {
        const parity = $jogo.playerParity[player];
        if (!parity) return [];
        return $jogo.balls.filter(b => !b.isCue && !b.isPenalty && !b.pocketed && $jogo.matchesParity(b, parity));
      }

export function removeLowestOpponentBalls(opponent, count) {
        const candidates = $jogo.balls
          .filter(b => !b.isCue && !b.isPenalty && !b.pocketed && $jogo.matchesParity(b, $jogo.playerParity[opponent]))
          .sort((a, b) => a.id - b.id);

        const removed = [];
        for (let i = 0; i < count && i < candidates.length; i++) {
          candidates[i].pocketed = true;
          candidates[i].vx = 0;
          candidates[i].vy = 0;
          removed.push(candidates[i].id);
        }
        if (removed.length > 0) $jogo.playSound('pocket');
        return removed;
      }

// A Bola 1 é compartilhada. A vitória pertence ao autor da tacada
// legal, jamais ao primeiro jogador encontrado sem bolas do grupo.
export function checkParImparWin(shooter, penaltyCount = 0) {
        if (![1, 2].includes(shooter) ||
            !$jogo.pocketedThisTurn.some(b => b.isPenalty) ||
            !$jogo.penaltyBall?.pocketed || penaltyCount !== 0) return false;
        const parity = $jogo.playerParity[shooter];
        if (!parity || $jogo.getRemainingGroupBalls(shooter).length !== 0) return false;
        $jogo.endGame(
          shooter,
          `${$jogo.playerName(shooter)} (${parity === 'even' ? 'Pares' : 'Ímpares'}) encaçapou todas as suas bolas e a Bola 1 para vencer!`,
          true
        );
        return true;
      }

export function resolveOpenParity(numberedPocketed, penaltyPocketed) {
        // Na mesa aberta, suicidar a branca não impede a definição de
        // um único grupo encaçapado. O castigo é aplicado após a definição.
        if ($jogo.playerParity[1] || $jogo.playerParity[2] ||
            !$jogo.firstHitBall || $jogo.firstHitBall.isPenalty || penaltyPocketed) return null;
        const hasEven = numberedPocketed.some(b => b.id % 2 === 0);
        const hasOdd = numberedPocketed.some(b => b.id % 2 !== 0);
        if (!hasEven && !hasOdd) return null;
        if (hasEven && hasOdd) return 'mixed';

        const parity = hasEven ? 'even' : 'odd';
        const otherPlayer = $jogo.currentPlayer === 1 ? 2 : 1;
        $jogo.playerParity[$jogo.currentPlayer] = parity;
        $jogo.playerParity[otherPlayer] = parity === 'even' ? 'odd' : 'even';
        return parity;
      }

export function evaluateParImparTurn(otherPlayer) {
        if ($jogo.scratchThisTurn) $jogo.respawnCueBall();

        // Guarda o estado original: não havia grupo adversário no início desta jogada.
        const wasOpen = !$jogo.playerParity[1] && !$jogo.playerParity[2];
        const numberedPocketed = $jogo.pocketedThisTurn.filter(b => !b.isCue && !b.isPenalty);
        const penaltyPocketed = $jogo.pocketedThisTurn.some(b => b.isPenalty);
        const definition = wasOpen ? $jogo.resolveOpenParity(numberedPocketed, penaltyPocketed) : null;

        const myParity = $jogo.playerParity[$jogo.currentPlayer];
        const oppParity = $jogo.playerParity[otherPlayer];
        const myGroupLeftBeforePenalty = $jogo.getRemainingGroupBalls($jogo.currentPlayer).length;
        const canShootPenaltyBall = Boolean(myParity && myGroupLeftBeforePenalty === 0);

        if (penaltyPocketed && !canShootPenaltyBall) {
          $jogo.endGame(
            otherPlayer,
            `${$jogo.playerName($jogo.currentPlayer)} matou a Bola 1 (castigo) antes de chegar nela e perdeu o jogo!`,
            false
          );
          return;
        }

        let penaltyCount = 0;
        let penaltyMsg = '';

        if ($jogo.scratchThisTurn) {
          penaltyCount = Math.max(penaltyCount, 1);
          const groupMsg = definition === 'even' || definition === 'odd'
            ? `${$jogo.playerName($jogo.currentPlayer)} é ${definition === 'even' ? 'PAR' : 'ÍMPAR'}. `
            : '';
          penaltyMsg = `${groupMsg}Branca na caçapa! Castigo: sai 1 bola menor do J${otherPlayer}.`;
        }

        if (!$jogo.firstHitBall) {
          penaltyCount = Math.max(penaltyCount, 1);
          penaltyMsg = $jogo.noneShotClockFoul?`Tempo de tacada esgotado! Castigo: sai 1 bola menor do J${otherPlayer}.`:`Cegou de bola (errou)! Castigo: sai 1 bola menor do J${otherPlayer}.`;
        } else if ($jogo.firstHitBall.isPenalty && !canShootPenaltyBall) {
          if ($jogo.hitRailBeforeFirstBall) {
            penaltyCount = Math.max(penaltyCount, 1);
            penaltyMsg = `Tabela e depois Bola 1 (castigo)! Castigo: sai 1 bola menor do J${otherPlayer}.`;
          } else {
            penaltyCount = Math.max(penaltyCount, 2);
            penaltyMsg = `Direto na Bola 1 (castigo)! Castigo: saem 2 bolas menores do J${otherPlayer}.`;
          }
        } else if (!wasOpen && myParity) {
          const hitOwnBall = $jogo.matchesParity($jogo.firstHitBall, myParity);
          const hitOpponentBall = $jogo.matchesParity($jogo.firstHitBall, oppParity);

          if (hitOpponentBall) {
            if ($jogo.hitRailBeforeFirstBall) {
              penaltyCount = Math.max(penaltyCount, 1);
              penaltyMsg = `Pegou na tabela e depois no adversário! Castigo: sai 1 bola menor do J${otherPlayer}.`;
            } else {
              penaltyCount = Math.max(penaltyCount, 2);
              penaltyMsg = `Jogou direto na bola do adversário! Castigo: saem 2 bolas menores do J${otherPlayer}.`;
            }
          } else if (hitOwnBall) {
            const pocketedOpponentBalls = numberedPocketed.filter(b => $jogo.matchesParity(b, oppParity));
            if (pocketedOpponentBalls.length > 0) {
              penaltyCount = Math.max(penaltyCount, 1);
              penaltyMsg = `Jogou na sua bola e matou bola do adversário! Sai 1 bola menor do J${otherPlayer}.`;
            }
          }
        }

        // Resolve o encaçape real do castigo antes de retirar bolas como
        // punição. Uma Bola 1 encaçapada com falta não pode dar vitória
        // ao autor da tacada nem deixar a mesa sem a bola final.
        if (penaltyPocketed) {
          if ($jogo.checkParImparWin($jogo.currentPlayer, penaltyCount)) return;
          $jogo.endGame(
            otherPlayer,
            `${$jogo.playerName($jogo.currentPlayer)} encaçapou a Bola 1 (castigo) com falta e perdeu o jogo!`,
            false
          );
          return;
        }

        if (penaltyCount > 0 && oppParity) {
          const removedIds = $jogo.removeLowestOpponentBalls(otherPlayer, penaltyCount);

          // Os castigos retiram primeiro as bolas do grupo. Se ainda
          // sobra um castigo quando o beneficiado já está na Bola 1,
          // retire também a Bola 1 e dê a vitória a ele imediatamente.
          // Não use checkParImparWin aqui: se os dois estiverem na Bola 1,
          // o vencedor precisa ser quem recebeu o castigo, não o J1.
          if (removedIds.length < penaltyCount &&
              $jogo.getRemainingGroupBalls(otherPlayer).length === 0 &&
              $jogo.penaltyBall) {
            const finalBall = $jogo.penaltyBall;
            if (!finalBall.pocketed) $jogo.playSound('pocket');
            finalBall.pocketed = true;
            finalBall.vx = finalBall.vy = 0;
            finalBall.fall = null;
            $jogo.endGame(
              otherPlayer,
              `${$jogo.playerName($jogo.currentPlayer)} cometeu uma falta. ${penaltyMsg.split('!')[0]}. O castigo retirou a Bola 1 de ${$jogo.playerName(otherPlayer)}, que venceu a partida!`,
              false
            );
            return;
          }

          if (removedIds.length > 0) {
            $jogo.showToast(`${penaltyMsg} (Bola${removedIds.length > 1 ? 's' : ''} ${removedIds.join(', ')} removida${removedIds.length > 1 ? 's' : ''})`, 3600);
          } else {
            $jogo.showToast(penaltyMsg, 3200);
          }
        } else if (penaltyMsg) {
          $jogo.showToast(wasOpen
            ? penaltyMsg.split('!')[0] + '! Mesa a definir; vez do J' + otherPlayer + '.'
            : penaltyMsg, 3000);
        }

        const myGroupLeftAfter = $jogo.getRemainingGroupBalls($jogo.currentPlayer).length;
        const scoredOwn = Boolean(myParity && numberedPocketed.some(b => $jogo.matchesParity(b, myParity)));
        // A transição para a Bola 1 só dá continuidade se a última bola
        // do grupo foi de fato encaçapada nesta tacada. Quem já chegou
        // na Bola 1 e errou deve passar a vez, como em qualquer tacada.
        if (scoredOwn && myGroupLeftAfter === 0 && $jogo.penaltyBall && !$jogo.penaltyBall.pocketed && penaltyCount === 0) {
          $jogo.showToast(`${$jogo.playerName($jogo.currentPlayer)} eliminou suas 7 bolas! Agora encaçape a Bola 1 para vencer!`, 3400);
          $jogo.updateHUD();
          $jogo.scheduleBotMoveIfNeeded();
          return;
        }

        const scoredOnOpenTable = wasOpen && numberedPocketed.length > 0;
        if (penaltyCount === 0 && definition === 'mixed') {
          // Enquanto a mesa está aberta, encaçapar dos dois grupos não
          // define a paridade nem dá direito a continuar a tacada.
          $jogo.currentPlayer = otherPlayer;
          $jogo.showToast(`Caíram pares e ímpares! Mesa continua na escolha. Vez de ${$jogo.playerName(otherPlayer)}.`, 3600);
        } else if (penaltyCount === 0 && (scoredOwn || scoredOnOpenTable)) {
          if (definition) {
            $jogo.showToast(`${$jogo.playerName($jogo.currentPlayer)} é ${definition === 'even' ? 'PAR' : 'ÍMPAR'}! Continua jogando.`, 3400);
          } else {
            $jogo.showToast(`Boa! ${$jogo.playerName($jogo.currentPlayer)} continua jogando.`);
          }
        } else {
          $jogo.currentPlayer = otherPlayer;
          if (!penaltyMsg) {
            $jogo.showToast(`Vez do ${$jogo.playerName($jogo.currentPlayer)}`);
          }
        }
        $jogo.updateHUD();
        $jogo.scheduleBotMoveIfNeeded();
      }

Object.assign($jogo, { matchesParity, getRemainingGroupBalls, removeLowestOpponentBalls, checkParImparWin, resolveOpenParity, evaluateParImparTurn });
