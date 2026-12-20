// Inicialização ordenada, loop de animação e física.
// $jogo é o contexto compartilhado (não é uma variável global do navegador).
import { initCompetitionUI } from './competicao-ui.js';
import { iniciarContas } from './contas.js';
import { jogo as $jogo } from './estado.js';
import { iniciarCanvas, carregarImagemMesa, iniciarDimensoesTaco } from './render.js';
import { iniciarConstantes, iniciarUtilitarios } from './config.js';
import { iniciarContadorFisica } from './fisica.js';
import { iniciarGeometriaMesa } from './mesa.js';
import { iniciarCoresBolas } from './bolas.js';
import { iniciarModalidade, iniciarTipoPartida, iniciarEstadoPartida } from './estado.js';
import { iniciarNiveisBot, iniciarTemporizadorBot, advanceBotAim } from './bot.js';
import { sendAimPreview, advanceOpponentPreview } from './adversario.js';
import { iniciarPerfil, iniciarElementosMenu, iniciarFluxoMenu, vincularMenuInicial, vincularEscolhaAdversario } from './menu.js';
import { iniciarConexao, iniciarConfiguracaoPeer, vincularControlesOnline } from './multiplayer.js';
import { iniciarAvisos, iniciarElementosPlacar, iniciarElementosResultado, vincularInterfacePartida } from './interface.js';
import { iniciarElementosControles, iniciarMedidorForca, vincularControles } from './controles.js';
import { iniciarContextoAudio } from './audio.js';
import './regras/par-impar.js';
import './regras/partida.js';
import { iniciarCacheMira } from './mira.js';
import { iniciarReposicao, drawPlacementZone } from './reposicao.js';
import './regras/bolinho.js';

export function loop(now) {
        if ($jogo.lastFrame === null) $jogo.lastFrame = now;
        const elapsedMs = Math.min(100, now - $jogo.lastFrame);
        $jogo.accumulator += elapsedMs;
        $jogo.lastFrame = now;

        const stepFactor = elapsedMs / $jogo.PHYSICS_FRAME;
        if ($jogo.heldDir && $jogo.canPrepareShot()) {
          $jogo.stepDirectionalAim($jogo.heldDir, stepFactor);
        }
        advanceBotAim(elapsedMs);
        advanceOpponentPreview(elapsedMs);
        sendAimPreview(now);
        while ($jogo.accumulator >= $jogo.PHYSICS_FRAME) {
          $jogo.stepPhysics();
          if ($jogo.cueStrikeAnim > 0) $jogo.cueStrikeAnim = Math.max(0, $jogo.cueStrikeAnim - 0.1);
          $jogo.accumulator -= $jogo.PHYSICS_FRAME;
        }
        $jogo.ctx.clearRect(0, 0, $jogo.LOGICAL_W, $jogo.LOGICAL_H);
        $jogo.drawTable();
        drawPlacementZone();
        $jogo.drawBalls();
        $jogo.drawAimAndCue();
        requestAnimationFrame($jogo.loop);
      }

Object.assign($jogo, { loop });

export function iniciarLoop() {
      $jogo.lastFrame = null;
      $jogo.accumulator = 0;
      $jogo.PHYSICS_FRAME = 1000 / 60;
      window.onload = () => {
        $jogo.resizeRenderCanvas();
        $jogo.initGame();
        $jogo.openModeSelection();
        requestAnimationFrame($jogo.loop);
      };
}

// A sequência é a mesma do HTML de origem.
iniciarCanvas();
iniciarConstantes();
iniciarGeometriaMesa();
carregarImagemMesa();
iniciarCoresBolas();
iniciarModalidade();
iniciarNiveisBot();
iniciarPerfil();
iniciarTipoPartida();
iniciarConexao();
iniciarEstadoPartida();
iniciarAvisos();
iniciarTemporizadorBot();
iniciarElementosMenu();
iniciarElementosPlacar();
iniciarElementosControles();
iniciarElementosResultado();
iniciarMedidorForca();
iniciarUtilitarios();
iniciarDimensoesTaco();
iniciarContextoAudio();
iniciarFluxoMenu();
iniciarConfiguracaoPeer();
iniciarContadorFisica();
iniciarCacheMira();
iniciarReposicao();
vincularControles();
vincularMenuInicial();
vincularControlesOnline();
vincularEscolhaAdversario();
vincularInterfacePartida();
initCompetitionUI();
iniciarContas();
iniciarLoop();
