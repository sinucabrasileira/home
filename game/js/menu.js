// Nome, modalidades, navegação inicial e escolha da mesa e bot.
// $jogo é o contexto compartilhado (não é uma variável global do navegador).
import { cancelConfronto, presentMatch, matchPortrait, presentBotSelection } from './confronto.js';
import { BOT_LEVELS, chooseBotPlayer, setBotAvatar } from './bot-perfis.js';
import { resetSeries, target, seriesLabel } from './series.js';
import { account, accountRequired } from './contas.js';
import { jogo as $jogo } from './estado.js';
import { botEntry, creditBalance, startBotEntry, abandonBotEntry, registerBotEntryButton, clearBotEntryButtons, syncCreditUI, validOnlineStake, canAffordOnlineStake, settleOnlineEntry, settleOnlineRank, ONLINE_MAX } from './creditos.js';

export function playerName(n) { if($jogo.competitionMatch?.spectator)return $jogo.competitionMatch.players[n].nome; if($jogo.matchType==='online' && $jogo.netNames) return $jogo.netNames[n]; return n === 1 ? ($jogo.profileName.value.trim() || 'Jogador 1') : $jogo.matchType === 'bot' ? ($jogo.botPlayer?.nome||'Adversário') : 'Jogador 2'; }

export function showMenuStep(id) {
        for(const name of ['stepHomeView','stepMatchTypeView','stepCompetitionNetwork','stepCompetitionOnline','stepCompetitionSetup','stepCompetitionRoom','stepCompetitionDashboard','stepOnlineChoice','stepModeView','stepTableView','botConfigBox','wsConfigBox']) {
          document.getElementById(name).classList.toggle('hidden',name!==id);
        }
        $jogo.startScreen.classList.remove('hidden');
        const card=$jogo.startScreen.querySelector('.start-card');
        if(card) card.scrollTop=0;
        syncCreditUI();
      }

export function openModeSelection() {
        if($jogo.competitionMatch?.remote){$jogo.skipSpectator?.();return;}
        $jogo.leaveCompetition?.();
        cancelConfronto();
        const leavingOnline=$jogo.matchType==='online'&&$jogo.netActive;
        if(leavingOnline) {
          if(!$jogo.seriesFinished)settleOnlineRank(false);
          settleOnlineEntry(false);
          $jogo.netMatchSend('leave');
        }
        abandonBotEntry();
        resetSeries(1);
        const seriesSelect=document.getElementById('seriesTarget');if(seriesSelect)seriesSelect.value='1';
        $jogo.stopOnline(leavingOnline);
        $jogo.onlineStake=0;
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
        $jogo.showMenuStep('stepHomeView');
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
        if(flow==='host')document.getElementById('onlineStake').value='0';
        document.getElementById('modeFlowBadge').textContent=flow==='host'?'Criar desafio online':flow==='bot'?'Jogadores Offline':'Local • 2 jogadores';
        $jogo.showMenuStep('stepModeView');
      }

export function showTableSelection() {
        document.getElementById('onlineStakeBox').classList.toggle('hidden',$jogo.menuFlow!=='host');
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
        for(const n of [1,2]){
          const photo=matchPortrait(n), name=$jogo['p'+n+'Name'], icon=document.getElementById('p'+n+'Icon');
          name.textContent=$jogo.playerName(n);
          setBotAvatar(icon,photo);
        }
        $jogo.p1Name.title=$jogo.p1Name.textContent+($jogo.netPlayer===1?' (você)':'');
        $jogo.p2Name.title=$jogo.p2Name.textContent+($jogo.netPlayer===2?' (você)':'');
      }

export function launchMatch(type,{drawBot=false,skipIntro=false}={}) {
        if($jogo.confrontoActive)return false;
        if(accountRequired()&&!account())return false;
        if(type==='bot'){
          if(!$jogo.competitionMatch&&!startBotEntry($jogo.botLevel)){
            $jogo.showToast('Saldo insuficiente para esta entrada.',3500);
            syncCreditUI();
            return false;
          }
        }else abandonBotEntry();
        resetSeries($jogo.seriesTarget);
        $jogo.rankSeriesSeq=0;
        if(type!=='online') $jogo.stopOnline();
        $jogo.matchType = type;
        $jogo.applyMatchTypeLabels();
        $jogo.startScreen.classList.add('hidden');
        if(!skipIntro&&(type==='bot'||type==='online'))presentMatch(type,drawBot);
        $jogo.initGame();
        syncCreditUI();
        return true;
      }

function stakeInput(){
  const raw=document.getElementById('onlineStake')?.value;
  return raw===''||raw==null?NaN:Number(raw);
}
export function refreshOnlineStakeUI(){
  const field=document.getElementById('onlineStake'),info=document.getElementById('onlineStakeInfo');
  if(field&&info){
    const n=stakeInput(),balance=creditBalance(),valid=validOnlineStake(n),ok=valid&&n<=balance;
    field.max=String(Math.min(ONLINE_MAX,balance));field.setAttribute('aria-invalid',String(!ok));
    info.classList.toggle('stake-error',!ok);
    info.textContent=!valid?'Digite 0 para jogar de graça ou um valor inteiro a partir de 10.':!ok?'Saldo insuficiente. Você tem '+balance.toLocaleString('pt-BR')+' fichas.':n===0?'Sem aposta · Saldo: '+balance.toLocaleString('pt-BR')+' fichas.':'Prêmio total: '+(n*2).toLocaleString('pt-BR')+' fichas · Saldo: '+balance.toLocaleString('pt-BR');
    for(const btn of document.querySelectorAll('[data-table]'))btn.disabled=$jogo.menuFlow==='host'&&!ok;
  }
  const o=$jogo.netOffer;
  if($jogo.netRole==='guest'&&o&&!$jogo.netWaiting&&!$jogo.netActive){
    const ok=canAffordOnlineStake(o.stake),wallet=document.getElementById('peerOfferWallet');
    document.getElementById('peerAccept').disabled=!ok;
    wallet.classList.toggle('stake-error',!ok);
    wallet.textContent='Seu saldo: '+creditBalance().toLocaleString('pt-BR')+' fichas'+(ok?'':' · Saldo insuficiente.');
  }
}
$jogo.refreshOnlineStakeUI=refreshOnlineStakeUI;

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
      document.getElementById('onlineStake')?.addEventListener('input',refreshOnlineStakeUI);
      document.querySelectorAll('[data-table]').forEach(btn=>btn.addEventListener('click',()=>{
        if($jogo.menuFlow==='host'){
          const n=stakeInput();
          if(!canAffordOnlineStake(n)){refreshOnlineStakeUI();return;}
          $jogo.onlineStake=n;
        }
        $jogo.seriesTarget=target(document.getElementById('seriesTarget')?.value);
        $jogo.setTableDifficulty(btn.dataset.table);
        if($jogo.menuFlow==='host') $jogo.enterPeerLobby('host');
        else if($jogo.menuFlow==='bot') {
          document.getElementById('botConditions').textContent=$jogo.modeName($jogo.gameMode)+' • '+$jogo.tableNames[$jogo.tableDifficulty]+' • '+seriesLabel();
          $jogo.showMenuStep('botConfigBox');
        } else if($jogo.menuFlow==='local') $jogo.launchMatch('local');
      }));
      document.getElementById('backFromTable').addEventListener('click',()=>$jogo.showMenuStep('stepModeView'));
      $jogo.backToModeBtn.addEventListener('click',()=>$jogo.menuFlow==='host'?$jogo.openOnlineChoice():$jogo.showMenuStep('stepMatchTypeView'));
      $jogo.chooseOnlineBtn.addEventListener('click',()=>$jogo.openOnlineChoice());
      document.getElementById('createChallengeBtn').addEventListener('click',()=>$jogo.chooseModeFlow('host'));
      document.getElementById('joinChallengeBtn').addEventListener('click',()=>$jogo.enterPeerLobby('guest'));
      document.getElementById('backFromOnline').addEventListener('click',()=>$jogo.showMenuStep('stepMatchTypeView'));
      document.getElementById('backFromBot').addEventListener('click',$jogo.showTableSelection);
      document.getElementById('backFromPeer').addEventListener('click',()=>{
        if($jogo.menuFlow==='host'){$jogo.stopOnline();$jogo.showTableSelection();} else $jogo.openOnlineChoice();
      });
      $jogo.$peer('peerNew').addEventListener('click',()=>{$jogo.stopOnline();$jogo.openPeerLobby();});
}

export function renderBotSelection(){
  const grid=document.getElementById('botGrid');grid.textContent='';clearBotEntryButtons();
  BOT_LEVELS.forEach((profile,i)=>{
    const level=i+1,stake=botEntry(level);
    const btn=document.createElement('button');btn.type='button';
    btn.className='bot-choice bot-level-card bot-level-'+profile.id;
    const name=document.createElement('strong');
    name.className='bot-card-name';name.textContent=profile.nome;
    const amount=document.createElement('span');amount.className='bot-card-amount';
    const caption=document.createElement('small');caption.textContent='Aposte';
    const number=document.createElement('span');number.className='bot-card-number';number.textContent=stake.toLocaleString('pt-BR');
    amount.appendChild(caption);amount.appendChild(number);
    btn.setAttribute('aria-label',profile.nome+' — aposte '+stake+' fichas');
    btn.appendChild(name);btn.appendChild(amount);
    registerBotEntryButton(btn,level);
    btn.addEventListener('click',()=>{
      const start=()=>{
        if($jogo.confrontoActive||document.getElementById('botConfigBox').classList.contains('hidden'))return;
        if(creditBalance()<stake){syncCreditUI();return;}
        chooseBotPlayer(level);presentBotSelection(()=>$jogo.launchMatch('bot',{skipIntro:true}));
      };
      if($jogo.botCatalogPending)$jogo.botCatalogPending.then(start);else start();
    });
    grid.appendChild(btn);
  });
  syncCreditUI();
}
export function vincularEscolhaAdversario(){
  $jogo.renderBotSelection=renderBotSelection;renderBotSelection();
  $jogo.chooseLocalBtn.addEventListener('click', () => $jogo.chooseModeFlow('local'));
}
