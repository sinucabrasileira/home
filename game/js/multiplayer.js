import { safeRP } from './ranking.js';
import { MAX_CUE_ELEVATION } from './limites.js';
// Sinalização PeerJS, convites, sincronização e revanche.
// $jogo é o contexto compartilhado (não é uma variável global do navegador).
import { localPortrait, safePeerPhoto, onlineConfrontoReady, renderConfirmationCard, showMatchConfirmation, currentMatchTerms, cancelConfronto } from './confronto.js';
import { jogo as $jogo } from './estado.js';
import { target, TARGETS, resetSeries, pendingSeries, seriesLabel } from './series.js';
import { botEntry, creditBalance, validOnlineStake, canAffordOnlineStake, reserveOnlineEntry, commitOnlineEntry, refundOnlineEntry, settleOnlineEntry, settleOnlineRank, isOnlineReserved } from './creditos.js';
import { cueById, cueProfile, setCueForPlayer } from './tacos.js';
import { placementEntitled, legalCuePosition, applyCuePosition, clearPlacementMode } from './reposicao.js';
import { receiveAimPreview, resetOpponentPreview } from './adversario.js';

export function onlineCode() {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        return Array.from(crypto.getRandomValues(new Uint8Array(6)), n => chars[n % chars.length]).join('');
      }

export function turnLocked() {
        return !!$jogo.competitionPaused || !!$jogo.competitionMatch?.spectator || !!$jogo.confrontoActive || ($jogo.matchType === 'bot' && $jogo.currentPlayer === 2) ||
          ($jogo.matchType === 'online' && (!$jogo.netActive || !$jogo.netConn?.open || $jogo.netWaiting || $jogo.netRematch || $jogo.currentPlayer !== $jogo.netPlayer));
      }

export function netSend(type, fields = {}) {
        if (!$jogo.netConn?.open) return false;
        try { $jogo.netConn.send({v:5,type, ...fields}); return true; }
        catch (_) { $jogo.netLost('Falha na conexão.'); return false; }
      }

export function netMatchSend(type, fields = {}) { return $jogo.netSend(type,{match:$jogo.netMatch,...fields}); }

export function netTimer(ms, fn) {
        clearTimeout($jogo.netTimeout);
        $jogo.netTimeout = setTimeout(fn, ms);
      }

export function hideOffer() {
        $jogo.$peer('peerOffer').classList.add('hidden');
        $jogo.$peer('peerAccept').disabled = false;
        $jogo.$peer('peerDecline').disabled = false;
      }

export function refreshPeerLobby() {
        $jogo.$peer('peerCode').value = $jogo.netPeer?.open ? $jogo.netCode : '';
        $jogo.$peer('peerCopy').disabled = !$jogo.netPeer?.open;
        $jogo.$peer('peerSearch').disabled = $jogo.menuFlow!=='guest' || !$jogo.netPeer?.open || !!$jogo.netConn;
        $jogo.$peer('peerRetry').classList.toggle('hidden',$jogo.menuFlow!=='guest' || !!$jogo.netPeer);
        $jogo.$peer('peerNew').disabled = false;
        $jogo.$peer('peerOwnConditions').textContent = $jogo.modeName($jogo.gameMode)+' • '+$jogo.tableNames[$jogo.tableDifficulty]+' • '+seriesLabel()+' • '+stakeTerms($jogo.onlineStake||0);
      }


function stakeTerms(stake){
  return stake===0?'Sem aposta':stake.toLocaleString('pt-BR')+' fichas por jogador • Prêmio total: '+(stake*2).toLocaleString('pt-BR')+' fichas';
}

export function closeConnection(graceful=false) {
        if($jogo.matchType==='online'&&$jogo.confrontoActive)cancelConfronto();
        const refunded=refundOnlineEntry();
        resetOpponentPreview();
        clearTimeout($jogo.netTimeout);
        const c = $jogo.netConn;
        $jogo.netConn = null;
        $jogo.netRole = ''; $jogo.netOffer = null; $jogo.netMatch = ''; $jogo.netWaiting = false; $jogo.netActive = false; $jogo.netRematch = false;
        $jogo.hideOffer();
        if (c) { const close=()=>{try{c.close();}catch(_){}};if(graceful)setTimeout(close,400);else close(); }
        $jogo.refreshPeerLobby();
        return refunded;
      }

export function stopOnline(graceful=false) {
        $jogo.closeConnection(graceful);
        const p = $jogo.netPeer;
        $jogo.netPeer = null; $jogo.netCode = ''; $jogo.netMatch = ''; $jogo.netNames = null; $jogo.netPhotos=null; $jogo.netRanks=null; $jogo.netPlayer = 0;
        if(p){const destroy=()=>{try{p.destroy();}catch(_){}};if(graceful)setTimeout(destroy,500);else destroy();}
        $jogo.refreshPeerLobby();
      }

export function netLost(msg) {
        if($jogo.competitionMatch){$jogo.competitionLost?.(msg);return;}
        const playing = $jogo.matchType === 'online' && $jogo.startScreen.classList.contains('hidden');
        const refunded=$jogo.closeConnection();
        if(refunded)msg+=' Entrada devolvida: nega sem resultado confirmado.';
        if (playing && $jogo.gameOver && $jogo.seriesFinished) {
          // O resultado já foi definido: não esconda o placar final se
          // o adversário sair depois da desistência.
          $jogo.updateHUD();
          $jogo.showToast(msg,5000);
        } else if (playing) {
          $jogo.isMoving = false;
          $jogo.resetPowerControl();
          $jogo.cancelStickDrag(true);
          $jogo.clearAimPointer();
          $jogo.updateHUD();
          $jogo.openModeSelection();
          $jogo.showToast(msg+' Volte ao modo online para um novo desafio.',5000);
          // O menu sobrepõe o toast da mesa; mantenha a mensagem também no lobby.
          $jogo.openOnlineChoice(msg);
        }
        $jogo.peerStatus(msg);
      }

export function openPeerLobby() {
        if ($jogo.netPeer) { $jogo.refreshPeerLobby(); return; }
        if (typeof Peer === 'undefined') {
          $jogo.peerStatus('PeerJS indisponível. Verifique sua internet e recarregue a página.');
          return;
        }
        $jogo.netCode = $jogo.onlineCode();
        $jogo.peerStatus($jogo.menuFlow==='host'?'Gerando seu código e conectando…':'Conectando para consultar desafios…');
        let p;
        try { p = new Peer($jogo.PEER_PREFIX+$jogo.netCode, {debug:0}); }
        catch (_) { $jogo.refreshPeerLobby(); $jogo.peerStatus('Não foi possível iniciar o PeerJS.'); return; }
        $jogo.netPeer = p;
        $jogo.refreshPeerLobby();
        $jogo.netTimer(15000, () => { if($jogo.netPeer===p && !p.open) { $jogo.stopOnline(); $jogo.peerStatus('Tempo de conexão esgotado. Tente reconectar.'); } });
        p.on('open', () => {
          if ($jogo.netPeer !== p) return;
          clearTimeout($jogo.netTimeout);
          $jogo.refreshPeerLobby();
          $jogo.peerStatus($jogo.menuFlow==='host'?'Compartilhe seu código e aguarde o adversário.':'Informe o código do adversário.');
        });
        p.on('connection', c => {
          if ($jogo.netPeer !== p || $jogo.menuFlow!=='host' || $jogo.netConn || $jogo.wsConfigBox.classList.contains('hidden') || $jogo.startScreen.classList.contains('hidden')) {
            c.on('open', () => { try { c.send({v:1,type:'busy'}); } catch (_) {} setTimeout(()=>c.close(),500); });
            return;
          }
          $jogo.attachPeerConnection(c,'host');
        });
        p.on('error', err => {
          if ($jogo.netPeer !== p) return;
          if (err.type === 'unavailable-id') {
            $jogo.stopOnline(); $jogo.openPeerLobby(); return;
          }
          if (err.type === 'peer-unavailable' && $jogo.netRole === 'guest') { $jogo.netLost('Código não encontrado ou jogador indisponível.'); return; }
          if ($jogo.netActive && $jogo.netConn?.open) return; // sinalização não encerra um DataChannel ativo
          if ($jogo.netConn) $jogo.netLost('Não foi possível conectar ao adversário. Tente novamente.');
          else { $jogo.stopOnline(); $jogo.peerStatus('Não foi possível conectar ao serviço PeerJS. Tente novamente.'); }
        });
        p.on('disconnected', () => {
          if($jogo.netPeer!==p) return;
          if($jogo.netConn?.open) return;
          $jogo.stopOnline(); $jogo.peerStatus('Serviço de conexão desconectado. Tente novamente.');
        });
        p.on('close', () => { if($jogo.netPeer===p) { $jogo.netLost('Conexão encerrada.'); $jogo.stopOnline(); } });
      }

export function searchPeer() {
        const code = $jogo.$peer('peerTarget').value.trim().toUpperCase();
        if (!/^[A-Z0-9]{6}$/.test(code)) { $jogo.peerStatus('Digite exatamente seis letras ou números.'); return; }
        if (code === $jogo.netCode) { $jogo.peerStatus('Informe o código de outro jogador.'); return; }
        if ($jogo.menuFlow!=='guest' || !$jogo.netPeer?.open || $jogo.netConn) return;
        $jogo.peerStatus('Consultando condições de '+code+'…');
        try { $jogo.attachPeerConnection($jogo.netPeer.connect($jogo.PEER_PREFIX+code,{reliable:true,serialization:'json'}),'guest'); }
        catch (_) { $jogo.netLost('Não foi possível consultar esse código.'); }
      }

export function attachPeerConnection(c, role) {
        $jogo.netConn = c; $jogo.netRole = role;
        $jogo.refreshPeerLobby();
        $jogo.netTimer(15000,()=>$jogo.netLost('Tempo de conexão esgotado.'));
        c.on('open', () => {
          if($jogo.netConn!==c) return;
          if(role==='guest') $jogo.netSend('query',{name:$jogo.localName(),photo:safePeerPhoto(localPortrait().foto),rp:localPortrait().rp});
          else $jogo.peerStatus('Um jogador está consultando seu desafio…');
        });
        c.on('data', data => {
          if($jogo.netConn!==c || !data || typeof data.type!=='string') return;
          if(data.v!==5){ $jogo.netLost('Versões diferentes do jogo. Atualizem a página antes de jogar.'); return; }
          try { $jogo.receivePeer(data); } catch(e) { console.error('PeerJS partida:',e); $jogo.netLost('Dados de partida incompatíveis.'); }
        });
        c.on('close', () => { if($jogo.netConn===c) $jogo.netLost($jogo.netRole==='guest' && !$jogo.netOffer && !$jogo.netActive ? 'Consulta encerrada. Consulte outro código.' : 'O adversário saiu ou perdeu a conexão.'); });
        c.on('error', () => { if($jogo.netConn===c) $jogo.netLost('Erro na conexão com o adversário.'); });
      }

// Exibe as condições em linhas legíveis, sem interpretar nomes remotos como HTML.
function renderChallengeOffer(offer){
  renderConfirmationCard($jogo.$peer('peerOfferText'),{
    person:{nome:offer.host,foto:offer.hostPhoto,rp:offer.hostRP},stake:offer.stake,
    mode:offer.mode,table:offer.table,target:offer.target
  });
}

export function receivePeer(d) {
        if(d.type==='unavailable'&&!$jogo.netActive){$jogo.netLost('O anfitrião não tem saldo disponível ou cancelou o desafio.');return;}
        if(d.type==='busy') { $jogo.netLost('Esse jogador está ocupado.'); return; }
        if(d.type==='decline' && !$jogo.netActive) { $jogo.netLost('O desafio foi recusado. Seu código continua disponível.'); return; }
        if(d.type==='query' && $jogo.netRole==='host' && !$jogo.netOffer && !$jogo.netActive) {
          const stake=$jogo.onlineStake||0;
          if(!canAffordOnlineStake(stake)){$jogo.netSend('unavailable');$jogo.netLost('Saldo insuficiente para este desafio.');return;}
          $jogo.netOffer={id:$jogo.onlineCode(),host:$jogo.localName(),guest:$jogo.cleanName(d.name),mode:$jogo.gameMode,table:$jogo.tableDifficulty,target:target($jogo.seriesTarget),stake,hostPhoto:safePeerPhoto(localPortrait().foto),guestPhoto:safePeerPhoto(d.photo),hostRP:localPortrait().rp,guestRP:safeRP(d.rp)};
          $jogo.peerStatus($jogo.netOffer.guest+' está avaliando seu desafio.');
          $jogo.netSend('offer',{offer:$jogo.netOffer});
          $jogo.netTimer(90000,()=>$jogo.netLost('O convite expirou.'));
          return;
        }
        if(d.type==='offer' && $jogo.netRole==='guest' && !$jogo.netOffer && !$jogo.netActive) {
          const o=d.offer;
          if(!o || !$jogo.validMode(o.mode) || !$jogo.validTable(o.table) || typeof o.id!=='string' || !TARGETS.includes(o.target) || !validOnlineStake(o.stake)) return;
          $jogo.netOffer={id:o.id,host:$jogo.cleanName(o.host),guest:$jogo.localName(),mode:o.mode,table:o.table,target:o.target,stake:o.stake,hostPhoto:safePeerPhoto(o.hostPhoto),guestPhoto:safePeerPhoto(localPortrait().foto),hostRP:safeRP(o.hostRP),guestRP:localPortrait().rp};
          renderChallengeOffer($jogo.netOffer);
          $jogo.$peer('peerOffer').classList.remove('hidden');
          $jogo.refreshOnlineStakeUI?.();
          $jogo.peerStatus('Confira as condições e aceite ou recuse.');
          $jogo.netTimer(90000,()=>$jogo.netLost('O convite expirou.'));
          return;
        }
        if(d.type==='accept' && $jogo.netRole==='host' && $jogo.netOffer && !$jogo.netActive && !$jogo.netMatch && d.offer===$jogo.netOffer.id && d.stake===$jogo.netOffer.stake) {
          $jogo.onlineStake=$jogo.netOffer.stake;
          if(!reserveOnlineEntry($jogo.onlineStake)){$jogo.netSend('unavailable');$jogo.netLost('Não foi possível reservar as fichas do desafio.');return;}
          $jogo.netNames={1:$jogo.netOffer.host,2:$jogo.cleanName(d.name)};
          $jogo.netPhotos={1:$jogo.netOffer.hostPhoto,2:safePeerPhoto(d.photo)||$jogo.netOffer.guestPhoto};
          $jogo.netRanks={1:$jogo.netOffer.hostRP,2:$jogo.netOffer.guestRP};
          $jogo.seriesTarget=$jogo.netOffer.target; $jogo.gameMode=$jogo.netOffer.mode; $jogo.setTableDifficulty($jogo.netOffer.table);
          $jogo.netPlayer=1; $jogo.netMatch=$jogo.onlineCode()+$jogo.onlineCode(); $jogo.netSeq=0; $jogo.netWaiting=true;
          if(!$jogo.launchMatch('online')){$jogo.netLost('Não foi possível iniciar o desafio.');return;}
          if(!$jogo.netMatchSend('start',{offer:$jogo.netOffer.id,names:$jogo.netNames,mode:$jogo.gameMode,table:$jogo.tableDifficulty,stake:$jogo.onlineStake,state:$jogo.onlineSnapshot()}))return;
          $jogo.netTimer(15000,()=>$jogo.netLost('O adversário não confirmou o início.'));
          return;
        }
        if(d.type==='start' && $jogo.netRole==='guest' && $jogo.netOffer && $jogo.netWaiting && !$jogo.netMatch && d.offer===$jogo.netOffer.id &&
           d.mode===$jogo.netOffer.mode && d.table===$jogo.netOffer.table && d.stake===$jogo.netOffer.stake && typeof d.match==='string') {
          $jogo.onlineStake=$jogo.netOffer.stake;
          $jogo.netNames={1:$jogo.netOffer.host,2:$jogo.netOffer.guest}; $jogo.netPhotos={1:$jogo.netOffer.hostPhoto,2:$jogo.netOffer.guestPhoto}; $jogo.netRanks={1:$jogo.netOffer.hostRP,2:$jogo.netOffer.guestRP}; $jogo.netPlayer=2; $jogo.netMatch=d.match; $jogo.netSeq=0;
          $jogo.seriesTarget=$jogo.netOffer.target; $jogo.gameMode=d.mode; $jogo.setTableDifficulty(d.table);
          if(!$jogo.launchMatch('online')){$jogo.netLost('Não foi possível iniciar o desafio.');return;} $jogo.applyOnlineSnapshot(d.state);
          if(!$jogo.confrontoActive)$jogo.netMatchSend('ready');
          $jogo.netTimer(15000,()=>$jogo.netLost('O anfitrião não confirmou o início.'));
          return;
        }
        if(!$jogo.netMatch || d.match!==$jogo.netMatch) return;
        if(d.type==='ready' && $jogo.netRole==='host' && !$jogo.netActive) {
          if(!commitOnlineEntry($jogo.onlineStake)){$jogo.netLost('Entrada não confirmada.');return;}
          clearTimeout($jogo.netTimeout); $jogo.netWaiting=false; $jogo.netActive=true; if(!$jogo.netMatchSend('go'))return;
          onlineConfrontoReady(); $jogo.updateHUD(); $jogo.showToast('Conectado! Você começa a partida.',3500); return;
        }
        if(d.type==='go' && $jogo.netRole==='guest' && !$jogo.netActive) {
          if(!commitOnlineEntry($jogo.onlineStake)){$jogo.netLost('Entrada não confirmada.');return;}
          clearTimeout($jogo.netTimeout); $jogo.netWaiting=false; $jogo.netActive=true;
          onlineConfrontoReady(); $jogo.updateHUD(); $jogo.showToast('Conectado! '+$jogo.playerName(1)+' começa a partida.',3500); return;
        }
        if(!$jogo.netActive) return;
        if(d.type==='resign' && $jogo.netRole==='host') {
          // O remetente desta conexão é J2. Não aceite identidade ou
          // vencedor informado pelo cliente; o anfitrião decide.
          if(!$jogo.seriesFinished){
            clearTimeout($jogo.netTimeout);
            $jogo.netWaiting=false;$jogo.netRematch=false;
            $jogo.finishResignation(2);
          }
          $jogo.netMatchSend('state',{seq:$jogo.netSeq,state:$jogo.onlineSnapshot()});
          return;
        }
        if(d.type==='aim-preview'){receiveAimPreview(d);return;}
        // A posição só pode ser alterada pelo jogador da vez, dentro da
        // região autorizada e antes de o anfitrião iniciar a tacada.
        if(d.type==='cue-place-request' && $jogo.netRole==='host') {
          if(d.seq===$jogo.netSeq && $jogo.currentPlayer===2 && !$jogo.isMoving &&
             !$jogo.gameOver && !$jogo.netRematch && placementEntitled() && applyCuePosition(d.x,d.y)) return;
          if(!$jogo.isMoving) $jogo.netMatchSend('state',{seq:$jogo.netSeq,state:$jogo.onlineSnapshot()});
          return;
        }
        if(d.type==='cue-place' && $jogo.netRole==='guest') {
          if(d.seq===$jogo.netSeq && $jogo.currentPlayer===1 && !$jogo.isMoving &&
             !$jogo.gameOver && placementEntitled()) applyCuePosition(d.x,d.y);
          return;
        }
        if(d.type==='shot-request' && $jogo.netRole==='host') {
          if($jogo.competitionPaused || d.seq!==$jogo.netSeq || $jogo.currentPlayer!==2 || $jogo.isMoving || $jogo.gameOver || $jogo.netRematch || !$jogo.validShot(d.shot)) {
            if(!$jogo.isMoving) $jogo.netMatchSend('state',{seq:$jogo.netSeq,state:$jogo.onlineSnapshot()});
            return;
          }
          $jogo.loadShot(d.shot); $jogo.shoot(true); return;
        }
        if(d.type==='shot-start' && $jogo.netRole==='guest' && d.seq===$jogo.netSeq+1 && $jogo.validShot(d.shot)) {
          clearTimeout($jogo.netTimeout);
          $jogo.netSeq=d.seq; $jogo.netWaiting=true;
          $jogo.loadShot(d.shot);
          $jogo.shoot(true); 
          $jogo.netTimer(90000,()=>$jogo.netLost('A partida deixou de receber atualizações.'));
          return;
        }
        if(d.type==='state' && $jogo.netRole==='guest' && d.seq>=$jogo.netSeq) {
          clearTimeout($jogo.netTimeout); $jogo.netSeq=d.seq; $jogo.netWaiting=false; 
          $jogo.applyOnlineSnapshot(d.state); return;
        }
        if(d.type==='rematch-offer') {
          if($jogo.competitionMatch&&$jogo.seriesFinished)return;
          if($jogo.isMoving || ($jogo.netWaiting && !$jogo.netRematch)) { $jogo.netMatchSend('rematch-no'); return; }
          if($jogo.confrontoActive){$jogo.netMatchSend('rematch-no');return;}
          if(($jogo.seriesTarget>1||$jogo.onlineStake>0)&&!$jogo.gameOver){$jogo.netMatchSend('rematch-no');return;}
          if(pendingSeries()||$jogo.netRematch){acceptOnlineRematch();return;}
          const c=$jogo.netConn,match=$jogo.netMatch;
          const valid=()=>($jogo.netConn===c&&$jogo.netMatch===match&&$jogo.netActive&&!!c?.open&&!$jogo.netRematch);
          const refuse=()=>{if(valid()){clearTimeout($jogo.netTimeout);$jogo.netMatchSend('rematch-no');}};
          showMatchConfirmation({...currentMatchTerms(),title:'Pedido de revanche',acceptLabel:'Aceitar',backLabel:'Recusar',
            note:'O adversário solicitou uma nova disputa com as mesmas condições.',
            valid,onCancel:refuse,onConfirm:()=>{acceptOnlineRematch();}});
          $jogo.netTimer(85000,()=>{if(valid()){cancelConfronto();refuse();}});
          return;
        }
        if(d.type==='rematch-yes' && $jogo.netRole==='host' && $jogo.netRematch) { $jogo.restartOnlineHost(); return; }
        if(d.type==='rematch-no' && $jogo.netRematch) {
          if(isOnlineReserved())refundOnlineEntry();
          clearTimeout($jogo.netTimeout); $jogo.netRematch=false; $jogo.updateHUD(); $jogo.showToast('O adversário recusou a nova partida ou não tem saldo.'); return;
        }
        if(d.type==='rematch-start' && $jogo.netRole==='guest' && $jogo.netRematch) {
          if($jogo.seriesFinished)$jogo.rankSeriesSeq=d.seq;
          if($jogo.seriesFinished&&!commitOnlineEntry($jogo.onlineStake)){$jogo.netLost('Entrada da revanche não confirmada.');return;}
          clearTimeout($jogo.netTimeout); $jogo.netSeq=d.seq; $jogo.netRematch=false; $jogo.netWaiting=false;
          $jogo.initGame(); $jogo.applyOnlineSnapshot(d.state); return;
        }
        if(d.type==='leave'){
          if(!$jogo.seriesFinished){
            $jogo.finishResignation(3-$jogo.netPlayer);
            settleOnlineEntry(true);
          }
          $jogo.netLost('O adversário saiu da partida.');
        }
      }

export function respondOffer(accept) {
        if(!$jogo.netOffer || $jogo.netRole!=='guest' || !$jogo.netConn?.open) return;
        if(!accept) {
          $jogo.netSend('decline');
          $jogo.netOffer=null; $jogo.hideOffer(); $jogo.peerStatus('Desafio recusado. Consulte outro código.');
          $jogo.netTimer(1500,()=>{$jogo.closeConnection();$jogo.peerStatus('Desafio recusado. Consulte outro código.');});
          return;
        }
        if($jogo.netWaiting)return;
        $jogo.netWaiting=true;
        if(!reserveOnlineEntry($jogo.netOffer.stake)){
          $jogo.netWaiting=false;$jogo.refreshOnlineStakeUI?.();
          $jogo.peerStatus('Saldo insuficiente ou não foi possível reservar as fichas.');return;
        }
        $jogo.$peer('peerAccept').disabled=true; $jogo.$peer('peerDecline').disabled=true;
         $jogo.peerStatus('Desafio aceito. Aguardando início…');
        if(!$jogo.netSend('accept',{offer:$jogo.netOffer.id,name:$jogo.netOffer.guest,stake:$jogo.netOffer.stake,photo:$jogo.netOffer.guestPhoto}))return;
        $jogo.netTimer(15000,()=>$jogo.netLost('O anfitrião não iniciou a partida.'));
      }

export function onlineSnapshot() {
        return {stake:$jogo.onlineStake||0,seriesTarget:$jogo.seriesTarget,seriesWins:$jogo.seriesWins,seriesFinished:$jogo.seriesFinished,balls: $jogo.balls,openingShot: $jogo.openingShot,cuePlacementAfterScratch:!!$jogo.cuePlacementAfterScratch,currentPlayer: $jogo.currentPlayer,playerParity: $jogo.playerParity,gameOver: $jogo.gameOver,aimAngle: $jogo.aimAngle,
          message:$jogo.toastEl.textContent, result:$jogo.gameOver ? {emoji:$jogo.modalEmoji.textContent,title:$jogo.modalTitle.textContent,reason:$jogo.modalReason.textContent}:null};
      }

export function applyOnlineSnapshot(s) {
        if(!s || !Array.isArray(s.balls) || s.balls.length!==($jogo.gameMode==='bolinho'?4:16) ||
           ![1,2].includes(s.currentPlayer) || !s.playerParity) throw new Error('Estado inválido');
        if(!TARGETS.includes(s.seriesTarget)||s.seriesTarget!==$jogo.seriesTarget||![1,2].every(n=>Number.isInteger(s.seriesWins?.[n])&&s.seriesWins[n]>=0&&s.seriesWins[n]<=s.seriesTarget))throw Error('Placar inválido');
        const winners=[1,2].filter(n=>s.seriesWins[n]===s.seriesTarget);
        if(s.stake!==($jogo.onlineStake||0)||winners.length>1||!!s.seriesFinished!==(winners.length===1)||s.seriesFinished&&(!s.gameOver||!s.result||typeof s.result.reason!=='string'))throw Error('Resultado inválido');
        $jogo.seriesWins={1:s.seriesWins[1],2:s.seriesWins[2]};$jogo.seriesFinished=!!s.seriesFinished;
        resetOpponentPreview();
        clearPlacementMode();
        $jogo.balls=s.balls.map(b=>({...b}));
        $jogo.cueBall=$jogo.balls.find(b=>b.isCue); $jogo.penaltyBall=$jogo.balls.find(b=>b.isPenalty)||null;
        if(!$jogo.cueBall) throw new Error('Branca ausente');
        $jogo.openingShot=!!s.openingShot; $jogo.cuePlacementAfterScratch=$jogo.gameMode==='par_impar' && !!s.cuePlacementAfterScratch; $jogo.currentPlayer=s.currentPlayer;
        $jogo.playerParity={1:s.playerParity[1],2:s.playerParity[2]};
        const newResult=!!s.gameOver && !$jogo.gameOver;
        $jogo.gameOver=!!s.gameOver; $jogo.isMoving=false; $jogo.curveRate=0; $jogo.cueStrikeAnim=0;
        $jogo.firstHitBall=null; $jogo.pocketedThisTurn=[]; $jogo.scratchThisTurn=false; $jogo.hitRailBeforeFirstBall=false;
        $jogo.aimAngle=Number(s.aimAngle)||0; $jogo.guideKey=''; $jogo.guideMemo=null;
        $jogo.resetPowerControl(); $jogo.cancelStickDrag(); $jogo.clearAimPointer();
        $jogo.resetShotModifiersAfterShot(); $jogo.syncPowerUI();
        if($jogo.gameOver && s.result) {
          $jogo.closeConfirm();
          $jogo.setMatchMenuOpen(false);
          if(newResult) $jogo.playSound(s.result.emoji==='🏆'?'win':'lose');
          $jogo.modalEmoji.textContent=s.result.emoji; $jogo.modalTitle.textContent=s.result.title; $jogo.modalReason.textContent=s.result.reason;
          $jogo.gameOverModal.classList.remove('hidden');
        } else $jogo.gameOverModal.classList.add('hidden');
        if($jogo.seriesFinished&&$jogo.netRole==='guest'&&$jogo.netActive){settleOnlineRank(winners[0]===$jogo.netPlayer);settleOnlineEntry(winners[0]===$jogo.netPlayer);}
        $jogo.updateHUD();
        if(s.message) $jogo.showToast(String(s.message),3500);
      }

export function shotPacket() { return {cueId:cueProfile().id,cueX:$jogo.cueBall.x,cueY:$jogo.cueBall.y,aimAngle: $jogo.aimAngle,spinX: $jogo.spinX,spinY: $jogo.spinY,cueElevation: $jogo.cueElevation,shotPower: $jogo.shotPower}; }

export function validShot(s) {
        const profile=s && cueById(s.cueId);
        return !!profile && ['aimAngle','spinX','spinY','cueElevation','shotPower','cueX','cueY'].every(k=>Number.isFinite(s[k])) &&
          Math.abs(s.aimAngle)<100000 && Math.hypot(s.spinX,s.spinY)<=profile.spinLimit+0.001 && s.cueElevation>=0 && s.cueElevation<=MAX_CUE_ELEVATION &&
          s.shotPower>0 && s.shotPower<=1 &&
          (placementEntitled()?legalCuePosition(s.cueX,s.cueY):Math.hypot(s.cueX-$jogo.cueBall.x,s.cueY-$jogo.cueBall.y)<0.001);
      }

export function loadShot(s) {
        resetOpponentPreview();
        if(placementEntitled())applyCuePosition(s.cueX,s.cueY);
        clearPlacementMode();
        $jogo.aimAngle=s.aimAngle; setCueForPlayer($jogo.currentPlayer,s.cueId); $jogo.applySpinPosition(s.spinX,s.spinY);
        $jogo.cueElevation=s.cueElevation; $jogo.shotPower=s.shotPower; $jogo.syncElevationUI(); $jogo.syncPowerUI();
      }

export function resignOnline(){
        if($jogo.matchType!=='online'||!$jogo.netActive||!$jogo.netConn?.open||
           $jogo.gameOver||![1,2].includes($jogo.netPlayer))return;
        clearTimeout($jogo.netTimeout);
        $jogo.netWaiting=false;$jogo.netRematch=false;
        if($jogo.netRole==='host'){
          if($jogo.finishResignation(1))
            $jogo.netMatchSend('state',{seq:$jogo.netSeq,state:$jogo.onlineSnapshot()});
        }else if($jogo.netRole==='guest'){
          // Envia antes de mostrar o resultado; o anfitrião confirma com
          // um snapshot autoritativo e a conexão fica aberta para revanche.
          if($jogo.netMatchSend('resign')){
            $jogo.finishResignation(2);
          }
        }
      }

function acceptOnlineRematch(){
        if(!$jogo.netActive||!$jogo.netConn?.open)return;
        if($jogo.seriesFinished&&!reserveOnlineEntry($jogo.onlineStake)){
          clearTimeout($jogo.netTimeout);$jogo.netMatchSend('rematch-no');$jogo.showToast('Saldo insuficiente para a revanche.');return;
        }
        $jogo.netRematch=true;$jogo.updateHUD();
        $jogo.netTimer(90000,()=>$jogo.netLost('O pedido de nova partida expirou.'));
        if($jogo.netRole==='host')$jogo.restartOnlineHost();else $jogo.netMatchSend('rematch-yes');
}
function sendOnlineRematch(){
        if(!$jogo.netActive||!$jogo.netConn?.open||$jogo.isMoving||$jogo.netWaiting||$jogo.netRematch)return;
        if($jogo.seriesFinished&&!reserveOnlineEntry($jogo.onlineStake||0)){
          $jogo.showToast('Saldo insuficiente para a revanche.');return false;
        }
        $jogo.netRematch=true;$jogo.updateHUD();
        if(!$jogo.netMatchSend('rematch-offer'))return;
        $jogo.showToast('Aguardando o adversário aceitar a nova partida.',4500);
        $jogo.netTimer(90000,()=>$jogo.netLost('O pedido de nova partida expirou.'));
        return true;
}
export function requestRestart() {
        if($jogo.competitionRestart?.())return;
        if($jogo.confrontoActive)return;
        if(($jogo.seriesTarget>1||$jogo.matchType==='online'&&$jogo.onlineStake>0)&&!$jogo.gameOver)return;
        if($jogo.matchType==='bot'){
          if(pendingSeries()){nextSeriesRound();return;}
          const balls=$jogo.balls,gameOver=$jogo.gameOver;
          showMatchConfirmation({...currentMatchTerms(),
            title:gameOver?'Jogar novamente':'Reiniciar partida',
            acceptLabel:'Confirmar partida',backLabel:'Voltar',
            note:gameOver?'Nova nega contra o mesmo adversário.':'Reiniciar encerra a partida atual sem devolver a entrada.',
            valid:()=>($jogo.matchType==='bot'&&$jogo.balls===balls&&$jogo.gameOver===gameOver),
            onConfirm:()=>$jogo.launchMatch('bot',{skipIntro:true})
          });
          return;
        }
        if($jogo.matchType!=='online'){
          if(pendingSeries()){nextSeriesRound();return;}
          if(!$jogo.gameOver){resetSeries();$jogo.initGame();return;}
          const balls=$jogo.balls;
          showMatchConfirmation({...currentMatchTerms(),title:'Jogar novamente',acceptLabel:'Confirmar partida',
            requireFunds:false,valid:()=>($jogo.matchType==='local'&&$jogo.balls===balls&&$jogo.gameOver),
            onConfirm:()=>{resetSeries();$jogo.initGame();}});
          return;
        }
        if(!$jogo.netActive||!$jogo.netConn?.open||$jogo.isMoving||$jogo.netWaiting||$jogo.netRematch)return;
        if(pendingSeries()||!$jogo.seriesFinished){sendOnlineRematch();return;}
        const c=$jogo.netConn,match=$jogo.netMatch;
        showMatchConfirmation({...currentMatchTerms(),title:'Solicitar revanche',acceptLabel:'Enviar pedido',backLabel:'Voltar',
          note:'O adversário também deverá aceitar a nova disputa.',
          valid:()=>($jogo.netConn===c&&$jogo.netMatch===match&&$jogo.netActive&&!!c?.open&&!$jogo.netRematch&&$jogo.gameOver&&$jogo.seriesFinished),
          onConfirm:sendOnlineRematch});
      }

function nextSeriesRound(){
  const starter=($jogo.seriesWins[1]+$jogo.seriesWins[2])%2===0?1:2;
  $jogo.initGame();$jogo.currentPlayer=starter;$jogo.updateHUD();$jogo.scheduleBotMoveIfNeeded();
}

export function restartOnlineHost() {
        if($jogo.seriesFinished&&!commitOnlineEntry($jogo.onlineStake)){$jogo.netLost('Entrada da revanche não confirmada.');return;}
        clearTimeout($jogo.netTimeout); $jogo.netSeq++; $jogo.netRematch=false; $jogo.netWaiting=false;
        if(pendingSeries())nextSeriesRound();else{$jogo.rankSeriesSeq=$jogo.netSeq;resetSeries();$jogo.initGame();} $jogo.netMatchSend('rematch-start',{seq:$jogo.netSeq,state:$jogo.onlineSnapshot()});
      }

Object.assign($jogo, { onlineCode, turnLocked, netSend, netMatchSend, netTimer, hideOffer, refreshPeerLobby, closeConnection, stopOnline, netLost, openPeerLobby, searchPeer, attachPeerConnection, receivePeer, respondOffer, onlineSnapshot, applyOnlineSnapshot, shotPacket, validShot, loadShot, resignOnline, requestRestart, restartOnlineHost });

export function iniciarConexao() {
      $jogo.onlineStake = 0;
      $jogo.netPeer = null;
      $jogo.netConn = null;
      $jogo.netCode = '';
      $jogo.netRole = '';
      $jogo.netOffer = null;
      $jogo.netMatch = '';
      $jogo.netNames = null;
      $jogo.netPhotos = null;
      $jogo.netPlayer = 0;
      $jogo.netSeq = 0;
      $jogo.netTimeout = null;
      $jogo.netActive = false;
      $jogo.netWaiting = false;
      $jogo.netRematch = false;
}

export function iniciarConfiguracaoPeer() {
      $jogo.PEER_PREFIX = 'sinucabrasileira-v1-';
      $jogo.$peer = id => document.getElementById(id);
      $jogo.peerStatus = msg => $jogo.wsStatusText.textContent = msg;
      $jogo.localName = () => ($jogo.profileName.value.trim() || 'Jogador').slice(0,24);
      $jogo.cleanName = n => typeof n === 'string' ? n.trim().slice(0,24) || 'Jogador' : 'Jogador';
      $jogo.modeName = m => m === 'bolinho' ? 'Bolinho • 3 bolas' : 'Par ou Ímpar • Regra Suja';
      $jogo.validMode = m => m === 'bolinho' || m === 'par_impar';
      $jogo.validTable = t => ['mole','media','dura'].includes(t);
}

export function vincularControlesOnline() {
      $jogo.$peer('peerRetry').addEventListener('click',()=>{$jogo.stopOnline();$jogo.openPeerLobby();});
      $jogo.$peer('peerCopy').addEventListener('click',async()=>{
        try { await navigator.clipboard.writeText($jogo.netCode); $jogo.peerStatus('Código copiado: '+$jogo.netCode); }
        catch (_) { $jogo.$peer('peerCode').select(); $jogo.peerStatus('Selecione e copie seu código: '+$jogo.netCode); }
      });
      $jogo.$peer('peerTarget').addEventListener('input',e=>{e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6);});
      $jogo.$peer('peerTarget').addEventListener('keydown',e=>{if(e.key==='Enter') $jogo.searchPeer();});
      $jogo.$peer('peerSearch').addEventListener('click',$jogo.searchPeer);
      $jogo.$peer('peerAccept').addEventListener('click',()=>$jogo.respondOffer(true));
      $jogo.$peer('peerDecline').addEventListener('click',()=>$jogo.respondOffer(false));
      $jogo.chooseBotBtn.addEventListener('click', () => $jogo.chooseModeFlow('bot'));
}
