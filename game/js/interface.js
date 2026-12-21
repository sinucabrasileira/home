// Placar, avisos, menu durante partida, confirmações, redimensionamento e tela cheia.
// $jogo é o contexto compartilhado (não é uma variável global do navegador).
import { showMatchConfirmation, currentMatchTerms } from './confronto.js';
import { jogo as $jogo } from './estado.js';
import { tally, pendingSeries, scoreLabel, seriesLabel } from './series.js';
import { syncPlacementUI } from './reposicao.js';
import { settleBotEntry, settleOnlineEntry, settleOnlineRank, describeCreditResult, syncCreditUI, creditBalance, botEntry } from './creditos.js';

export function showToast(msg, duration = 2800) {
        $jogo.toastEl.textContent = msg;
        $jogo.toastEl.classList.remove('opacity-0');
        $jogo.toastEl.classList.add('opacity-100');
        clearTimeout($jogo.toastTimer);
        $jogo.toastTimer = setTimeout(() => {
          $jogo.toastEl.classList.remove('opacity-100');
          $jogo.toastEl.classList.add('opacity-0');
        }, duration);
      }

export function renderBallChip(b) {
        const el = document.createElement('div');
        el.style.background = b.color;
        el.style.borderColor = 'rgba(255,255,255,0.65)';
        const rgb = parseInt(b.color.slice(1), 16);
        const luminance = [rgb >> 16 & 255, rgb >> 8 & 255, rgb & 255].map(v => {
          const c = v / 255; return c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4);
        });
        const luma = .2126 * luminance[0] + .7152 * luminance[1] + .0722 * luminance[2];
        el.style.color = luma > .18 ? '#101010' : '#ffffff';
        el.textContent = b.id;
        return el;
      }

export function renderBallsBars() {
        $jogo.p1BallsBar.innerHTML = '';
        $jogo.p2BallsBar.innerHTML = '';
        $jogo.centerBallsBar.innerHTML = '';

        const targets = $jogo.balls.filter(b => !b.isCue && !b.pocketed);

        if ($jogo.gameMode === 'bolinho') {
          $jogo.centerBallsBar.classList.remove('hidden');
          targets.forEach(b => $jogo.centerBallsBar.appendChild($jogo.renderBallChip(b)));
          return;
        }

        const p1Parity = $jogo.playerParity[1];
        const p2Parity = $jogo.playerParity[2];

        if (!p1Parity && !p2Parity) {
          $jogo.centerBallsBar.classList.remove('hidden');
          targets
            .filter(b => !b.isPenalty)
            .sort((a, b) => a.id - b.id)
            .forEach(b => $jogo.centerBallsBar.appendChild($jogo.renderBallChip(b)));
          return;
        }

        $jogo.centerBallsBar.classList.add('hidden');

        [
          { bar: $jogo.p1BallsBar, parity: p1Parity },
          { bar: $jogo.p2BallsBar, parity: p2Parity },
        ].forEach(({ bar, parity }) => {
          if (!parity) return;
          const playerBalls = targets
            .filter(b => !b.isPenalty && $jogo.matchesParity(b, parity))
            .sort((a, b) => a.id - b.id);
          playerBalls.forEach(b => bar.appendChild($jogo.renderBallChip(b)));
          if (playerBalls.length === 0 && $jogo.penaltyBall && !$jogo.penaltyBall.pocketed) {
            bar.appendChild($jogo.renderBallChip($jogo.penaltyBall));
          }
        });
      }

export function updateHUD() {
        if ($jogo.currentPlayer === 1) {
          $jogo.p1Card.classList.add('avatar-active');
          $jogo.p2Card.classList.remove('avatar-active');
        } else {
          $jogo.p2Card.classList.add('avatar-active');
          $jogo.p1Card.classList.remove('avatar-active');
        }

        $jogo.renderBallsBars();
        if ($jogo.gameMode === 'par_impar') {
          const parity = $jogo.playerParity[1];
          $jogo.modeSubtitle.textContent = parity
            ? (parity === 'even' ? 'J1: Pares • J2: Ímpares' : 'J1: Ímpares • J2: Pares')
            : 'Regra suja • A definir';
        }

        syncPlacementUI();
        const botTurnLocked = $jogo.turnLocked() || $jogo.placementMode;
        const spectating=!!$jogo.competitionMatch?.spectator;
        const skip=document.getElementById('menuSkipSpectator');
        skip?.classList.toggle('hidden',!spectating);
        if(skip&&spectating){const label=skip.querySelector('strong'),note=skip.querySelector('small');if(label)label.textContent=$jogo.competitionMatch.remote?'Sair da transmissão':'Pular restante do confronto';if(note)note.textContent=$jogo.competitionMatch.remote?'Volta à agenda sem interromper a mesa.':'Simula o restante e volta à competição.';}
        $jogo.menuResignBtn?.classList.toggle('hidden',spectating);
        $jogo.menuHomeBtn?.classList.toggle('hidden',spectating);
        // O placar reflete sempre o mesmo estado de nega, inclusive após sincronização PeerJS.
        const seriesScore=document.getElementById('seriesScore');
        const p1Score=document.getElementById('p1Score'),p2Score=document.getElementById('p2Score');
        if(p1Score&&p2Score){
          p1Score.textContent=String($jogo.seriesWins?.[1]||0);
          p2Score.textContent=String($jogo.seriesWins?.[2]||0);
          p1Score.classList.toggle('score-current',$jogo.currentPlayer===1&&!$jogo.gameOver);
          p2Score.classList.toggle('score-current',$jogo.currentPlayer===2&&!$jogo.gameOver);
          p1Score.classList.toggle('score-winner',!!$jogo.seriesFinished&&$jogo.seriesWins[1]>=$jogo.seriesTarget);
          p2Score.classList.toggle('score-winner',!!$jogo.seriesFinished&&$jogo.seriesWins[2]>=$jogo.seriesTarget);
          if(seriesScore){seriesScore.classList.remove('hidden');seriesScore.textContent=seriesLabel();}
        }else if(seriesScore){
          // Mantém o index anterior funcional caso o navegador ainda o tenha no cache.
          seriesScore.classList.toggle('hidden',$jogo.seriesTarget===1);seriesScore.textContent=scoreLabel();
        }
        for(const n of [1,2]){
          const group=document.getElementById('p'+n+'Group');
          if(!group)continue;
          const parity=$jogo.gameMode==='par_impar'?$jogo.playerParity[n]:null;
          group.classList.toggle('hidden',!parity);
          group.textContent=parity==='even'?'Pares':parity==='odd'?'Ímpares':'';
        }
        $jogo.modalRestartBtn.textContent=pendingSeries()?'Próxima partida':'Jogar novamente';
        $jogo.modalMenuBtn.textContent=$jogo.competitionMatch?'Voltar à competição':'Sair da mesa';
        if($jogo.competitionMatch&&$jogo.seriesFinished)$jogo.modalRestartBtn.textContent='Ver competição';
        const restartDisabled = $jogo.competitionMatch ? (!$jogo.gameOver || ($jogo.matchType==='online'&&(!$jogo.netActive||$jogo.netWaiting||$jogo.netRematch))) : ($jogo.matchType==='online'&&($jogo.onlineStake||0)>0&&!$jogo.gameOver) || ($jogo.seriesTarget>1 && !$jogo.gameOver) || ($jogo.matchType==='bot' && !pendingSeries() && creditBalance()<botEntry()) || $jogo.matchType==='online' && (!$jogo.netActive || $jogo.isMoving || $jogo.netWaiting || $jogo.netRematch || ($jogo.seriesFinished&&creditBalance()<($jogo.onlineStake||0)));
        if ($jogo.restartBtn) $jogo.restartBtn.disabled = restartDisabled;
        $jogo.modalRestartBtn.disabled = restartDisabled;
        $jogo.openSpinModalBtn.disabled = $jogo.isMoving || $jogo.gameOver || botTurnLocked;
        $jogo.angleCueBtn.disabled = $jogo.isMoving || $jogo.gameOver || botTurnLocked;
        $jogo.elevationSlider.disabled = $jogo.isMoving || $jogo.gameOver || botTurnLocked;
        $jogo.resetSpinBtn.disabled = $jogo.isMoving || $jogo.gameOver || botTurnLocked;
        $jogo.stickTrack.setAttribute('aria-disabled', String($jogo.isMoving || $jogo.gameOver || botTurnLocked));
        $jogo.updateDpadUI();
        $jogo.syncCueSelector();
        syncCreditUI();
      }

export function endGame(winner, reason, isWinByBalls = false, forfeit=false) {
        if($jogo.gameOver)return;
        const finished=tally(winner,forfeit);
        const result=finished&&!$jogo.competitionMatch&&$jogo.matchType==='bot'?settleBotEntry(winner):null;
        if($jogo.seriesTarget>1)reason+=' Placar da nega: '+scoreLabel()+'.'+(finished?' Nega encerrada.':' Continue para a próxima partida.');
        if(result)reason+=' '+describeCreditResult(result);
        if(finished&&$jogo.matchType==='online')settleOnlineRank(winner===$jogo.netPlayer);
        if(finished&&$jogo.matchType==='online'&&$jogo.netRole==='host'){
          settleOnlineEntry(winner===$jogo.netPlayer);
          if($jogo.onlineStake>0)reason+=' Prêmio total: '+($jogo.onlineStake*2).toLocaleString('pt-BR')+' créditos.';
        }
        clearTimeout($jogo.botThinkTimer);
        $jogo.botAimPlan=null;
        $jogo.closeConfirm();
        $jogo.setMatchMenuOpen(false);
        $jogo.resetPowerControl();
        $jogo.gameOver = true;
        $jogo.isMoving = false;
        $jogo.setAimingState(false);
        $jogo.updateHUD();
        if (isWinByBalls) {
          $jogo.playSound('win');
          $jogo.modalEmoji.textContent = '🏆';
        } else {
          $jogo.playSound('lose');
          $jogo.modalEmoji.textContent = '💥';
        }
        $jogo.modalTitle.textContent = $jogo.playerName(winner)+($jogo.seriesTarget>1?(finished?' venceu a nega!':' venceu a partida!'):' venceu!');
        $jogo.modalReason.textContent = reason;
        $jogo.gameOverModal.classList.remove('hidden');
        if(finished||$jogo.competitionMatch?.spectator)$jogo.competitionRoundFinished?.();
      }

// O desistente é uma identidade explícita, nunca inferida pela vez.
export function finishResignation(loser) {
        if(($jogo.gameOver&&$jogo.seriesFinished)||![1,2].includes(loser))return false;
        $jogo.gameOver=false;
        const winner=3-loser;
        for(const b of $jogo.balls){b.vx=b.vy=0;b.fall=null;}
        $jogo.endGame(winner,`${$jogo.playerName(loser)} desistiu da nega.`,false,true);
        return true;
      }

export function setMatchMenuOpen(open) {
        $jogo.matchMenuModal.classList.toggle('hidden', !open);
        $jogo.matchMenuBtn.setAttribute('aria-expanded', String(open));
      }

export function openConfirm(title, message, action) {
        $jogo.pendingConfirmAction = action;
        $jogo.pendingOtherConfirmAction=null;
        $jogo.confirmProceedBtn.textContent='Confirmar';
        $jogo.confirmOtherPlayerBtn?.classList.add('hidden');
        $jogo.confirmTitle.textContent = title;
        $jogo.confirmMessage.textContent = message;
        $jogo.confirmActionModal.classList.remove('hidden');
      }

export function closeConfirm() {
        $jogo.pendingConfirmAction = null;
        $jogo.pendingOtherConfirmAction=null;
        $jogo.confirmOtherPlayerBtn?.classList.add('hidden');
        $jogo.confirmProceedBtn.textContent='Confirmar';
        $jogo.confirmActionModal.classList.add('hidden');
      }

export function resizeRenderCanvas() {
        const displayWidth = $jogo.canvas.getBoundingClientRect().width || $jogo.LOGICAL_W;
        const dpr = window.devicePixelRatio || 1;
        const quality = $jogo.clamp(displayWidth * dpr / $jogo.LOGICAL_W, 1.25, 2);
        const width = Math.round($jogo.LOGICAL_W * quality), height = Math.round($jogo.LOGICAL_H * quality);
        if ($jogo.canvas.width !== width || $jogo.canvas.height !== height) {
          $jogo.canvas.width = width; $jogo.canvas.height = height;
        }
        $jogo.ctx.setTransform($jogo.canvas.width / $jogo.LOGICAL_W, 0, 0, $jogo.canvas.height / $jogo.LOGICAL_H, 0, 0);
        $jogo.ctx.imageSmoothingEnabled = true;
        $jogo.ctx.imageSmoothingQuality = 'high';
        $jogo.syncPowerUI();
      }

export function syncMobileLayout(){
        document.body.classList.toggle('in-match',$jogo.startScreen.classList.contains('hidden'));
        if($jogo.banner){ if($jogo.mobileLayout.matches && $jogo.startScreen.classList.contains('hidden')) $jogo.header.appendChild($jogo.banner); else $jogo.main.prepend($jogo.banner); }
        requestAnimationFrame($jogo.resizeRenderCanvas);
      }

export function fullscreenChanged(){
        const active=!!$jogo.fullscreenActive();
        $jogo.fullscreenBtn.textContent=active?'Sair da tela cheia':'Tela cheia';
        $jogo.fullscreenBtn.setAttribute('aria-pressed',String(active));
        $jogo.fullscreenBtn.title=active?'Sair da tela cheia':'Tela cheia';
        $jogo.fullscreenBtn.setAttribute('aria-label',$jogo.fullscreenBtn.title);
        $jogo.syncMobileLayout();
      }

Object.assign($jogo, { showToast, renderBallChip, renderBallsBars, updateHUD, endGame, finishResignation, setMatchMenuOpen, openConfirm, closeConfirm, resizeRenderCanvas, syncMobileLayout, fullscreenChanged });

export function iniciarAvisos() {
      $jogo.toastTimer = null;
}

export function iniciarElementosPlacar() {
      $jogo.p1Name = document.getElementById('p1Name');
      $jogo.p2Name = document.getElementById('p2Name');
      $jogo.p2Icon = document.getElementById('p2Icon');
      $jogo.modeTitle = document.getElementById('modeTitle');
      $jogo.modeSubtitle = document.getElementById('modeSubtitle');
      $jogo.p1Card = document.getElementById('p1Card');
      $jogo.p2Card = document.getElementById('p2Card');
      $jogo.p1BallsBar = document.getElementById('p1BallsBar');
      $jogo.p2BallsBar = document.getElementById('p2BallsBar');
      $jogo.centerBallsBar = document.getElementById('centerBallsBar');
      $jogo.toastEl = document.getElementById('toast');
      $jogo.aimingBadge = document.getElementById('aimingBadge');
}

export function iniciarElementosResultado() {
      $jogo.restartBtn = document.getElementById('restartBtn');
      $jogo.menuBtn = document.getElementById('menuBtn');
      $jogo.gameOverModal = document.getElementById('gameOverModal');
      $jogo.modalEmoji = document.getElementById('modalEmoji');
      $jogo.modalTitle = document.getElementById('modalTitle');
      $jogo.modalReason = document.getElementById('modalReason');
      $jogo.modalRestartBtn = document.getElementById('modalRestartBtn');
      $jogo.modalMenuBtn = document.getElementById('modalMenuBtn');
}

export function vincularInterfacePartida() {
      $jogo.matchMenuBtn = document.getElementById('matchMenuBtn');
      $jogo.matchMenuModal = document.getElementById('matchMenuModal');
      $jogo.closeMatchMenuBtn = document.getElementById('closeMatchMenuBtn');
      $jogo.menuResignBtn = document.getElementById('menuResignBtn');
      $jogo.menuHomeBtn = document.getElementById('menuHomeBtn');
      $jogo.confirmActionModal = document.getElementById('confirmActionModal');
      $jogo.confirmTitle = document.getElementById('confirmTitle');
      $jogo.confirmMessage = document.getElementById('confirmMessage');
      $jogo.confirmCancelBtn = document.getElementById('confirmCancelBtn');
      $jogo.confirmProceedBtn = document.getElementById('confirmProceedBtn');
      // Compatibilidade com o index anterior (inclusive cache do GitHub
      // Pages): não dependa de uma alteração simultânea do HTML.
      $jogo.confirmOtherPlayerBtn = document.getElementById('confirmOtherPlayerBtn');
      if(!$jogo.confirmOtherPlayerBtn && $jogo.confirmProceedBtn?.parentElement){
        const button=document.createElement('button');
        button.id='confirmOtherPlayerBtn';
        button.type='button';
        button.className='btn-game danger-btn hidden';
        button.textContent='Jogador 2';
        $jogo.confirmProceedBtn.parentElement.appendChild(button);
        $jogo.confirmOtherPlayerBtn=button;
      }
      $jogo.pendingConfirmAction = null;
      $jogo.matchMenuBtn?.addEventListener('click', () => {
        if ($jogo.confrontoActive || !$jogo.startScreen.classList.contains('hidden')) return;
        $jogo.setMatchMenuOpen(true);
      });
      $jogo.closeMatchMenuBtn?.addEventListener('click', () => $jogo.setMatchMenuOpen(false));
      $jogo.matchMenuModal?.addEventListener('click', e => { if (e.target === $jogo.matchMenuModal) $jogo.setMatchMenuOpen(false); });
      $jogo.confirmCancelBtn?.addEventListener('click', $jogo.closeConfirm);
      $jogo.confirmActionModal?.addEventListener('click', e => { if (e.target === $jogo.confirmActionModal) $jogo.closeConfirm(); });
      $jogo.confirmProceedBtn?.addEventListener('click', () => {
        const fn = $jogo.pendingConfirmAction;
        $jogo.closeConfirm();
        if (typeof fn === 'function') fn();
      });
      $jogo.confirmOtherPlayerBtn?.addEventListener('click',()=>{
        const fn=$jogo.pendingOtherConfirmAction;
        $jogo.closeConfirm();
        if(typeof fn==='function')fn();
      });
      document.getElementById('menuSkipSpectator')?.addEventListener('click',()=>{$jogo.setMatchMenuOpen(false);$jogo.skipSpectator?.();});
      $jogo.menuResignBtn?.addEventListener('click', () => {
        if($jogo.competitionMatch?.spectator)return;
        $jogo.setMatchMenuOpen(false);
        if($jogo.gameOver||!$jogo.startScreen.classList.contains('hidden'))return;
        const type=$jogo.matchType,match=$jogo.netMatch,balls=$jogo.balls;
        const confirmResign=loser=>{
          // Um resultado normal ou uma nova partida pode ocorrer enquanto
          // a confirmação está aberta. Nunca sobrescreva esse resultado.
          if($jogo.gameOver||$jogo.matchType!==type||!$jogo.startScreen.classList.contains('hidden'))return;
          if(type==='online'){
            if(!$jogo.netActive||$jogo.netMatch!==match||$jogo.netPlayer!==loser)return;
            $jogo.resignOnline();
          }else if($jogo.balls===balls){
            $jogo.finishResignation(loser);
          }
        };
        if(type==='local'){
          $jogo.openConfirm('Confirmar desistência','Qual jogador está desistindo? O outro vencerá a nega.',()=>confirmResign(1));
          $jogo.confirmProceedBtn.textContent=$jogo.playerName(1);
          if($jogo.confirmOtherPlayerBtn){
            $jogo.confirmOtherPlayerBtn.textContent=$jogo.playerName(2);
            $jogo.pendingOtherConfirmAction=()=>confirmResign(2);
            $jogo.confirmOtherPlayerBtn.classList.remove('hidden');
          }else{
            // Se o DOM foi personalizado, não trave a partida: use uma
            // confirmação explícita da identidade pelo diálogo nativo.
            $jogo.closeConfirm();
            const choice=window.prompt('Qual jogador está desistindo? Digite 1 ou 2.');
            if(choice==='1'||choice==='2')confirmResign(Number(choice));
          }
        }else{
          // Contra bot o usuário é sempre J1; online é o dono da conexão.
          const loser=type==='bot'?1:$jogo.netPlayer;
          if(![1,2].includes(loser))return;
          $jogo.openConfirm('Confirmar desistência',
            `Tem certeza que deseja desistir? ${$jogo.playerName(3-loser)} vencerá a nega.`+
            (!$jogo.competitionMatch&&(type==='bot'||type==='online'&&$jogo.onlineStake>0)?` A entrada de ${type==='bot'?botEntry():$jogo.onlineStake} créditos não será devolvida.`:''),
            ()=>confirmResign(loser));
        }
      });
      $jogo.menuHomeBtn?.addEventListener('click', () => {
        if($jogo.competitionMatch?.spectator)return;
        $jogo.setMatchMenuOpen(false);
        $jogo.openConfirm(
          'Sair para o Home',
          $jogo.competitionMatch?'Sair agora encerra sua participação na competição.':'Atenção: se você sair agora, a nega em andamento será considerada derrota.'+($jogo.matchType==='bot'&&!$jogo.seriesFinished?` A entrada de ${botEntry()} créditos não será devolvida.`:''),
          () => {
            $jogo.openModeSelection();
          }
        );
      });
      $jogo.restartBtn?.addEventListener('click', $jogo.requestRestart);
      $jogo.menuBtn?.addEventListener('click', $jogo.openModeSelection);
      $jogo.modalRestartBtn.addEventListener('click', $jogo.requestRestart);
      $jogo.modalMenuBtn.addEventListener('click',()=>{
        if($jogo.competitionMatch){if($jogo.seriesFinished)$jogo.competitionReturn?.();else $jogo.requestRestart();return;}
        if($jogo.confrontoActive)return;
        const balls=$jogo.balls,match=$jogo.netMatch,type=$jogo.matchType;
        const pending=pendingSeries();
        showMatchConfirmation({...currentMatchTerms(),
          title:'Sair da mesa?',acceptLabel:'Sair da mesa',backLabel:'Voltar',
          requireFunds:false,entryLabel:'Aposta da nega',prizeLabel:'Prêmio total da nega',
          note:pending?'A nega ainda está em andamento. Se sair, você abandonará a disputa.':'A disputa já foi encerrada. Sair não gera uma nova aposta.',
          valid:()=>($jogo.gameOver&&$jogo.balls===balls&&$jogo.netMatch===match&&$jogo.matchType===type),
          onConfirm:()=>{$jogo.openModeSelection();}
        });
      });
      $jogo.mobileLayout = matchMedia('(pointer:coarse) and (orientation:landscape)');
      $jogo.banner = document.querySelector('.elegant-banner');
      $jogo.main = document.querySelector('.game-main');
      $jogo.header = document.querySelector('.game-header');
      $jogo.mobileLayout.addEventListener('change',$jogo.syncMobileLayout);
      $jogo.syncMobileLayout();
      new MutationObserver($jogo.syncMobileLayout).observe($jogo.startScreen,{attributes:true,attributeFilter:['class']});
      $jogo.fullscreenBtn = document.getElementById('fullscreenBtn');
      $jogo.fullscreenActive = () => document.fullscreenElement || document.webkitFullscreenElement;
      $jogo.fullscreenBtn.addEventListener('click', async () => {
        try {
          if($jogo.fullscreenActive()) {
            const exit = document.exitFullscreen || document.webkitExitFullscreen;
            if(exit) await exit.call(document);
          } else {
            const root = document.documentElement;
            const enter = root.requestFullscreen || root.webkitRequestFullscreen;
            if(!enter) throw new Error('unsupported');
            await enter.call(root);
          }
        } catch(e) { alert('Tela cheia indisponível neste navegador. No iPhone, tente adicionar o site à Tela de Início.'); }
      });
      document.addEventListener('fullscreenchange',$jogo.fullscreenChanged);
      document.addEventListener('webkitfullscreenchange',$jogo.fullscreenChanged);
      window.addEventListener('resize', $jogo.resizeRenderCanvas);
      if (typeof ResizeObserver !== 'undefined') {
        const meterObserver = new ResizeObserver(() => $jogo.drawPowerCue($jogo.shotPower * 100));
        meterObserver.observe($jogo.stickTrack);
      }
}
