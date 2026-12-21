// A apresentação não escolhe a lógica do jogo: revela o adversário já sorteado.
import { jogo } from './estado.js';
import { botPlayers, botProfile, setBotAvatar, preloadAvatar, avatarStatus, paintReelAvatar } from './bot-perfis.js';
import { account } from './contas.js';
import { safeRP,styleRankAvatar } from './ranking.js';
import { seriesLabel } from './series.js';
import { botEntry, creditBalance } from './creditos.js';

const get=id=>document.getElementById(id);
let timer=null, token=0, elapsed=false, presented=null, locked=[],botConfirmPanel=null;
export function localPortrait(){const a=account();return {nome:a?.name||jogo.profileName?.value||'Jogador',foto:a?.photo||'',rp:safeRP(a?.rp)};}
export function safePeerPhoto(photo){
  return typeof photo==='string'&&photo.length<=48000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(photo)?photo:'';
}
export function matchPortrait(n){
  if(jogo.competitionMatch?.spectator)return jogo.competitionMatch.players[n];
  if(jogo.matchType==='online')return {nome:jogo.playerName(n),foto:jogo.netPhotos?.[n]||'',rp:n===jogo.netPlayer?localPortrait().rp:safeRP(jogo.netRanks?.[n])};
  if(n===1)return localPortrait();
  return jogo.matchType==='bot'?{...jogo.botPlayer,level:jogo.botLevel}:{nome:jogo.playerName(n),foto:''};
}
function setPortrait(side,person){
  setBotAvatar(get('confronto'+side),person);
  get('confronto'+side+'Name').textContent=person?.nome||'Jogador';
}
function lockUI(){
  locked=[document.querySelector('.game-header'),document.querySelector('.game-workspace')].filter(Boolean);
  if(jogo.startScreen&&!jogo.startScreen.classList.contains('hidden')&&!jogo.startScreen.hasAttribute?.('inert'))locked.push(jogo.startScreen);
  if(jogo.gameOverModal&&!jogo.gameOverModal.classList.contains('hidden'))locked.push(jogo.gameOverModal);
  for(const el of locked)el.setAttribute('inert','');
}
export function cancelConfronto(){
  token++;clearTimeout(timer);timer=null;presented=null;elapsed=false;jogo.confrontoActive=false;
  get('confrontoScreen')?.classList.add('hidden');
  botConfirmPanel?.classList.add('hidden');
  document.body.classList.remove('confronto-em-curso');
  for(const el of locked)el.removeAttribute?.('inert');
  locked=[];
}
function finishIfReady(){
  if(!jogo.confrontoActive||!elapsed)return;
  if(jogo.matchType==='online'&&!jogo.netActive){get('confrontoStatus').textContent='Aguardando confirmação do adversário…';return;}
  cancelConfronto();
  jogo.updateHUD?.();
  jogo.scheduleBotMoveIfNeeded?.();
}
export function onlineConfrontoReady(){finishIfReady();}
export function showConfronto({kind,left,right,roster=[],label,stake=0,onPresented,preview=false}){
  cancelConfronto();
  const screen=get('confrontoScreen');if(!screen)return;
  const run=token;jogo.confrontoActive=true;presented=onPresented||null;
  screen.setAttribute('aria-labelledby','confrontoTitle');screen.setAttribute('data-preview',String(preview));
  lockUI();document.body.classList.add('confronto-em-curso');screen.classList.remove('hidden');screen.focus?.({preventScroll:true});
  const rolling=kind==='bot'&&roster.length>1&&!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  get('confrontoType').textContent=label;
  get('confrontoMode').textContent=jogo.gameMode==='bolinho'?'Bolinho':'Par ou Ímpar';
  get('confrontoTable').textContent=jogo.tableNames[jogo.tableDifficulty];
  get('confrontoSeries').textContent=seriesLabel();
  get('confrontoPrize').textContent=stake?((stake*2).toLocaleString('pt-BR')+' fichas'):'Sem aposta';
  get('confrontoProgress').style.width='0%';
  setPortrait('Left',left);
  for(const p of [left,right,...roster])preloadAvatar(p);
  function reveal(){
    if(run!==token)return;
    setPortrait('Right',right);
    screen.setAttribute('data-phase','ready');
    get('confrontoRightRole').textContent='Adversário';
    get('confrontoStatus').textContent=kind==='bot'?'Adversário definido!':'Confronto confirmado!';
    get('confrontoProgress').style.width='100%';
    if(kind==='bot')jogo.playSound?.('reveal',.4);
    timer=setTimeout(()=>{
      if(run!==token)return;
      elapsed=true;const cb=presented;presented=null;cb?.();
      if(run===token)finishIfReady();
    },kind==='bot'?950:2200);
  }
  if(!rolling){reveal();return;}
  screen.setAttribute('data-phase','rolling');
  get('confrontoRightRole').textContent='Sorteando…';
  get('confrontoStatus').textContent='Procurando adversário…';
  // A janela tem dois quadros por passo: o anterior sai pelo topo e o
  // próximo entra por baixo, com desfoque nas etapas mais rápidas.
  const delays=[105,110,120,135,155,185,225,275,335,410];
  let index=Math.floor(Math.random()*roster.length),step=0,previous=null,waits=0;
  const frame=person=>{
    const cell=make('div','confronto-reel-cell');
    if(person&&(avatarStatus(person)==='ready'||avatarStatus(person)==='missing'||avatarStatus(person)==='error')){
      paintReelAvatar(cell,person);
    }else cell.appendChild(make('div','confronto-reel-placeholder'));
    return cell;
  };
  function slide(next,ms){
    const portrait=get('confrontoRight');
    const strip=make('div','confronto-reel-strip'+(ms<200?' is-fast':''));
    strip.style.animationDuration=ms+'ms';
    strip.appendChild(frame(previous));strip.appendChild(frame(next));
    // Nunca reutiliza um callback de foto pendente de outro confronto.
    setBotAvatar(portrait,null);styleRankAvatar(portrait,right);portrait.textContent='';portrait.appendChild(strip);
    previous=next;
  }
  function tick(){
    if(run!==token)return;
    const ready=roster.filter(p=>avatarStatus(p)==='ready');
    // Com fotos configuradas, gira somente retratos prontos; na primeira
    // carga sem fotos ainda usa as faixas verdes, nunca iniciais piscando.
    const pool=ready.length?ready:roster.every(p=>!p.foto)?roster:[];
    if(step<delays.length-1){
      const next=pool.length?pool[index++%pool.length]:null,ms=delays[step++];
      slide(next,ms);
      get('confrontoRightName').textContent=ms>=225&&next?next.nome:'';
      get('confrontoProgress').style.width=(8+step*8)+'%';
      timer=setTimeout(tick,ms);return;
    }
    // Dá tempo extra à FOTO do jogador já sorteado, sem alterar o sorteio
    // e sem travar o fluxo quando o arquivo falhar ou a rede estiver lenta.
    if(avatarStatus(right)==='pending'&&waits++<12){
      get('confrontoStatus').textContent='Carregando retrato…';
      slide(pool.length?pool[index++%pool.length]:null,275);
      timer=setTimeout(tick,275);return;
    }
    slide(right,410);get('confrontoRightName').textContent=right?.nome||'Adversário';
    get('confrontoProgress').style.width='96%';
    timer=setTimeout(reveal,410);
  }
  tick();
}

export function presentMatch(type,drawBot=false){
  if(type==='bot'){
    try{jogo.ensureAudio?.();}catch(_){}
    showConfronto({kind:'bot',left:localPortrait(),right:{...jogo.botPlayer,level:jogo.botLevel},roster:drawBot?botPlayers():[],label:jogo.competitionMatch?'Competição':botProfile().nome,stake:jogo.competitionMatch?0:botEntry()});
  }else if(type==='online'){
    const me=jogo.netPlayer, match=jogo.netMatch;
    showConfronto({kind:'online',left:matchPortrait(me),right:matchPortrait(3-me),label:'Desafio online',stake:jogo.onlineStake,onPresented:()=>{
      if(jogo.netRole==='guest'&&jogo.netMatch===match&&jogo.netConn?.open&&!jogo.netActive)jogo.netMatchSend('ready');
    }});
  }
}
// Para uma futura chave de campeonato: jogadores já definidos, sem sorteio.
export function presentTournament(left,right,stake=0,onPresented){
  showConfronto({kind:'championship',left,right,label:'Campeonato',stake,onPresented});
}

function make(tag,cls,value){
  const el=document.createElement(tag);if(cls)el.className=cls;
  if(value!==undefined)el.textContent=String(value);return el;
}
export function renderConfirmationCard(container,{person,level,stake,mode,table,target,typeLabel='Online',entryLabel='Aposta por jogador',prizeLabel='Total a receber se vencer'}){
  container.textContent='';
  const card=make('section','challenge-confirm-card');
  const portrait=make('div','challenge-confirm-avatar');
  setBotAvatar(portrait,person);
  const name=make('h2','challenge-confirm-name',person?.nome||'Adversário');
  const row=make('div','challenge-confirm-facts');
  function field(label,value){
    const cell=make('div','challenge-confirm-field');
    cell.appendChild(make('small','',label));cell.appendChild(make('strong','',value));row.appendChild(cell);
  }
  field(entryLabel,stake===0?'Gratuita':stake.toLocaleString('pt-BR')+' fichas');
  field(level?'Nível':'Tipo de partida',level||typeLabel);
  const details=make('p','challenge-confirm-details',
    jogo.modeName(mode)+' · '+jogo.tableNames[table]+' · Quem bate '+target);
  const prize=make('div','challenge-confirm-prize');
  prize.appendChild(make('small','',prizeLabel));
  prize.appendChild(make('strong','',stake===0?'Sem aposta':(stake*2).toLocaleString('pt-BR')));
  if(stake)prize.appendChild(make('span','','fichas'));
  for(const child of [portrait,name,row,details,prize])card.appendChild(child);
  container.appendChild(card);
  return card;
}

// O mesmo card é usado na primeira entrada, na revanche, na saída e no aceite online.
export function showMatchConfirmation(options){
  const {title='Confirmar partida',acceptLabel='Confirmar partida',backLabel='Voltar',
    stake=0,requireFunds=true,onConfirm,onCancel,valid=()=>true,note='',message=''}=options;
  cancelConfronto();
  const screen=get('confrontoScreen');if(!screen)return;
  jogo.confrontoActive=true;const run=token;
  lockUI();document.body.classList.add('confronto-em-curso');
  screen.classList.remove('hidden');screen.setAttribute('data-phase','confirm');screen.setAttribute('data-preview','false');
  screen.setAttribute('aria-labelledby','botConfirmTitle');
  if(!botConfirmPanel){
    botConfirmPanel=make('div','challenge-confirm-panel');
    botConfirmPanel.id='botConfirmPanel';screen.appendChild(botConfirmPanel);
  }
  botConfirmPanel.classList.remove('hidden');botConfirmPanel.textContent='';
  const heading=make('h1','challenge-confirm-title',title);heading.id='botConfirmTitle';
  const contents=make('div','challenge-confirm-content');
  renderConfirmationCard(contents,options);
  const status=make('p','challenge-confirm-status',message||(requireFunds&&creditBalance()<stake?'Saldo insuficiente para esta aposta.':'Seu saldo: '+creditBalance().toLocaleString('pt-BR')+' fichas'));
  status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const actions=make('div','challenge-confirm-actions');
  const back=make('button','secondary-button',backLabel);back.type='button';back.id='botConfirmBack';
  const confirm=make('button','btn-game',acceptLabel);confirm.type='button';confirm.id='botConfirmAccept';
  confirm.disabled=requireFunds&&creditBalance()<stake;
  back.addEventListener('click',()=>{if(run===token){cancelConfronto();if(valid())onCancel?.();}});
  confirm.addEventListener('click',()=>{
    if(run!==token||confirm.disabled)return;
    if(!valid()){cancelConfronto();return;}
    if(requireFunds&&creditBalance()<stake){status.textContent='Saldo insuficiente para esta aposta.';confirm.disabled=true;return;}
    confirm.disabled=true;cancelConfronto();
    if(onConfirm?.()===false&&valid())showMatchConfirmation({...options,message:'Não foi possível confirmar. Confira seu saldo e tente novamente.'});
  });
  actions.appendChild(back);actions.appendChild(confirm);
  botConfirmPanel.appendChild(heading);botConfirmPanel.appendChild(contents);
  if(note)botConfirmPanel.appendChild(make('p','challenge-confirm-note',note));
  botConfirmPanel.appendChild(status);botConfirmPanel.appendChild(actions);
  (confirm.disabled?back:confirm).focus?.({preventScroll:true});
}

// Condições e retrato do adversário da partida atual, sem sortear novamente.
export function currentMatchTerms(){
  const online=jogo.matchType==='online',bot=jogo.matchType==='bot';
  const n=online&&jogo.netPlayer===2?1:2;
  const person=online&&!jogo.netNames?{nome:(n===1?jogo.p1Name:jogo.p2Name)?.textContent||'Adversário',foto:jogo.netPhotos?.[n]||''}:matchPortrait(n);
  return {person,level:bot?botProfile().nome:null,typeLabel:online?'Online':'Local',
    stake:bot?botEntry():online?(jogo.onlineStake||0):0,
    mode:jogo.gameMode,table:jogo.tableDifficulty,target:jogo.seriesTarget};
}
function showBotConfirmation(onConfirm){
  showMatchConfirmation({person:{...jogo.botPlayer,level:jogo.botLevel},level:botProfile().nome,stake:botEntry(),
    mode:jogo.gameMode,table:jogo.tableDifficulty,target:jogo.seriesTarget,
    onConfirm,onCancel:()=>jogo.showMenuStep('botConfigBox')});
}

export function presentBotSelection(onConfirm){
  try{jogo.ensureAudio?.();}catch(_){}
  showConfronto({kind:'bot',preview:true,left:localPortrait(),right:{...jogo.botPlayer,level:jogo.botLevel},roster:botPlayers(),label:botProfile().nome,stake:botEntry(),onPresented:()=>showBotConfirmation(onConfirm)});
}
