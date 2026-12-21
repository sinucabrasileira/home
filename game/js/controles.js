// Força, efeitos, elevação, setas e eventos de mouse, toque e teclado.
// $jogo é o contexto compartilhado (não é uma variável global do navegador).
import { jogo as $jogo } from './estado.js';
import { TACOS, cueProfile, cycleCue } from './tacos.js';
import { MAX_CUE_ELEVATION } from './limites.js';

export function buildGraduationMarks() {
        $jogo.graduatedMarks.innerHTML = '';
        const totalTicks = 21;
        for (let i = 0; i < totalTicks; i++) {
          const line = document.createElement('div');
          line.className = i % 5 === 0 ? 'grad-line major' : 'grad-line';
          line.style.top = (100 * i / (totalTicks - 1)) + '%';
          $jogo.graduatedMarks.appendChild(line);
        }
      }

export function syncElevationUI() {
        $jogo.cueElevation = $jogo.clamp(Math.round($jogo.cueElevation), 0, MAX_CUE_ELEVATION);
        $jogo.elevationSlider.max = String(MAX_CUE_ELEVATION);
        $jogo.elevationSlider.value = String($jogo.cueElevation);
        $jogo.elevationValue.textContent = $jogo.cueElevation + '°';
        $jogo.angleMiniLabel.textContent = $jogo.cueElevation+'°';
        if($jogo.elevationPreviewCue)$jogo.elevationPreviewCue.style.transform='rotate('+(-$jogo.cueElevation)+'deg) scaleX('+(1-.24*$jogo.cueElevation/MAX_CUE_ELEVATION)+')';
        $jogo.curveHint.textContent = $jogo.cueElevation > 60
          ? 'Massê: efeito embaixo para voltar; lateral para curvar.'
          : $jogo.cueElevation > 0 ? 'Combine com efeito lateral (curva).'
          : 'Eleve o taco + efeito lateral para dar curva.';
      }

export function applySpinPosition(nx, ny) {
        const len = Math.hypot(nx, ny);
        const limit = cueProfile().spinLimit;
        const clamped = len > limit ? limit / len : 1;
        $jogo.spinX = nx * clamped;
        $jogo.spinY = ny * clamped;
        $jogo.bigSpinDot.style.left = `${50 + $jogo.spinX * 42}%`;
        $jogo.bigSpinDot.style.top = `${50 + $jogo.spinY * 42}%`;
        $jogo.miniSpinDot.style.transform = `translate(${$jogo.spinX * 13}px, ${$jogo.spinY * 13}px)`;

        let label = 'Centro';
        if (Math.abs($jogo.spinX) < 0.15 && Math.abs($jogo.spinY) < 0.15) label = 'Centro';
        else if ($jogo.spinY < -0.25) label = 'Seguida';
        else if ($jogo.spinY > 0.25) label = 'Puxadinha';
        else label = $jogo.spinX < 0 ? 'Efeito Esq.' : 'Efeito Dir.';

        $jogo.spinLabel.textContent = label;
        $jogo.spinMiniLabel.textContent = label;
      }

export function resetShotModifiersAfterShot() {
        $jogo.applySpinPosition(0, 0);
        $jogo.cueElevation = 0;
        $jogo.syncElevationUI();
      }

export function meterGeometry() {
        const height = $jogo.stickTrack.clientHeight || 150, width = $jogo.stickTrack.clientWidth || 58;
        const start = $jogo.METER_PAD, end = Math.max(start + 1, height - $jogo.METER_PAD);
        const travel = end - start;
        const length = travel + 2;
        const tipOffset = ($jogo.CUE_TIP_LENGTH / $jogo.CUE_LENGTH * length) / 2;
        return { height, width, start, end, travel, length, tipOffset };
      }

export function drawPowerCue(pct) {
        const { height, width, start, travel, length, tipOffset } = $jogo.meterGeometry();
        const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
        const bw = Math.round(width * dpr), bh = Math.round(height * dpr);
        if ($jogo.verticalCue.width !== bw || $jogo.verticalCue.height !== bh) {
          $jogo.verticalCue.width = bw; $jogo.verticalCue.height = bh;
        }
        const c = $jogo.verticalCue.getContext('2d');
        c.setTransform(bw / width, 0, 0, bh / height, 0, 0);
        c.clearRect(0, 0, width, height);
        const tipY = start + travel * pct / 100;
        const center = width * .45;
        c.strokeStyle = 'rgba(125,211,252,.74)'; c.lineWidth = 1;
        c.beginPath(); c.moveTo(5, tipY); c.lineTo(center - 3, tipY); c.stroke();
        c.save();
        c.translate(center, tipY - tipOffset);
        c.rotate(Math.PI / 2);
        $jogo.paintCue(c, length, .88, true);
        c.restore();
      }

export function syncPowerUI() {
        const max=cueProfile().powerMax;
        const power=$jogo.clamp(Math.round($jogo.shotPower*max),0,max);
        // Mostra a graduação inteira sem arredondar a força calculada pelo bot.
        $jogo.powerValue.textContent=power+' / '+max;
        $jogo.stickTrack.setAttribute('aria-valuemax',String(max));
        $jogo.stickTrack.setAttribute('aria-valuenow',String(power));
        $jogo.stickTrack.setAttribute('aria-valuetext',power===0?'0, sem tacada':power+' de '+max);
        $jogo.drawPowerCue($jogo.shotPower*100);
        $jogo.cuePullback = $jogo.shotPower * $jogo.MAX_CUE_PULLBACK;
      }

export function updateDpadUI() {
        const locked = $jogo.placementMode || $jogo.isMoving || $jogo.gameOver || !$jogo.startScreen.classList.contains('hidden') || $jogo.turnLocked();
        $jogo.dpadUp.disabled = locked;
        $jogo.dpadDown.disabled = locked;
        $jogo.dpadLeft.disabled = locked;
        $jogo.dpadRight.disabled = locked;
      }

export function resetPowerControl() {
        $jogo.shotPower = 0;
        $jogo.cuePullback = 0;
        $jogo.syncPowerUI();
        $jogo.updateDpadUI();
      }

export function setAimingState(active) {
        $jogo.isAimingHold = Boolean(active && !$jogo.isMoving && !$jogo.gameOver && !$jogo.cueBall?.pocketed);
        $jogo.aimingBadge.classList.toggle('hidden', !$jogo.isAimingHold);
        $jogo.canvas.classList.toggle('aiming-cursor', $jogo.isAimingHold);
      }

export function stepDirectionalAim(dir, dtFactor = 1) {
        if (!$jogo.canPrepareShot() || $jogo.turnLocked()) return;
        const turnSpeed = 0.0005 * dtFactor;
        if (dir === 'left') {
          $jogo.aimAngle -= turnSpeed;
        } else if (dir === 'right') {
          $jogo.aimAngle += turnSpeed;
        } else if (dir === 'up' || dir === 'down') {
          const targetAngle = dir === 'up' ? -Math.PI / 2 : Math.PI / 2;
          const diff = Math.atan2(Math.sin(targetAngle - $jogo.aimAngle), Math.cos(targetAngle - $jogo.aimAngle));
          $jogo.aimAngle += $jogo.clamp(diff, -turnSpeed * 1.15, turnSpeed * 1.15);
        }
      }

export function bindDirButton(btn, dir) {
        const startHold = e => {
          if (e.button !== undefined && e.button !== 0) return;
          e.preventDefault();
          if (!$jogo.canPrepareShot() || $jogo.turnLocked()) return;
          $jogo.heldDir = dir;
          btn.classList.add('pressed');
          $jogo.setAimingState(true);
          $jogo.stepDirectionalAim(dir, 0.7);
        };
        const stopHold = () => {
          if ($jogo.heldDir === dir) $jogo.heldDir = null;
          btn.classList.remove('pressed');
          if ($jogo.activeAimPointerId === null) $jogo.setAimingState(false);
        };
        btn.addEventListener('pointerdown', startHold);
        btn.addEventListener('pointerup', stopHold);
        btn.addEventListener('pointercancel', stopHold);
        btn.addEventListener('pointerleave', stopHold);
      }

export function canPrepareShot() {
        if (getComputedStyle(document.getElementById("rotateNotice")).display !== "none") return false;
        return $jogo.anglePopover?.classList.contains('hidden')!==false && !$jogo.placementMode && !$jogo.turnLocked() && !$jogo.isMoving && !$jogo.gameOver && $jogo.cueBall && !$jogo.cueBall.pocketed && $jogo.startScreen.classList.contains('hidden');
      }

export function updatePowerFromStick(clientY) {
        if (!$jogo.stickDrag || !$jogo.canPrepareShot() || !Number.isFinite(clientY)) return;
        const { travel } = $jogo.meterGeometry();
        const delta = clientY - $jogo.stickDrag.startY;
        const pos = $jogo.clamp($jogo.stickDrag.startPower * travel + delta, 0, travel);
        const zeroTolerance = Math.min(2, travel * .006);
        const max=cueProfile().powerMax;
        $jogo.shotPower=pos<=zeroTolerance?0:$jogo.clamp(Math.round(pos/travel*max),1,max)/max;
        $jogo.syncPowerUI();
      }

export function clearStickCapture() {
        const id = $jogo.stickDrag?.id;
        $jogo.stickDrag = null;
        $jogo.stickTrack.classList.remove('dragging');
        if (id !== undefined && $jogo.stickTrack.hasPointerCapture?.(id)) $jogo.stickTrack.releasePointerCapture(id);
      }

export function cancelStickDrag(notify = false) {
        $jogo.clearStickCapture();
        $jogo.shotPower = 0;
        $jogo.syncPowerUI();
        if (notify) $jogo.showToast('Tacada cancelada: ajuste a mira e puxe novamente.', 1800);
      }

export function finishStickDrag(e, shouldShoot) {
        if (!$jogo.stickDrag || $jogo.stickDrag.id !== e.pointerId) return;
        if (shouldShoot) $jogo.updatePowerFromStick(e.clientY);
        const ready = shouldShoot && $jogo.canPrepareShot() && $jogo.shotPower > 0;
        if (ready) { $jogo.clearStickCapture(); $jogo.shoot(); }
        else $jogo.cancelStickDrag(shouldShoot);
      }

export function updateBigSpinFromEvent(e) {
        if ($jogo.isMoving || $jogo.gameOver || $jogo.turnLocked()) return;
        const rect = $jogo.bigSpinBall.getBoundingClientRect();
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const clientY = e.touches ? e.touches[0].clientY : e.clientY;
        const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
        const ny = ((clientY - rect.top) / rect.height) * 2 - 1;
        $jogo.applySpinPosition(nx, ny);
      }

Object.assign($jogo, { buildGraduationMarks, syncElevationUI, applySpinPosition, resetShotModifiersAfterShot, meterGeometry, drawPowerCue, syncPowerUI, updateDpadUI, resetPowerControl, setAimingState, stepDirectionalAim, bindDirButton, canPrepareShot, updatePowerFromStick, clearStickCapture, cancelStickDrag, finishStickDrag, updateBigSpinFromEvent });

export function iniciarElementosControles() {
      $jogo.dpadUp = document.getElementById('dpadUp');
      $jogo.dpadDown = document.getElementById('dpadDown');
      $jogo.dpadLeft = document.getElementById('dpadLeft');
      $jogo.dpadRight = document.getElementById('dpadRight');
      $jogo.openSpinModalBtn = document.getElementById('openSpinModalBtn');
      $jogo.spinModal = document.getElementById('spinModal');
      $jogo.closeSpinModalBtn = document.getElementById('closeSpinModalBtn');
      $jogo.bigSpinBall = document.getElementById('bigSpinBall');
      $jogo.bigSpinDot = document.getElementById('bigSpinDot');
      $jogo.miniSpinDot = document.getElementById('miniSpinDot');
      $jogo.spinLabel = document.getElementById('spinLabel');
      $jogo.spinMiniLabel = document.getElementById('spinMiniLabel');
      $jogo.resetSpinBtn = document.getElementById('resetSpinBtn');
      $jogo.angleCueBtn = document.getElementById('angleCueBtn');
      $jogo.anglePopover = document.getElementById('anglePopover');
      $jogo.closeAnglePopoverBtn = document.getElementById('closeAnglePopoverBtn');
      $jogo.angleMiniLabel = document.getElementById('angleMiniLabel');
      $jogo.elevationSlider = document.getElementById('elevationSlider');
      $jogo.elevationValue = document.getElementById('elevationValue');
      $jogo.curveHint = document.getElementById('curveHint');
      $jogo.stickTrack = document.getElementById('stickTrack');
      $jogo.graduatedMarks = document.getElementById('graduatedMarks');
      $jogo.verticalCue = document.getElementById('verticalCue');
      $jogo.powerValue = document.getElementById('powerValue');
      $jogo.cueName=document.getElementById('cueName');
      $jogo.cueIndex=document.getElementById('cueIndex');
      $jogo.cuePrev=document.getElementById('cuePrev');
      $jogo.cueNext=document.getElementById('cueNext');
      $jogo.cueSpinLimit=document.getElementById('cueSpinLimit');
      $jogo.cueScale=Array.from({length:5},(_,i)=>document.getElementById('cueScale'+i));
}

export function syncCueSelector() {
      const profile=cueProfile();
      const changed=$jogo.cueName.textContent!==profile.name;
      $jogo.cueName.textContent=profile.name;
      $jogo.cueName.title=profile.details;
      $jogo.cueName.parentElement?.setAttribute('data-cue',profile.id);
      $jogo.cueIndex.textContent=(TACOS.indexOf(profile)+1)+'/4';
      $jogo.cueSpinLimit.style.width=(84*profile.spinLimit)+'%';
      $jogo.cueSpinLimit.style.height=(84*profile.spinLimit)+'%';
      for(let i=0;i<5;i++) $jogo.cueScale[i].textContent=String(profile.powerMax*i/4);
      const locked=$jogo.placementMode || $jogo.isMoving || $jogo.gameOver || $jogo.turnLocked() || !$jogo.startScreen.classList.contains('hidden');
      $jogo.cuePrev.disabled=locked; $jogo.cueNext.disabled=locked;
      if(changed) $jogo.syncPowerUI();
}
$jogo.syncCueSelector=syncCueSelector;

export function iniciarMedidorForca() {
      $jogo.buildGraduationMarks();
}

// Promove a antiga janela lateral a um modal no body, mantendo IDs e o slider.
// Assim o layout compacto do celular e o overflow do painel não cortam o modal.
function prepareElevationModal(){
  const modal=$jogo.anglePopover;
  const card=document.createElement('div');card.className='panel elevation-modal-card';
  const original=Array.from(modal.children);
  modal.classList.remove('angle-popover');
  modal.classList.add('elevation-modal');
  modal.setAttribute('aria-modal','true');
  modal.setAttribute('aria-label','Elevação do taco');
  modal.setAttribute('tabindex','-1');
  $jogo.angleCueBtn.setAttribute('aria-haspopup','dialog');
  $jogo.angleCueBtn.setAttribute('aria-controls','anglePopover');
  $jogo.closeAnglePopoverBtn.setAttribute('aria-label','Fechar elevação do taco');
  for(const child of original)card.appendChild(child);
  const preview=document.createElement('div');preview.className='elevation-preview';preview.setAttribute('aria-hidden','true');
  const ball=document.createElement('span');ball.className='elevation-preview-ball';
  const cue=document.createElement('span');cue.className='elevation-preview-cue';
  preview.appendChild(ball);preview.appendChild(cue);$jogo.elevationPreviewCue=cue;
  const heading=card.querySelector?.('h4');
  if(heading?.after)heading.after(preview);else card.appendChild(preview);
  const actions=document.createElement('div');actions.className='elevation-modal-actions';
  const reset=document.createElement('button');reset.id='resetElevationBtn';reset.type='button';reset.className='secondary-button';reset.textContent='Resetar';
  const confirm=document.createElement('button');confirm.id='confirmElevationBtn';confirm.type='button';confirm.className='btn-game';confirm.textContent='Confirmar';
  actions.appendChild(reset);actions.appendChild(confirm);card.appendChild(actions);
  modal.appendChild(card);document.body.appendChild(modal);
  $jogo.resetElevationBtn=reset;$jogo.confirmElevationBtn=confirm;
  const close=(restoreFocus=true)=>{
    const wasOpen=!modal.classList.contains('hidden');
    modal.classList.add('hidden');$jogo.angleCueBtn.classList.remove('active');
    $jogo.angleCueBtn.setAttribute('aria-expanded','false');
    if(wasOpen&&restoreFocus&&!$jogo.angleCueBtn.disabled)$jogo.angleCueBtn.focus?.({preventScroll:true});
  };
  $jogo.closeElevationModal=close;
  reset.addEventListener('click',()=>{
    if($jogo.isMoving||$jogo.gameOver||$jogo.turnLocked())return;
    $jogo.cueElevation=0;$jogo.syncElevationUI();
  });
  confirm.addEventListener('click',()=>close());
  modal.addEventListener('click',e=>{if(e.target===modal)close();});
  modal.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}
    if(e.key==='Tab'){
      const items=[$jogo.closeAnglePopoverBtn,$jogo.elevationSlider,reset,confirm].filter(x=>!x.disabled);
      if(items.length&&((e.shiftKey&&document.activeElement===items[0])||(!e.shiftKey&&document.activeElement===items[items.length-1]))){
        e.preventDefault();items[e.shiftKey?items.length-1:0].focus?.();
      }
    }
  });
  // Fecha se a conexão sair, o menu abrir, ou os controles forem bloqueados.
  if(typeof MutationObserver!=='undefined'){
    const observer=new MutationObserver(()=>{
      if($jogo.angleCueBtn.disabled||!$jogo.startScreen.classList.contains('hidden'))close(false);
    });
    observer.observe($jogo.angleCueBtn,{attributes:true,attributeFilter:['disabled']});
    observer.observe($jogo.startScreen,{attributes:true,attributeFilter:['class']});
  }
}

export function vincularControles() {
      prepareElevationModal();
      $jogo.heldDir = null;
      $jogo.cuePrev.addEventListener('click',()=>cycleCue(-1));
      $jogo.cueNext.addEventListener('click',()=>cycleCue(1));
      $jogo.bindDirButton($jogo.dpadUp, 'up');
      $jogo.bindDirButton($jogo.dpadDown, 'down');
      $jogo.bindDirButton($jogo.dpadLeft, 'left');
      $jogo.bindDirButton($jogo.dpadRight, 'right');
      $jogo.stickDrag = null;
      $jogo.stickTrack.addEventListener('pointerdown', e => {
        if (e.button !== 0 || !$jogo.canPrepareShot() || $jogo.stickDrag || $jogo.activeAimPointerId !== null || $jogo.turnLocked()) return;
        e.preventDefault();
        $jogo.stickDrag = { id: e.pointerId, startY: e.clientY, startPower: $jogo.shotPower };
        $jogo.stickTrack.classList.add('dragging');
        $jogo.stickTrack.setPointerCapture?.(e.pointerId);
      });
      $jogo.stickTrack.addEventListener('pointermove', e => {
        if ($jogo.stickDrag?.id === e.pointerId) $jogo.updatePowerFromStick(e.clientY);
      });
      $jogo.stickTrack.addEventListener('pointerup', e => $jogo.finishStickDrag(e, true));
      $jogo.stickTrack.addEventListener('pointercancel', e => $jogo.finishStickDrag(e, false));
      $jogo.stickTrack.addEventListener('lostpointercapture', e => {
        if ($jogo.stickDrag?.id === e.pointerId) $jogo.cancelStickDrag();
      });
      window.addEventListener('blur', () => {
        $jogo.heldDir = null;
        if($jogo.turnLocked()) return;
        $jogo.resetPowerControl();
        if ($jogo.stickDrag || $jogo.shotPower > 0) $jogo.cancelStickDrag();
        $jogo.clearAimPointer();
      });
      $jogo.stickTrack.addEventListener('keydown', e => {
        if (!$jogo.canPrepareShot() || $jogo.stickDrag || $jogo.turnLocked()) return;
        const max=cueProfile().powerMax, pct=Math.round($jogo.shotPower*max);
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); $jogo.cancelStickDrag(true); return; }
        if (e.key === 'Enter' || e.code === 'Space') {
          e.preventDefault(); e.stopPropagation();
          if ($jogo.shotPower > 0) $jogo.shoot();
          return;
        }
        if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End'].includes(e.key)) {
          e.preventDefault(); e.stopPropagation();
          const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : e.key === 'PageDown' ? 10 : e.key === 'PageUp' ? -10 : 0;
          $jogo.shotPower = $jogo.clamp(e.key === 'Home' ? 0 : e.key === 'End' ? max : pct + step, 0, max) / max;
          $jogo.syncPowerUI();
        }
      });
      window.addEventListener('keydown', e => {
        if (!$jogo.anglePopover.classList.contains('hidden')) {
          if(e.key==='Escape'){e.preventDefault();$jogo.closeElevationModal();}
          return;
        }
        if (e.key === 'Escape' && !$jogo.turnLocked() && ($jogo.stickDrag || $jogo.shotPower > 0)) {
          e.preventDefault();
          $jogo.resetPowerControl();
          $jogo.cancelStickDrag(true);
          return;
        }
        if (e.target && /INPUT|BUTTON|TEXTAREA/.test(e.target.tagName)) return;
        if (!$jogo.startScreen.classList.contains('hidden') || $jogo.turnLocked()) return;
        if (e.code === 'Space') {
          e.preventDefault();
          if (!$jogo.stickDrag && !$jogo.isMoving && !$jogo.gameOver) {
            if ($jogo.shotPower > 0) $jogo.shoot();
          }
          return;
        }
        if (!$jogo.isMoving && !$jogo.gameOver && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
          e.preventDefault();
          $jogo.aimAngle += (e.key === 'ArrowLeft' ? -1 : 1) * 0.00036;
        }
      });
      $jogo.draggingBigSpin = false;
      $jogo.bigSpinBall.addEventListener('pointerdown', e => {
        e.preventDefault();
        $jogo.draggingBigSpin = true;
        $jogo.bigSpinBall.setPointerCapture?.(e.pointerId);
        $jogo.updateBigSpinFromEvent(e);
      });
      $jogo.bigSpinBall.addEventListener('pointermove', e => {
        if (!$jogo.draggingBigSpin) return;
        $jogo.updateBigSpinFromEvent(e);
      });
      $jogo.bigSpinBall.addEventListener('pointerup', () => { $jogo.draggingBigSpin = false; });
      $jogo.bigSpinBall.addEventListener('pointercancel', () => { $jogo.draggingBigSpin = false; });
      $jogo.openSpinModalBtn.addEventListener('click', () => {
        if ($jogo.isMoving || $jogo.gameOver || $jogo.turnLocked()) return;
        $jogo.closeElevationModal(false);
        $jogo.spinModal.classList.remove('hidden');
      });
      $jogo.closeSpinModalBtn.addEventListener('click', () => $jogo.spinModal.classList.add('hidden'));
      $jogo.spinModal.addEventListener('click', e => {
        if (e.target === $jogo.spinModal) $jogo.spinModal.classList.add('hidden');
      });
      $jogo.resetSpinBtn.addEventListener('click', () => {
        if ($jogo.isMoving || $jogo.gameOver || $jogo.turnLocked()) return;
        $jogo.applySpinPosition(0, 0);
      });
      $jogo.angleCueBtn.addEventListener('click', () => {
        if ($jogo.isMoving || $jogo.gameOver || $jogo.turnLocked()) return;
        if(!$jogo.anglePopover.classList.contains('hidden')){$jogo.closeElevationModal();return;}
        $jogo.spinModal.classList.add('hidden');
        $jogo.heldDir=null;if($jogo.stickDrag)$jogo.cancelStickDrag();$jogo.clearAimPointer();$jogo.setAimingState(false);
        $jogo.anglePopover.classList.remove('hidden');
        $jogo.angleCueBtn.classList.add('active');
        $jogo.angleCueBtn.setAttribute('aria-expanded','true');
        $jogo.syncElevationUI();
        $jogo.elevationSlider.focus?.({preventScroll:true});
      });
      $jogo.closeAnglePopoverBtn.addEventListener('click', () => $jogo.closeElevationModal());
      $jogo.elevationSlider.addEventListener('input', () => {
        if ($jogo.isMoving || $jogo.turnLocked()) return;
        $jogo.cueElevation = Number($jogo.elevationSlider.value);
        $jogo.syncElevationUI();
      });
}
