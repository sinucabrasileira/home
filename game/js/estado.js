// Estado compartilhado, preparação e reinicialização das partidas.
// $jogo é o contexto compartilhado (não é uma variável global do navegador).
import { clearPlacementMode, legalCuePosition } from './reposicao.js';
import { resetOpponentPreview } from './adversario.js';
export const jogo = Object.create(null);
const $jogo = jogo;

export function rackRandom() { return Math.random; }

export function initGame() {
        clearPlacementMode();
        resetOpponentPreview();
        $jogo.botAimPlan=null;
        $jogo.cuePlacementAfterScratch=false;
        $jogo.openingShot = true;
        clearTimeout($jogo.botThinkTimer);
        $jogo.resetPowerControl();
        $jogo.cancelStickDrag();
        $jogo.clearAimPointer();
        $jogo.applyMatchTypeLabels();
        $jogo.gameOver = false;
        $jogo.isMoving = false;
        $jogo.setAimingState(false);
        $jogo.currentPlayer = 1;
        $jogo.playerParity = { 1: null, 2: null };
        $jogo.firstHitBall = null;
        $jogo.hitRailBeforeFirstBall = false;
        $jogo.pocketedThisTurn = [];
        $jogo.scratchThisTurn = false;
        $jogo.shotPower = 0;
        $jogo.cuePullback = 0;
        $jogo.cueStrikeAnim = 0;
        $jogo.curveRate = 0;
        $jogo.penaltyBall = null;
        $jogo.guideKey = ''; $jogo.guideMemo = null;
        $jogo.gameOverModal.classList.add('hidden');

        $jogo.cueBall = $jogo.createCueBall();
        $jogo.balls = [$jogo.cueBall];

        const random=$jogo.rackRandom();
        // A montagem varia antes de a mira aparecer. Bolinho mantém o
        // espaçamento do triângulo (as três bolas não podem se sobrepor).
        // Contra bot, o Bolinho exige uma microvariação menor para conservar
        // as defesas calibradas, especialmente a saída de bico na mesa dura.
        const rackJitter=$jogo.gameMode==='bolinho'?($jogo.matchType==='bot'?.035:.35):1.25;
        const apexX = $jogo.PLAY_X + $jogo.PLAY_W * 0.70+(random()-.5)*2*rackJitter;
        const apexY = $jogo.PLAY_Y + $jogo.PLAY_H * 0.5+(random()-.5)*2*rackJitter;
        const gap = $jogo.BALL_R * 2 + 0.25;

        if ($jogo.gameMode === 'bolinho') {
          $jogo.modeTitle.textContent = 'Bolinho · '+$jogo.tableNames[$jogo.tableDifficulty];
          $jogo.modeSubtitle.textContent = 'Última bola vence';

          $jogo.balls.push(
            { id:1, name:'Bola 1', x:apexX, y:apexY, vx:0, vy:0, r:$jogo.BALL_R, color:'#facc15', pocketed:false, isCue:false, isPenalty:false, rollX:0, rollY:0 },
            { id:2, name:'Bola 2', x:apexX + gap * 0.88, y:apexY - gap * 0.52, vx:0, vy:0, r:$jogo.BALL_R, color:'#2563eb', pocketed:false, isCue:false, isPenalty:false, rollX:0, rollY:0 },
            { id:3, name:'Bola 3', x:apexX + gap * 0.88, y:apexY + gap * 0.52, vx:0, vy:0, r:$jogo.BALL_R, color:'#dc2626', pocketed:false, isCue:false, isPenalty:false, rollX:0, rollY:0 },
          );
          $jogo.showToast('Bolinho 3 Bolas: última bola vence!');
        } else {
          $jogo.modeTitle.textContent = 'Par ou Ímpar · '+$jogo.tableNames[$jogo.tableDifficulty];
          $jogo.modeSubtitle.textContent = 'Regra suja • A definir';

          $jogo.penaltyBall = {
            id: 1,
            name: 'Bola 1 (Castigo)',
            x: $jogo.PLAY_X + $jogo.BALL_R,
            y: $jogo.PLAY_Y + $jogo.PLAY_H * 0.5,
            vx: 0, vy: 0, r: $jogo.BALL_R,
            color: $jogo.BALL_COLORS[1],
            pocketed: false,
            isCue: false,
            isPenalty: true,
            rollX: 0, rollY: 0,
          };
          $jogo.balls.push($jogo.penaltyBall);

          const triangleBalls = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
          for (let i = triangleBalls.length - 1; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            [triangleBalls[i], triangleBalls[j]] = [triangleBalls[j], triangleBalls[i]];
          }
          const rackGap = $jogo.BALL_R * 2 + 0.55 + random() * 0.65;
          const rackOffsetY = (random() - 0.5) * 2.4;
          const rowCounts = [2, 3, 4, 5];
          let idx = 0;
          for (let row = 0; row < rowCounts.length; row++) {
            const count = rowCounts[row];
            const rowX = apexX + row * rackGap * Math.sqrt(3) / 2;
            const startY = apexY + rackOffsetY - ((count - 1) * rackGap) / 2;
            for (let col = 0; col < count && idx < triangleBalls.length; col++) {
              const id = triangleBalls[idx++];
              $jogo.balls.push({
                id,
                name: `Bola ${id}`,
                x: rowX + (random() - 0.5) * 0.3,
                y: startY + col * rackGap + (random() - 0.5) * 0.3,
                vx: 0, vy: 0, r: $jogo.BALL_R,
                color: $jogo.BALL_COLORS[id],
                pocketed: false,
                isCue: false,
                isPenalty: false,
                rollX: 0, rollY: 0,
              });
            }
          }
          $jogo.showToast('Mesa aberta: uma única paridade na tacada define seu grupo. Se caírem pares e ímpares, continua a definir!', 4200);
        }

        // Poucos pixels lógicos para cada lado, sempre dentro da região
        // permitida. A posição sorteada já é a posição real da mira.
        const cue=$jogo.cueBall;
        const nx=cue.x+(random()-.5)*3.2,ny=cue.y+(random()-.5)*3.2;
        if(legalCuePosition(nx,ny)){cue.x=nx;cue.y=ny;}
        $jogo.aimAngle = 0;
        $jogo.resetShotModifiersAfterShot();
        $jogo.syncPowerUI();
        $jogo.updateHUD();
        $jogo.scheduleBotMoveIfNeeded();
      }

Object.assign($jogo, { rackRandom, initGame });

export function iniciarModalidade() {
      $jogo.gameMode = 'bolinho';
}

export function iniciarTipoPartida() {
      $jogo.matchType = 'local';
}

export function iniciarEstadoPartida() {
      $jogo.balls = [];
      $jogo.openingShot = true;
      $jogo.cueBall = null;
      $jogo.penaltyBall = null;
      $jogo.playerParity = { 1: null, 2: null };
      $jogo.currentPlayer = 1;
      $jogo.gameOver = false;
      $jogo.isMoving = false;
      $jogo.isAimingHold = false;
      $jogo.aimAngle = 0;
      $jogo.spinX = 0;
      $jogo.spinY = 0;
      $jogo.cueElevation = 0;
      $jogo.curveRate = 0;
      $jogo.shotPower = 0;
      $jogo.cuePullback = 0;
      $jogo.cueStrikeAnim = 0;
      $jogo.firstHitBall = null;
      $jogo.hitRailBeforeFirstBall = false;
      $jogo.pocketedThisTurn = [];
      $jogo.scratchThisTurn = false;
}
