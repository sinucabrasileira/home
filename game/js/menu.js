// Nome, modalidades, navegação inicial e escolha da mesa e bot.
// $jogo é o contexto compartilhado (não é uma variável global do navegador).
import { jogo as $jogo } from './estado.js';

export function playerName(n) { if($jogo.matchType==='online' && $jogo.netNames) return $jogo.netNames[n]; return n === 1 ? ($jogo.profileName.value.trim() || 'Jogador 1') : $jogo.matchType === 'bot' ? $jogo.botNames[$jogo.botLevel-1] : 'Jogador 2'; }

export function showMenuStep(id) {
        for(const name of ['stepMatchTypeView','stepOnlineChoice','stepModeView','stepTableView','botConfigBox','wsConfigBox']) {
          document.getElementById(name).classList.toggle('hidden',name!==id);
        }
        $jogo.startScreen.classList.remove('hidden');
        const card=$jogo.startScreen.querySelector('.start-card');
        if(card) card.scrollTop=0;
      }

export function openModeSelection() {
        if($jogo.netActive) $jogo.netMatchSend('leave');
        $jogo.stopOnline();
        $jogo.matchType='local';
        clearTimeout($jogo.botThinkTimer);
        $jogo.botAimPlan=null;
        $jogo.resetPowerControl();
        $jogo.cancelStickDrag();
        $jogo.clearAimPointer();
        $jogo.isMoving = false;
        $jogo.setAimingState(false);
        $jogo.gameOverModal.classList.add('hidden');
        $jogo.menuFlow='';
        document.getElementById('onlineNotice').textContent='';
        $jogo.showMenuStep('stepMatchTypeView');
      }

export function openOnlineChoice(message='') {
        $jogo.stopOnline();
        $jogo.menuFlow='';
        document.getElementById('onlineNotice').textContent=message;
        $jogo.showMenuStep('stepOnlineChoice');
      }

export function chooseModeFlow(flow) {
        $jogo.stopOnline();
        $jogo.menuFlow=flow;
        document.getElementById('modeFlowBadge').textContent=flow==='host'?'Criar desafio online':flow==='bot'?'Contra bot':'Local • 2 jogadores';
        $jogo.showMenuStep('stepModeView');
      }

export function showTableSelection() {
        $jogo.selectedModeBadge.textContent=$jogo.modeName($jogo.gameMode);
        $jogo.showMenuStep('stepTableView');
      }

export function enterPeerLobby(role) {
        $jogo.stopOnline();
        $jogo.menuFlow=role;
        document.getElementById('peerHostControls').classList.toggle('hidden',role!=='host');
        document.getElementById('peerGuestControls').classList.toggle('hidden',role!=='guest');
        document.getElementById('peerLobbyTitle').textContent=role==='host'?'Seu desafio online':'Entrar em desafio';
        document.getElementById('peerTarget').value='';
        $jogo.showMenuStep('wsConfigBox');
        $jogo.openPeerLobby();
      }

export function applyMatchTypeLabels() {
        if ($jogo.matchType === 'bot') {
          $jogo.p1Name.textContent = $jogo.playerName(1);
          $jogo.p2Name.textContent = `${$jogo.playerName(2)} • N${$jogo.botLevel}`;
          $jogo.p2Icon.textContent = '🤖';
        } else if ($jogo.matchType === 'online') {
          $jogo.p1Name.textContent = $jogo.playerName(1);
          $jogo.p2Name.textContent = $jogo.playerName(2);
          if($jogo.netPlayer===1) $jogo.p1Name.textContent += " (você)";
          if($jogo.netPlayer===2) $jogo.p2Name.textContent += " (você)";
          $jogo.p2Icon.textContent = '🌐';
        } else {
          $jogo.p1Name.textContent = $jogo.playerName(1);
          $jogo.p2Name.textContent = 'Jogador 2';
          $jogo.p2Icon.textContent = '🤠';
        }
      }

export function launchMatch(type) {
        if(type!=='online') $jogo.stopOnline();
        $jogo.matchType = type;
        $jogo.applyMatchTypeLabels();
        $jogo.startScreen.classList.add('hidden');
        $jogo.initGame();
      }

export function chooseTableFor(mode){ $jogo.gameMode=mode; $jogo.showTableSelection(); }

Object.assign($jogo, { playerName, showMenuStep, openModeSelection, openOnlineChoice, chooseModeFlow, showTableSelection, enterPeerLobby, applyMatchTypeLabels, launchMatch, chooseTableFor });

export function iniciarPerfil() {
      $jogo.profileName = document.getElementById('profileName');
      try { $jogo.profileName.value = localStorage.getItem('sinucaPlayerName') || ''; } catch (_) {}
      $jogo.profileName.addEventListener('input', () => { try { localStorage.setItem('sinucaPlayerName', $jogo.profileName.value.trim()); } catch (_) {} });
}

export function iniciarElementosMenu() {
      $jogo.startScreen = document.getElementById('startScreen');
      $jogo.selectedModeBadge = document.getElementById('selectedModeBadge');
      $jogo.selectBolinhoBtn = document.getElementById('selectBolinhoBtn');
      $jogo.selectParImparBtn = document.getElementById('selectParImparBtn');
      $jogo.chooseOnlineBtn = document.getElementById('chooseOnlineBtn');
      $jogo.chooseBotBtn = document.getElementById('chooseBotBtn');
      $jogo.chooseLocalBtn = document.getElementById('chooseLocalBtn');
      $jogo.backToModeBtn = document.getElementById('backToModeBtn');
      $jogo.wsConfigBox = document.getElementById('wsConfigBox');
      $jogo.wsStatusText = document.getElementById('wsStatusText');
}

export function iniciarFluxoMenu() {
      $jogo.menuFlow = '';
}

export function vincularMenuInicial() {
      $jogo.selectBolinhoBtn.addEventListener('click', () => $jogo.chooseTableFor('bolinho'));
      $jogo.selectParImparBtn.addEventListener('click', () => $jogo.chooseTableFor('par_impar'));
      document.querySelectorAll('[data-table]').forEach(btn=>btn.addEventListener('click',()=>{
        $jogo.setTableDifficulty(btn.dataset.table);
        if($jogo.menuFlow==='host') $jogo.enterPeerLobby('host');
        else if($jogo.menuFlow==='bot') {
          document.getElementById('botConditions').textContent=$jogo.modeName($jogo.gameMode)+' • '+$jogo.tableNames[$jogo.tableDifficulty];
          $jogo.showMenuStep('botConfigBox');
        } else if($jogo.menuFlow==='local') $jogo.launchMatch('local');
      }));
      document.getElementById('backFromTable').addEventListener('click',()=>$jogo.showMenuStep('stepModeView'));
      $jogo.backToModeBtn.addEventListener('click',()=>$jogo.menuFlow==='host'?$jogo.openOnlineChoice():$jogo.openModeSelection());
      $jogo.chooseOnlineBtn.addEventListener('click',()=>$jogo.openOnlineChoice());
      document.getElementById('createChallengeBtn').addEventListener('click',()=>$jogo.chooseModeFlow('host'));
      document.getElementById('joinChallengeBtn').addEventListener('click',()=>$jogo.enterPeerLobby('guest'));
      document.getElementById('backFromOnline').addEventListener('click',$jogo.openModeSelection);
      document.getElementById('backFromBot').addEventListener('click',$jogo.showTableSelection);
      document.getElementById('backFromPeer').addEventListener('click',()=>{
        if($jogo.menuFlow==='host'){$jogo.stopOnline();$jogo.showTableSelection();} else $jogo.openOnlineChoice();
      });
      $jogo.$peer('peerNew').addEventListener('click',()=>{$jogo.stopOnline();$jogo.openPeerLobby();});
}

export function vincularEscolhaAdversario() {
      $jogo.botNames.forEach((name,i) => { const btn=document.createElement('button'); btn.type='button'; btn.className='bot-choice'; btn.textContent=`Nível ${i+1} — ${name}`; btn.addEventListener('click',()=>{$jogo.botLevel=i+1;$jogo.launchMatch('bot');}); document.getElementById('botGrid').appendChild(btn); });
      $jogo.chooseLocalBtn.addEventListener('click', () => $jogo.chooseModeFlow('local'));
}
