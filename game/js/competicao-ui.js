import { jogo } from './estado.js';
import { account,awardRP,relayEnabled,awardRelay } from './contas.js';
import { safeRP,rankFor,rankDelta,newRP,PODIUM_RP } from './ranking.js';
import { creditBalance,syncCreditUI } from './creditos.js';
import { BOT_LEVELS,botPlayers,setBotAvatar } from './bot-perfis.js';
import { localPortrait,cancelConfronto,presentTournament,onlineConfrontoReady } from './confronto.js';
import { reserveCompetition,finishCompetitionEntry,restoreCompetitionEntry } from './competicao-creditos.js';
import { FORMATS,sizes,validConfig,prizes,shuffle,createCompetition,standings,nextFixture,recordResult,simulateFixture,winner } from './competicoes.js';
import { OnlineAgenda,humanIds } from './agenda-online.js';
import { setCompetitionPaused,resetCompetitionClock } from './competition-clock.js';
import { captureFrame,applyViewFrame,restoreMatchFrame,resetViewFrames } from './competition-stream.js';
import { CompetitionRoom } from './salas.js';
const $=id=>document.getElementById(id),fmt=n=>Number(n).toLocaleString('pt-BR');
const make=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=String(text);if(cls)el.className=cls;return el;};
let spectatorTimer=null;
let viewSequence={fixture:'',epoch:'',seq:0};
const relayPreference=()=>({relay:relayEnabled(),relayDesktop:!window.matchMedia?.('(pointer:coarse)').matches});
function resetViewSequence(){viewSequence={fixture:'',epoch:'',seq:0};resetViewFrames();}
function acceptView(d,relayed=false){
  if(watchId!==d.fixture||!room)return false;
  if(!jogo.competitionMatch)openView(d.fixture);
  if(!jogo.competitionMatch?.remote||jogo.competitionMatch.id!==d.fixture)return false;
  if(Number.isSafeInteger(d.seq)){
    if(viewSequence.fixture===d.fixture&&viewSequence.epoch===d.epoch&&d.seq<=viewSequence.seq)return true;
    if(!applyViewFrame(d.frame))return false;
    viewSequence={fixture:d.fixture,epoch:d.epoch,seq:d.seq};
    if(!relayed)room.relay.forward(d);
    return true;
  }
  return applyViewFrame(d.frame);
}
let agenda=null,publicTables=[],agendaTimer=null,returnTimer=null,watchId=null,lastOwn=null,lastFrameAt=0;
const workers=new Map(),frames=new Map(),returning=new Map(),streamWanted=new Set();
let countdowns=[],lastCheckpointAt=0,liveScoreKey='',lastSessionWrite=0;
const RESUME_KEY='sinucaCompetitionResumeV5';
let competition=null,room=null,active=null,awaiting=new Set(),roomTimer=null,joining=false,sessionId='',self='human',busy=false,exitInProgress=false;
const catalog=()=>jogo.competitionCatalog||BOT_LEVELS.flatMap((_,i)=>botPlayers(i+1).map((p,j)=>({id:'bot-'+i+'-'+j,nome:p.nome,foto:p.foto,level:i+1,human:false})));
const me=()=>({...localPortrait(),id:self,human:true});
const person=id=>competition?.participants.find(p=>p.id===id);
const displayName=id=>person(id)?.nome||'—';
const isHost=()=>!room||room.host;
const setStatus=s=>{$('compStatus').textContent=s||'';};
function step(id){jogo.showMenuStep(id);}
function hideTable(){
  if(jogo.competitionMatch?.remote){room?.relay.clearLocal();resetViewSequence();}
  jogo.competitionPaused=false;jogo.competitionPauseUntil=0;resetCompetitionClock();$('compShotClock')?.classList.add('hidden');
  $('compSpectatorBack')?.classList.add('hidden');
  clearTimeout(spectatorTimer);spectatorTimer=null;clearTimeout(returnTimer);returnTimer=null;
  clearTimeout(jogo.botThinkTimer);clearTimeout(jogo.netTimeout);jogo.botAimPlan=null;
  jogo.isMoving=false;jogo.gameOverModal.classList.add('hidden');jogo.setMatchMenuOpen(false);
  cancelConfronto();room?.closeMatchLink();jogo.stopOnline();jogo.matchType='local';jogo.competitionMatch=null;
}
function resetRuntime(){stopAgenda();clearTimeout(spectatorTimer);spectatorTimer=null;clearInterval(roomTimer);roomTimer=null;active=null;awaiting.clear();competition=null;busy=false;joining=false;sessionId='';jogo.competitionMatch=null;}
function abandon({refund=false,home=true,message=''}={}){
  if(exitInProgress)return;exitInProgress=true;
  try{
    if(room?.started&&!competition?.podium){if(room.host){agenda?.absent.add(self);publishAgenda();}else room.toHost('quit',{});}
    try{sessionStorage.removeItem(RESUME_KEY);}catch{}
    room?.close();room=null;
    finishCompetitionEntry(0,{refund});
    if(jogo.competitionMatch)hideTable();
    resetRuntime();
    if(home){step('stepHomeView');$('competitionNotice').textContent=message;}
  }finally{exitInProgress=false;}
}
export function leaveCompetition(){
  if(!competition&&!room)return true;
  abandon({refund:!!room&&!room.started,message:'Participação encerrada.'});return true;
}
function config(){
  return {format:$('compFormat').value,count:Number($('compCount').value),mode:$('compMode').value,table:$('compTable').value,target:Number($('compTarget').value),entry:Number($('compEntry').value)};
}
function setupCounts(){
  const offline=$('compNetwork').value==='offline',previous=Number($('compCount').value);
  const choices=sizes($('compFormat').value,offline?catalog().length+1:32);
  $('compCount').textContent='';
  for(const n of choices){const o=make('option',n+' jogadores');o.value=String(n);$('compCount').appendChild(o);}
  if(choices.includes(previous))$('compCount').value=String(previous);else if(choices.length)$('compCount').value=String(choices[0]);
  $('compOnlineOptions').classList.toggle('hidden',offline);
  $('compSetupNetwork').textContent=offline?'Jogadores Offline':'Online · Criar sala';
  updateConfig();
}
function updateConfig(){
  const c=config(),offline=$('compNetwork').value==='offline';
  const ok=validConfig(c,offline?catalog().length+1:32)&&c.entry<=creditBalance();
  $('compStart').disabled=!ok||busy;
  const p=prizes(Number.isSafeInteger(c.entry)&&c.entry>=0&&c.entry<=1000000?c.entry:0,c.count||0);
  $('compPool').textContent=fmt(p.net)+' fichas';
  $('compPrize1').textContent=fmt(p.places[0]);$('compPrize2').textContent=fmt(p.places[1]);$('compPrize3').textContent=fmt(p.places[2]);
  $('compPrizeThird').classList.toggle('hidden',c.count===4);
  $('compFunds').textContent='Saldo: '+fmt(creditBalance())+' fichas · Taxa: '+fmt(p.fee)+' (5%)'+(offline?' · '+catalog().length+' jogadores no catálogo':'');
  $('compStart').textContent=offline?'Confirmar inscrição':'Criar sala';
}
function showSetup(){
  setStatus('');step('stepCompetitionSetup');setupCounts();
  if(jogo.botCatalogPending)jogo.botCatalogPending.then(()=>{if(!$('stepCompetitionSetup').classList.contains('hidden'))setupCounts();});
}
function renderMembers(list,code){
  $('compRoomCode').textContent=code||'Conectando…';
  $('compRoomMembers').textContent='';
  for(const p of list)$('compRoomMembers').appendChild(portrait(p));
  $('compRoomCount').textContent=list.length+' / '+(room?.config?.count||'—')+' participantes';
  $('compRoomStart').classList.toggle('hidden',!room?.host);
  $('compRoomStart').disabled=!room?.host||!room.peer?.open||list.length<room.config.count&&list.length+catalog().length<room.config.count;
  $('compRoomStart').textContent=list.length===room.config.count?'Iniciar competição':'Iniciar e completar com offline';
  if(room?.host&&room.peer?.open&&list.length===room.config.count)startRoom();
}
function portrait(p){
  const el=make('div',undefined,'competition-person'),avatar=make('span',undefined,'competition-avatar');
  setBotAvatar(avatar,p);el.appendChild(avatar);el.appendChild(make('span',p.nome+(p.id===self?' (você)':'')));return el;
}
function roomLost(msg){
  if(competition?.podium){room?.close();room=null;stopAgenda();renderDashboard();return;}
  abandon({refund:!room?.started,message:msg});
}
function makeRoom(){
  return new CompetitionRoom({
    error:roomLost,lost:roomLost,members:(list,code)=>{if(room&&!room.host&&room.accepted){self=room.self;$('compRoomStatus').textContent='Inscrição confirmada. Aguardando início.';}renderMembers(list,code);},
    offer:(c,list)=>{
      $('compRoomOffer').classList.remove('hidden');
      $('compRoomOfferText').textContent=FORMATS[c.format]+' · '+jogo.modeName(c.mode)+' · '+jogo.tableNames[c.table]+' · Quem bate '+c.target+' · '+c.count+' participantes · Entrada '+fmt(c.entry)+' fichas · Prêmio líquido '+fmt(prizes(c.entry,c.count).net);
      $('compRoomAccept').disabled=c.entry>creditBalance();renderMembers(list,room.code);
    },
    message:handleRoom,deliver:deliverGame,relayFrame:d=>acceptView(d,true),absent:playerAbsent,resumed:playerResumed,reconnecting:connectionInterrupted,recovered:recoverRoom,promoted:promoteRoom
  });
}
function create(){
  const c=config(),offline=$('compNetwork').value==='offline';
  if(busy)return;
  if(jogo.botCatalogPending){busy=true;updateConfig();jogo.botCatalogPending.then(()=>{busy=false;if(! $('stepCompetitionSetup').classList.contains('hidden')){updateConfig();create();}});return;}
  if(!validConfig(c,offline?catalog().length+1:32)||c.entry>creditBalance()||busy)return;
  busy=true;updateConfig();
  sessionId='comp-'+Date.now()+'-'+jogo.onlineCode();
  if(!reserveCompetition(sessionId,c.entry,!offline)){busy=false;updateConfig();setStatus('Não foi possível reservar as fichas.');return;}
  if(offline){
    self='human';competition=createCompetition(c,[me(),...shuffle(catalog()).slice(0,c.count-1)]);
    busy=false;showDashboard();return;
  }
  self='host';room=makeRoom();step('stepCompetitionRoom');$('compRoomOffer').classList.add('hidden');$('compRoomStatus').textContent='Gerando código…';
  room.create(c,me());renderMembers(room.members,room.code);$('compRoomStatus').textContent='Envie o código da sala aos participantes.';
  const mins=Number($('compDelay').value);
  if(mins>0){
    const due=Date.now()+mins*60000;
    roomTimer=setInterval(()=>{
      if(!room||room.started){clearInterval(roomTimer);return;}
      const left=Math.max(0,Math.ceil((due-Date.now())/1000));
      $('compRoomStatus').textContent='Início em '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0')+' · vagas restantes serão preenchidas.';
      if(!left){clearInterval(roomTimer);startRoom();}
    },1000);
  }
  busy=false;
}
function join(){
  const code=$('compJoinCode').value.trim().toUpperCase();
  if(!/^[A-Z0-9]{6}$/.test(code)){$('compJoinStatus').textContent='Digite seis letras ou números.';return;}
  if(room||joining)return;
  joining=true;room=makeRoom();step('stepCompetitionRoom');$('compRoomOffer').classList.add('hidden');$('compRoomStatus').textContent='Consultando sala…';
  $('compRoomCode').textContent=code;$('compRoomStart').classList.add('hidden');
  room.join(code,localPortrait());
}
function accept(){
  if(!room||room.host||room.accepted||!room.config)return;
  sessionId='comp-'+Date.now()+'-'+jogo.onlineCode();
  if(!reserveCompetition(sessionId,room.config.entry,true)){$('compRoomStatus').textContent='Saldo insuficiente.';return;}
  $('compRoomAccept').disabled=true;$('compRoomOffer').classList.add('hidden');
  if(!room.accept())roomLost('Não foi possível confirmar sua vaga.');
}
function startRoom(){
  if(!room?.host||room.started||!room.peer?.open)return;
  const need=room.config.count-room.members.length,bots=shuffle(catalog());
  if(need>bots.length){$('compRoomStatus').textContent='Não há jogadores offline suficientes. Aguarde mais participantes.';return;}
  clearInterval(roomTimer);roomTimer=null;room.started=true;
  self=room.self;competition=createCompetition(room.config,[...room.members,...bots.slice(0,need)]);
  agenda=new OnlineAgenda(competition);agenda.sync(Date.now());publicTables=agenda.public();
  const cp=makeCheckpoint();room.broadcast('start',{competition,tables:publicTables,now:Date.now(),checkpoint:cp,coordinator:room.self,members:room.members});saveResume(true);showDashboard();startAgendaClock();
}
// O anfitrião registra os deltas junto ao resultado, para que cada
// participante aplique somente os próprios RP, uma vez por confronto.
function recordRankedResult(id,score,{noRank=false}={}){
  const m=competition.matches.find(f=>f.id===id);
  if(!m||!recordResult(competition,id,score,{parallel:!!room}))return false;
  const players=[person(m.a),person(m.b)];
  const levels=players.map(p=>rankFor(p).level);
  m.rankDeltas=players.map((p,i)=>p.human&&!noRank?rankDelta(levels[i],levels[1-i],score[i]>score[1-i]):null);
  players.forEach((p,i)=>{if(p.human&&Number.isInteger(m.rankDeltas[i]))p.rp=newRP(p.rp,m.rankDeltas[i]);});
  if(competition.podium){
    competition.podium.forEach((id,i)=>{const p=person(id);if(p.human)p.rp=newRP(p.rp,PODIUM_RP[i]);});
  }
  return true;
}
function syncCompetitionRanks(){
  if(!competition||!sessionId)return;
  for(const m of competition.matches){
    const side=m.a===self?0:m.b===self?1:-1;
    if(side>=0&&m.score&&Number.isInteger(m.rankDeltas?.[side]))
      awardRP(sessionId+':rp:'+m.id,m.rankDeltas[side]);
  }
  const pos=competition.podium?.indexOf(self)??-1;
  if(pos>=0)awardRP(sessionId+':rp:podio',PODIUM_RP[pos]);
  const p=person(self);
  if(p)p.rp=safeRP(account()?.rp);
  if(jogo.competitionMatch&&!jogo.competitionMatch.spectator){
    if(!jogo.competitionMatch.bot)jogo.netRanks={1:safeRP(person(jogo.competitionMatch.a)?.rp),2:safeRP(person(jogo.competitionMatch.b)?.rp)};
    jogo.applyMatchTypeLabels?.();
  }
}
// Partidas entre bots só são resolvidas quando o jogador escolhe assistir ou pular.
const botsOnly=m=>!!m&&!person(m.a)?.human&&!person(m.b)?.human;
function commitBotFixture(m,score){
  if(!isHost()||!botsOnly(m)||!recordRankedResult(m.id,score))return false;
  active=null;settlePodium();
  if(room)room.broadcast('update',{competition});
  return true;
}
function skipNext(){
  if(room)return;
  if(!isHost()||active||awaiting.size||!competition)return;
  const m=nextFixture(competition);if(!botsOnly(m))return;
  if(commitBotFixture(m,simulateFixture(competition,m)))renderDashboard();
}
function watchNext(){
  if(room)return;
  if(!isHost()||active||awaiting.size||!competition)return;
  const m=nextFixture(competition);if(!botsOnly(m))return;
  const c=competition.config;
  active=m;jogo.gameMode=c.mode;jogo.setTableDifficulty(c.table);jogo.seriesTarget=c.target;
  jogo.competitionMatch={id:m.id,a:m.a,b:m.b,bot:true,spectator:true,players:{1:person(m.a),2:person(m.b)}};
  jogo.botLevel=person(m.a).level;
  if(!jogo.launchMatch('bot',{skipIntro:true})){active=null;jogo.competitionMatch=null;renderDashboard();return;}
  if(room)room.broadcast('watching',{fixture:m});
  jogo.showToast('Modo espectador · '+displayName(m.a)+' × '+displayName(m.b),3000);
}
function skipSpectator(){
  const match=jogo.competitionMatch;
  if(!match?.spectator)return false;
  if(match.remote){stopWatching();return true;}
  if(jogo.seriesFinished)return competitionReturn();
  if(!active||active.id!==match.id)return false;
  const score=simulateFixture(competition,active,Math.random,[jogo.seriesWins[1],jogo.seriesWins[2]]);
  if(!commitBotFixture(active,score))return false;
  hideTable();showDashboard();return true;
}
function settlePodium(){
  syncCompetitionRanks();
  if(!competition?.podium)return;
  const pos=competition.podium.indexOf(self),p=prizes(competition.config.entry,competition.config.count);
  finishCompetitionEntry(pos>=0?p.places[pos]:0);
}
function tableFor(rows,title){
  const wrap=make('section',undefined,'competition-section');wrap.appendChild(make('h3',title));
  const table=make('table',undefined,'competition-table');
  const head=make('tr');for(const v of ['#','Jogador','J','V','D','Saldo','Pts'])head.appendChild(make('th',v));table.appendChild(head);
  for(const [i,r] of rows.entries()){
    const tr=make('tr');if(r.id===self)tr.className='competition-self';
    tr.appendChild(make('td',i+1));const td=make('td');td.appendChild(portrait(person(r.id)));tr.appendChild(td);
    for(const v of [r.played,r.wins,r.losses,r.pro-r.against,r.points])tr.appendChild(make('td',v));table.appendChild(tr);
  }
  wrap.appendChild(table);return wrap;
}
// Projeção visual: não cria partidas nem altera o estado compartilhado da competição.
export function bracketRounds(c){
  const names={32:'16 avos de final',16:'Oitavas de final',8:'Quartas de final',4:'Semifinal',2:'Final'};
  const rounds=[];
  for(let n=c.config.count/(c.config.format==='copa'?2:1);n>=2;n/=2){
    const phase=names[n],actual=c.matches.filter(m=>!m.group&&m.phase===phase);
    const previous=rounds[rounds.length-1]?.matches;
    const advance=m=>m?.score?winner(m):null;
    const matches=Array.from({length:n/2},(_,i)=>actual[i]||{
      a:advance(previous?.[i*2]),b:advance(previous?.[i*2+1]),phase,score:null
    });
    rounds.push({phase,matches});
  }
  return rounds;
}
function bracketCard(f){
  const card=make('div',undefined,'competition-fixture bracket-card');
  for(const [i,id] of [f.a,f.b].entries()){
    const p=person(id),result=f.score?(winner(f)===id?' bracket-winner':' bracket-loser'):'';
    const line=make('div',undefined,'competition-fixture-line'+result+(p?'':' bracket-pending'));
    if(p){
      const pic=portrait(p);
      pic.setAttribute('title',p.nome+(p.id===self?' (você)':''));
      line.appendChild(pic);
    }else{
      const unknown=make('div',undefined,'competition-person');
      unknown.appendChild(make('span','?', 'competition-avatar'));
      unknown.appendChild(make('span','A definir'));
      line.appendChild(unknown);
    }
    line.appendChild(make('b',f.score?.[i]??'–','bracket-score'));
    card.appendChild(line);
  }
  return card;
}
function renderBracket(){
  const rounds=bracketRounds(competition);
  const stages=rounds.slice(0,-1),final=rounds[rounds.length-1].matches[0];
  const section=make('section',undefined,'competition-bracket-section');
  if(competition.stage==='Fase de grupos')section.appendChild(make('p','A chave será preenchida após a fase de grupos.','competition-note'));
  const viewport=make('div',undefined,'competition-bracket');
  viewport.setAttribute('aria-label','Chave do mata-mata');viewport.setAttribute('tabindex','0');
  const board=make('div',undefined,'competition-bracket-board');
  board.style.gridTemplateColumns='minmax(0,1fr) 178px minmax(0,1fr)';
  board.style.minWidth=(stages.length*2*166+178)+'px';
  board.style.minHeight=Math.max(330,stages[0].matches.length/2*90+34)+'px';
  function side(right){
    const el=make('div',undefined,'bracket-side '+(right?'bracket-right':'bracket-left'));
    el.style.gridTemplateColumns='repeat('+stages.length+',minmax(0,1fr))';
    const columns=stages.map((r,index)=>{
      const column=make('section',undefined,'bracket-column');
      column.appendChild(make('h3',r.phase));
      const slots=make('div',undefined,'bracket-slots');
      const half=r.matches.length/2;
      const matches=right?r.matches.slice(half):r.matches.slice(0,half);
      matches.forEach((m,i)=>{
        const last=index===stages.length-1;
        const slot=make('div',undefined,'bracket-slot '+(index?'bracket-in ':'')+(last?'bracket-to-final': 'bracket-pair '+(i%2?'bracket-lower':'bracket-upper')));
        slot.appendChild(bracketCard(m));
        if(index)slot.appendChild(make('span',undefined,'bracket-wire-in'));
        slot.appendChild(make('span',undefined,'bracket-wire-out'));
        if(!last)slot.appendChild(make('span',undefined,'bracket-wire-join'));
        slots.appendChild(slot);
      });
      column.appendChild(slots);return column;
    });
    if(right)columns.reverse();
    for(const column of columns)el.appendChild(column);
    return el;
  }
  board.appendChild(side(false));
  const middle=make('section',undefined,'bracket-center');
  middle.appendChild(make('h3','Final'));
  const arena=make('div',undefined,'bracket-arena');
  const trophy=make('div',undefined,'bracket-trophy');
  trophy.appendChild(make('span','🏆','bracket-cup'));
  trophy.appendChild(make('strong',final.score?'Campeão':'Grande final'));
  if(final.score)trophy.appendChild(portrait(person(winner(final))));
  arena.appendChild(trophy);
  const finalSlot=make('div',undefined,'bracket-final-slot');
  finalSlot.appendChild(bracketCard(final));
  arena.appendChild(finalSlot);middle.appendChild(arena);
  board.appendChild(middle);board.appendChild(side(true));viewport.appendChild(board);section.appendChild(viewport);
  const third=competition.matches.find(m=>m.phase==='Terceiro lugar');
  if(third){
    const box=make('div',undefined,'bracket-third');
    box.appendChild(make('h3','Disputa de 3º lugar'));box.appendChild(bracketCard(third));section.appendChild(box);
  }
  return section;
}
// Duas áreas de largura igual: nomes longos não deslocam o X.
function renderNextMatch(m,target=$('compNextMatch')){
  target.textContent=competition.podium?'Competição concluída':m?'':'Aguardando resultados';
  if(competition.podium||!m)return;
  const duel=make('span',undefined,'competition-next-duel');
  duel.setAttribute('aria-label',displayName(m.a)+' contra '+displayName(m.b));
  function side(id,right){
    const p=person(id),rank=rankFor(p);
    const cell=make('span',undefined,'competition-next-player'+(right?' is-right':' is-left'));
    const avatar=make('span',undefined,'competition-next-avatar competition-avatar');
    avatar.style.width='clamp(36px,5vw,54px)';avatar.style.height='clamp(36px,5vw,54px)';avatar.style.flexShrink='0';
    setBotAvatar(avatar,p);
    const identity=make('span',undefined,'competition-next-identity');
    const fullName=displayName(id);
    const name=make('span',fullName,'competition-next-name');
    name.setAttribute('title',fullName+(id===self?' (você)':''));
    const level=make('span',p&&!p.human?(BOT_LEVELS[rank.level-1]?.nome||rank.name):rank.name,'competition-next-level');
    level.style.color=rank.color;
    identity.appendChild(name);identity.appendChild(level);
    if(right){cell.appendChild(avatar);cell.appendChild(identity);}
    else{cell.appendChild(identity);cell.appendChild(avatar);}
    return cell;
  }
  duel.appendChild(side(m.a,false));
  duel.appendChild(make('span','×','competition-next-versus'));
  duel.appendChild(side(m.b,true));
  target.appendChild(duel);
}
function renderDashboard(){
  if(!competition)return;
  const c=competition.config,p=prizes(c.entry,c.count),m=room?ownFixture()||nextFixture(competition):nextFixture(competition);
  $('compDashTitle').textContent=FORMATS[c.format];$('compDashMeta').textContent=jogo.modeName(c.mode)+' · '+jogo.tableNames[c.table]+' · Quem bate '+c.target+' · '+c.count+' jogadores';
  $('compDashPrize').textContent='Premiação: '+fmt(p.net)+' fichas · '+p.places.slice(0,c.count===4?2:3).map((v,i)=>(i+1)+'º '+fmt(v)).join(' · ');
  const main=$('compDashMain');main.textContent='';
  if(competition.podium){
    const podium=make('div',undefined,'competition-podium');
    competition.podium.forEach((id,i)=>{const cell=make('div',undefined,'competition-medal');cell.appendChild(make('strong',['🥇 1º','🥈 2º','🥉 3º'][i]));cell.appendChild(portrait(person(id)));cell.appendChild(make('b',p.places[i]===0?'Sem prêmio':fmt(p.places[i])+' fichas'));podium.appendChild(cell);});
    main.appendChild(podium);settlePodium();
  }
  if(room)main.appendChild(renderAgenda());
  if(c.format==='campeonato')main.appendChild(tableFor(standings(competition),'Classificação'));
  if(c.format==='copa')for(const g of competition.groups)main.appendChild(tableFor(standings(competition,g.ids,g.name),'Grupo '+g.name));
  if(c.format!=='campeonato')main.appendChild(renderBracket());
  const games=make('details',undefined,'competition-results');games.appendChild(make('summary','Partidas · '+competition.matches.filter(x=>x.score).length+' / '+competition.matches.length));
  for(const f of competition.matches)games.appendChild(make('p',displayName(f.a)+' '+(f.score?f.score.join(' × '):' × ')+' '+displayName(f.b)+' · '+(f.group?'Grupo '+f.group:f.phase)+(tableInfo(f.id)?.reason?' · '+tableInfo(f.id).reason:'')));
  main.appendChild(games);
  renderNextMatch(m);
  if($('compNextLabel'))$('compNextLabel').textContent=room?'Seu próximo confronto':'Próximo confronto';
  if(room){
    if(!ownFixture()&&!competition.podium){$('compNextMatch').textContent='Nenhuma partida sua agendada';}
    const own=ownFixture(),t=tableInfo(own?.id);
    $('compPlay').classList.toggle('hidden',!own||!t||t.status!=='scheduled');
    $('compPlay').disabled=!!jogo.competitionMatch&&!jogo.competitionMatch.remote||!!t?.ready.includes(self);
    $('compPlay').textContent=t?.ready.includes(self)?'Presença confirmada':'Jogar';
    for(const id of ['compWatch','compSkip'])$(id).classList.add('hidden');
    $('compDashStatus').textContent=competition.podium?'Premiação processada.':t?.status==='live'?'Sua mesa está em andamento.':t?.ready.includes(self)?'Presença confirmada. Aguardando adversário.':own?'Sua próxima partida está disponível na agenda.':'Acompanhe as outras mesas pela agenda.';
    $('compExit').textContent=competition.podium?'Voltar ao menu':'Abandonar competição';
    return;
  }
  const canChoose=isHost()&&!competition.podium&&!!m,watch=botsOnly(m);
  const disabled=!!active||awaiting.size>0||!m;
  $('compPlay').classList.toggle('hidden',!canChoose||watch);
  $('compPlay').disabled=disabled;
  $('compPlay').textContent=m&&[m.a,m.b].includes(self)?'Jogar':'Iniciar confronto';
  for(const id of ['compWatch','compSkip']){
    $(id).classList.toggle('hidden',!canChoose||!watch);$(id).disabled=disabled;
  }
  $('compDashStatus').textContent=competition.podium?'Premiação processada.':active?'Confronto em andamento.':awaiting.size?'Aguardando retorno dos jogadores.':!isHost()?'Aguardando o anfitrião.':'Tudo pronto para o próximo confronto.';
  $('compExit').textContent=competition.podium?'Voltar ao menu':'Abandonar competição';
}
function showDashboard(){step('stepCompetitionDashboard');renderDashboard();}
function playNext(){
  if(room){const m=ownFixture(),t=tableInfo(m?.id);if(!m||t?.status!=='scheduled'||t.ready.includes(self))return;if(watchId||jogo.competitionMatch?.remote)stopWatching();room.toHost('ready-fixture',{fixture:m.id});return;}
  if(!isHost()||active||awaiting.size||!competition)return;
  const m=nextFixture(competition);if(!m||botsOnly(m))return;
  startFixture(m);
}
function startFixture(m,{recovering=false}={}){
  if(!room)active=m;
  if(![m.a,m.b].includes(self)){renderDashboard();return;}
  if(watchId||jogo.competitionMatch?.remote)stopWatching();
  if(jogo.competitionMatch)return;
  const c=competition.config,op=person(m.a===self?m.b:m.a);
  jogo.gameMode=c.mode;jogo.setTableDifficulty(c.table);jogo.seriesTarget=c.target;
  if(!op.human){
    jogo.competitionMatch={id:m.id,a:m.a,b:m.b,side:self===m.a?1:2,bot:true,timed:!!room};
    jogo.botLevel=op.level;jogo.botPlayer={nome:op.nome,foto:op.foto,level:op.level};
    jogo.launchMatch('bot',{skipIntro:recovering});return;
  }
  // Dois humanos: usa o protocolo de mesa existente com transporte pela sala.
  const side=self===m.a?1:2;
  jogo.stopOnline();jogo.competitionMatch={id:m.id,a:m.a,b:m.b,side,bot:false,timed:true};
  jogo.netRole=side===1?'host':'guest';jogo.netPlayer=side;jogo.netMatch=m.id;jogo.netSeq=0;
  jogo.onlineStake=0;jogo.netNames={1:person(m.a).nome,2:person(m.b).nome};jogo.netPhotos={1:person(m.a).foto,2:person(m.b).foto};jogo.netRanks={1:safeRP(person(m.a).rp),2:safeRP(person(m.b).rp)};
  jogo.netWaiting=true;jogo.netActive=false;jogo.netRematch=false;
  jogo.netConn={open:true,send:d=>{if(!room.sendMatch(m.id,d))setCompetitionPaused(true);},close(){this.open=false;}};
  jogo.launchMatch('online',{skipIntro:true});
  if(!recovering){presentTournament(person(self),op,0);room.openMatchLink(m.id,side,()=>{if(room&&jogo.competitionMatch?.id===m.id)room.toHost('ready-game',{fixture:m.id});});}else{jogo.netActive=true;jogo.netWaiting=false;}
}
function scoreForLocal(){
  const s=jogo.seriesWins,match=jogo.competitionMatch;
  if(!match||!s)return null;
  return match.bot&&match.side===2?[s[2],s[1]]:[s[1],s[2]];
}
export function competitionRoundFinished(){
  if(!jogo.competitionMatch)return;
  const m=jogo.competitionMatch;
  if(!jogo.seriesFinished){
    if(m.spectator){
      clearTimeout(spectatorTimer);
      const balls=jogo.balls;
      spectatorTimer=setTimeout(()=>{if(jogo.competitionMatch===m&&jogo.balls===balls&&jogo.gameOver&&!jogo.seriesFinished)jogo.requestRestart();},2200);
    }
    return;
  }
  const score=scoreForLocal();
  if(m.remote)return;
  if(m.spectator){if(active?.id===m.id)commitBotFixture(active,score);return;}
  if(!room){if(recordRankedResult(m.id,score)){active=null;settlePodium();}return;}
  if(m.bot||m.side===1){
    // Defer until physics has sent the final state to the other player.
    const id=m.id,currentRoom=room;setTimeout(()=>{if(room===currentRoom)room.toHost('result',{fixture:id,score});},0);
  }
}
export function competitionReturn(){
  if(!jogo.competitionMatch)return false;
  const m=jogo.competitionMatch;
  if(m.remote){stopWatching();return true;}
  if(!jogo.seriesFinished)return false;
  hideTable();if(room&&!m.spectator)room.toHost('returned',{fixture:m.id});
  showDashboard();return true;
}
export function competitionRestart(){
  if(!jogo.competitionMatch)return false;
  if(jogo.competitionPaused&&!jogo.competitionMatch.remote)return true;
  if(jogo.competitionMatch.remote){stopWatching();return true;}
  if(!jogo.gameOver)return true;
  if(jogo.seriesFinished){competitionReturn();return true;}
  return false; // same nega/online rematch as X1
}
// Relógio único, estados independentes por mesa. Os convidados não precisam do clique do anfitrião.
function stopAgenda(){
  clearInterval(agendaTimer);agendaTimer=null;clearTimeout(returnTimer);returnTimer=null;
  for(const w of workers.values())w.remove();workers.clear();frames.clear();returning.clear();streamWanted.clear();
  agenda=null;publicTables=[];watchId=null;lastOwn=null;countdowns=[];lastFrameAt=0;lastCheckpointAt=0;lastSessionWrite=0;
}
const tableInfo=id=>publicTables.find(t=>t.id===id);
const fixture=id=>competition?.matches.find(m=>m.id===id);
const ownFixture=()=>competition?.matches.find(m=>!m.score&&[m.a,m.b].includes(self)&&['scheduled','live'].includes(tableInfo(m.id)?.status));
let clockOffset=0;
const hostNow=()=>Date.now()+clockOffset;
function updateCountdowns(){
  for(const {el,t} of countdowns){
    const left=Math.max(0,Math.ceil((t.due-hostNow())/1000));
    el.textContent=t.status==='scheduled'?(left?new Date(t.due).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})+' · '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):'Aguardando mesa'):t.status==='live'?(t.reason?t.reason:t.pausedUntil?'Reconectando '+Math.max(0,Math.ceil((t.pausedUntil-hostNow())/1000))+'s':'● Ao vivo'):'Encerrado';
  }
}
function startAgendaClock(){
  clearInterval(agendaTimer);
  agendaTimer=setInterval(()=>{if(room?.host)hostTick();updateCountdowns();spectatorTick();saveResume();},1000);
}
function spectatorTick(){
  if(!jogo.competitionMatch?.remote)return;
  const own=ownFixture(),t=tableInfo(own?.id),button=$('compSpectatorBack');
  if(!button)return;
  if(t?.status==='scheduled'&&!t.ready.includes(self)){
    const s=Math.max(0,Math.ceil((t.due-hostNow())/1000));
    button.textContent='Voltar à agenda · seu jogo em '+Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
    if(s<=10){stopWatching();$('compDashStatus').textContent='Atenção: confirme sua presença antes que o tempo acabe!';}
  }else button.textContent='Voltar à agenda';
}
function publishAgenda(){
  if(!room?.host||!agenda)return;
  publicTables=agenda.public();
  const cp=makeCheckpoint();room.broadcast('agenda',{competition,tables:publicTables,now:Date.now(),checkpoint:cp});saveResume(true);
  applyAgendaChange();
}
function applyAgendaChange(){
  settlePodium();
  if(competition.podium){try{sessionStorage.removeItem(RESUME_KEY);}catch{}}
  const localMatch=jogo.competitionMatch;
  if(localMatch&&!localMatch.remote&&!room.recovering){const until=tableInfo(localMatch.id)?.pausedUntil||0;jogo.competitionPauseUntil=until?until-clockOffset:0;setCompetitionPaused(!!until);}
  const own=ownFixture();
  if(own&&own.id!==lastOwn){
    lastOwn=own.id;
    if(jogo.competitionMatch?.remote){stopWatching();jogo.showToast('Sua próxima partida está disponível!',4000);}
  }
  if(watchId){
    const t=tableInfo(watchId);
    if(t?.status==='live'&&!jogo.competitionMatch&&!own?.id)openView(watchId);
    else if(t?.status==='live'&&!jogo.competitionMatch&&own?.id&&!tableInfo(own.id)?.ready.includes(self))openView(watchId);
    if(t?.status==='done'){
      if(jogo.competitionMatch?.remote){hideTable();jogo.showToast('Confronto encerrado.',3000);showDashboard();}
      watchId=null;
    }
  }
  const match=jogo.competitionMatch;
  if(match&&!match.remote&&fixture(match.id)?.score){
    // Uma desistência administrativa também fecha uma mesa local que ficou pendente.
    if(!jogo.seriesFinished){hideTable();room.toHost('returned',{fixture:match.id});showDashboard();}
    else if(!returnTimer)returnTimer=setTimeout(()=>{returnTimer=null;if(jogo.competitionMatch===match)competitionReturn();},4500);
  }
  renderDashboard();
}
function hostTick(){
  if(!agenda||!room?.host||competition.podium)return;
  const now=Date.now();let changed=false;
  for(const [id,loss] of [...agenda.disconnected]){
    if(now>=loss.until){agenda.disconnected.delete(id);agenda.budgets.set(id,0);agenda.absent.add(id);changed=true;}
  }
  for(const t of agenda.tables.values()){
    if(t.status!=='live')continue;
    const lost=t.humans.filter(id=>agenda.absent.has(id));
    if(lost.length){const loser=lost[0],target=competition.config.target;finishOnline(t,loser===t.a?[0,target]:[target,0],lost.length===2?'W.O. duplo · desconexão':'W.O. · conexão encerrada');changed=true;}
  }
  for(const [id,until] of returning)if(now>=until){returning.delete(id);changed=true;}
  const before=agenda.tables.size;agenda.sync(now,new Set(returning.keys()));changed||=agenda.tables.size!==before;
  for(const t of [...agenda.tables.values()]){
    if(t.status!=='scheduled')continue;
    const m=fixture(t.id);
    if(!m||m.score)continue;
    if(!t.humans.length){
      if(now<t.due)continue;
      agenda.start(t);launchBotWorker(t,m);changed=true;
      continue;
    }
    const all=t.humans.every(id=>t.ready.includes(id)&&!agenda.absent.has(id)&&!agenda.disconnected.has(id));
    if(all){agenda.start(t);changed=true;launchOnlineFixture(m);continue;}
    if(now<t.due||t.humans.some(id=>agenda.disconnected.has(id)))continue;
    const present=t.humans.filter(id=>t.ready.includes(id)&&!agenda.absent.has(id)&&!agenda.disconnected.has(id));
    const winnerId=present[0]|| (t.humans.length===1?(m.a===t.humans[0]?m.b:m.a):[m.a,m.b][Math.random()<.5?0:1]);
    finishOnline(t,winnerId===m.a?[competition.config.target,0]:[0,competition.config.target],!present.length&&t.humans.length===2?'W.O. duplo · sorteio':'W.O.');
    changed=true;
  }
  const n=agenda.tables.size;agenda.sync(now,new Set(returning.keys()));changed||=agenda.tables.size!==n;
  if(changed)publishAgenda();
}
function finishOnline(t,score,reason=''){
  if(t.status==='done'||!recordRankedResult(t.id,score,{noRank:reason.startsWith('W.O. duplo')}))return false;
  const wasLive=t.status==='live';agenda.finish(t,reason);
  if(wasLive)room.relay.sync(null);
  if(wasLive)for(const id of t.humans)if(!agenda.absent.has(id))returning.set(id,Date.now()+10000);
  const w=workers.get(t.id);if(w){w.remove();workers.delete(t.id);}
  t.score=score;frames.delete(t.id);if(t.humans.length)room.to(t.humans.length===2?t.a:t.humans[0],'stream',{fixture:t.id,wanted:false});return true;
}
function launchOnlineFixture(m){
  room.broadcast('fixture',{fixture:m});
  if([m.a,m.b].includes(self))startFixture(m);
  notifyStream(agenda.tables.get(m.id));
}
function notifyStream(t){if(t?.humans.length&&t.status==='live')room.to(t.humans.length===2?t.a:t.humans[0],'stream',{fixture:t.id,wanted:true});}
function makeCheckpoint(){
  const t=[...agenda.tables.values()].find(t=>t.status==='live');
  const cp={competition:JSON.parse(JSON.stringify(competition)),agenda:agenda.checkpoint(),tables:agenda.public(),frame:t&&frames.get(t.id)||null,frameId:t?.id||null,now:Date.now(),coordinator:room.self};
  room.updateCheckpoint(cp);return cp;
}
function saveResume(force=false){
  if(!room?.started||!competition||competition.podium||!room.checkpoint||!sessionId||room.recovering&&!force)return;
  if(!force&&Date.now()-lastSessionWrite<2000)return;
  lastSessionWrite=Date.now();try{sessionStorage.setItem(RESUME_KEY,JSON.stringify({code:room.code,self:room.self,config:room.config,members:room.members,coordinator:room.coordinator,checkpoint:room.checkpoint,sessionId,accountId:account()?.id,at:Date.now()}));}catch{}
}
function resumeCompetition(){
  if(room)return;
  let meta;try{meta=JSON.parse(sessionStorage.getItem(RESUME_KEY)||'null');}catch{}
  if(!meta||meta.accountId!==account()?.id||Date.now()-meta.at>65000||!restoreCompetitionEntry(meta.sessionId)){try{sessionStorage.removeItem(RESUME_KEY);}catch{}return;}
  sessionId=meta.sessionId;self=meta.self;room=makeRoom();competition=meta.checkpoint.competition;publicTables=meta.checkpoint.tables;
  showDashboard();room.restore(meta);startAgendaClock();
}
function connectionInterrupted(){
  resetViewSequence();
  if(jogo.competitionMatch&&!jogo.competitionMatch.remote){jogo.competitionPauseUntil=Date.now()+60000;setCompetitionPaused(true);}
  $('compDashStatus').textContent='Reconectando à competição…';saveResume(true);
}
function mergeCheckpoint(cp){
  if(!cp)return;
  competition=cp.competition;publicTables=cp.tables;clockOffset=cp.now-Date.now();
  if(cp.frame&&cp.frameId)frames.set(cp.frameId,cp.frame);
}
function recoverRoom(cp){
  room.relay.clearLocal();resetViewSequence();
  mergeCheckpoint(cp);
  const m=ownFixture(),t=tableInfo(m?.id);
  if(t?.status==='live'){
    if(!jogo.competitionMatch)startFixture(m,{recovering:true});
    if(cp?.frame&&cp.frameId===m.id){cancelConfronto();jogo.onlineStake=0;restoreMatchFrame(cp.frame);if(!jogo.competitionMatch.bot)jogo.netActive=true;jogo.netWaiting=!jogo.competitionMatch.bot&&jogo.netRole==='guest'&&!!cp.frame.moving;}
    setCompetitionPaused(!!t.pausedUntil);
    if(jogo.seriesFinished&&(jogo.competitionMatch.bot||jogo.competitionMatch.side===1))competitionRoundFinished();
  }
  if(watchId&&tableInfo(watchId)?.status==='live')room.toHost('watch',{fixture:watchId,...relayPreference()});
  applyAgendaChange();saveResume(true);
}
function promoteRoom(cp){
  if(!cp){roomLost('Não há estado sincronizado para retomar.');return;}
  room.relay.clear();resetViewSequence();
  mergeCheckpoint(cp);agenda=new OnlineAgenda(competition);agenda.restore(cp.agenda);clockOffset=0;const ownLoss=agenda.disconnected.get(self);if(ownLoss){agenda.budgets.set(self,Math.max(0,ownLoss.until-Date.now()));agenda.disconnected.delete(self);}
  for(const p of room.members)if(p.id!==self&&!room.connected(p.id)&&!agenda.absent.has(p.id))markDisconnected(p.id);
  const t=[...agenda.tables.values()].find(t=>t.status==='live');
  if(t&&cp.frameId===t.id&&cp.frame?.seriesFinished){const f=cp.frame,score=t.humans.length===1&&t.humans[0]===t.b?[f.seriesWins[2],f.seriesWins[1]]:[f.seriesWins[1],f.seriesWins[2]];finishOnline(t,score);publishAgenda();hostTick();return;}
  if(t&&!t.humans.length)launchBotWorker(t,fixture(t.id),cp.frameId===t.id?cp.frame:null);
  if(t?.humans.includes(self)&&!jogo.competitionMatch)startFixture(fixture(t.id),{recovering:true});
  if(t){updatePause(t);if(t.humans.includes(self)&&cp.frameId===t.id&&cp.frame){cancelConfronto();restoreMatchFrame(cp.frame);if(!jogo.competitionMatch.bot)jogo.netActive=true;}}
  publishAgenda();hostTick();
}
function markDisconnected(id){
  if(agenda.absent.has(id)||agenda.disconnected.has(id))return;
  const remaining=agenda.budgets.get(id)??60000;agenda.disconnected.set(id,{start:Date.now(),until:Date.now()+remaining});
}
function updatePause(t){
  const losses=t.humans.map(id=>agenda.disconnected.get(id)?.until||0).filter(Boolean);
  const was=t.pausedUntil||0;t.pausedUntil=losses.length?Math.max(...losses):0;
  const frame=frames.get(t.id);
  for(const id of t.humans)room.to(id,'connection-pause',{fixture:t.id,paused:!!t.pausedUntil,until:t.pausedUntil,frame:was&&!t.pausedUntil?frame:null});
  if(was&&!t.pausedUntil&&!frame&&t.humans.length===2)room.to(t.a,'sync-game',{fixture:t.id});
}
function playerAbsent(id){
  if(!agenda||!room?.host)return;
  markDisconnected(id);returning.delete(id);room.relay.setOpt(id,false);
  for(const t of agenda.tables.values()){
    t.viewers.delete(id);
    if(t.status==='live'&&t.humans.includes(id))updatePause(t);
  }
  room.relay.sync([...agenda.tables.values()].find(t=>t.status==='live'));
  publishAgenda();
}
function playerResumed(id){
  if(!agenda||!room?.host)return;
  const loss=agenda.disconnected.get(id);
  if(loss){const left=Math.max(0,loss.until-Date.now());agenda.budgets.set(id,left);agenda.disconnected.delete(id);if(!left)agenda.absent.add(id);}
  for(const t of agenda.tables.values())if(t.status==='live'&&t.humans.includes(id)&&!agenda.absent.has(id))updatePause(t);
  hostTick();publishAgenda();
}
function launchBotWorker(t,m,checkpoint=null){
  const iframe=make('iframe');iframe.title='Mesa offline automática';iframe.style.cssText='position:fixed;width:1px;height:1px;left:-9999px;top:0;pointer-events:none;border:0';
  iframe.src=new URL('../index.html?competitionWorker=1',import.meta.url).href;
  workers.set(t.id,iframe);
  const currentRoom=room;
  const failed=()=>{if(room===currentRoom&&t.status==='live'&&workers.get(t.id)===iframe){iframe.remove();workers.delete(t.id);t.reason='Reiniciando mesa';publishAgenda();setTimeout(()=>{if(room===currentRoom&&t.status==='live'&&!workers.has(t.id))launchBotWorker(t,m,frames.get(t.id)||checkpoint);},5000);}};
  const startup=setTimeout(failed,20000);
  iframe.onerror=()=>{clearTimeout(startup);failed();};
  iframe.onload=()=>{
    clearTimeout(startup);
    if(room!==currentRoom||t.status!=='live'||workers.get(t.id)!==iframe)return;
    try{
      if(typeof iframe.contentWindow.competitionWorkerStart!=='function')throw Error('Mesa indisponível');
      t.reason='';iframe.contentWindow.competitionWorkerStart(competition.config,{1:person(m.a),2:person(m.b)},
        frame=>{if(room===currentRoom&&t.status==='live')relayFrame(t,frame);},
        score=>{if(room===currentRoom&&finishOnline(t,score)){hostTick();publishAgenda();}},checkpoint);
    }catch(e){console.error(e);failed();}
  };
  document.body.appendChild(iframe);
}
function relayFrame(t,frame){
  if(!frame||!Array.isArray(frame.balls)||t.pausedUntil)return;
  const copy=JSON.parse(JSON.stringify(frame));frames.set(t.id,copy);
  if(room.checkpoint){room.checkpoint.frame=copy;room.checkpoint.frameId=t.id;}
  const score=t.humans.length===1&&t.humans[0]===t.b?[frame.seriesWins?.[2]||0,frame.seriesWins?.[1]||0]:[frame.seriesWins?.[1]||0,frame.seriesWins?.[2]||0];
  const changed=JSON.stringify(t.score)!==JSON.stringify(score);t.score=score;
  room.relay.broadcast(t,copy);
  if(Date.now()-lastCheckpointAt>=250||changed){
    lastCheckpointAt=Date.now();room.broadcast('checkpoint-frame',{fixture:t.id,frame:copy,score});
    saveResume();if(changed)publishAgenda();
  }
}
export function competitionFrame(now){
  const m=jogo.competitionMatch;
  if(!room||room.recovering||!m||m.spectator||jogo.confrontoActive||jogo.competitionPaused||(!m.bot&&m.side!==1)||now-lastFrameAt<50)return;
  if(!m.bot&&!jogo.netActive)return;
  const t=tableInfo(m.id);if(t?.status==='done')return;
  lastFrameAt=now;room.toHost('frame',{fixture:m.id,frame:captureFrame()});
}
function requestWatch(id){
  if(!room||jogo.competitionMatch&&!jogo.competitionMatch.remote||ownFixture()&&tableInfo(ownFixture().id)?.ready.includes(self))return;
  if(watchId===id){stopWatching();return;}
  if(watchId)stopWatching();
  watchId=id;room.toHost('watch',{fixture:id,...relayPreference()});renderDashboard();
}
function openView(id){
  const m=fixture(id);if(!m||jogo.competitionMatch||m.score)return;
  const c=competition.config,both=humanIds(competition,m);
  const ids=both.length===1?[both[0],m.a===both[0]?m.b:m.a]:[m.a,m.b];
  jogo.gameMode=c.mode;jogo.setTableDifficulty(c.table);jogo.seriesTarget=c.target;jogo.onlineStake=0;
  jogo.competitionMatch={id,a:m.a,b:m.b,spectator:true,remote:true,timed:true,players:{1:person(ids[0]),2:person(ids[1])}};
  resetViewSequence();jogo.viewHUDKey='';jogo.launchMatch('local',{skipIntro:true});$('compSpectatorBack')?.classList.remove('hidden');spectatorTick();jogo.showToast('Assistindo ao confronto · use Menu para voltar à agenda',3000);
}
function stopWatching(){
  const id=watchId||(jogo.competitionMatch?.remote?jogo.competitionMatch.id:null);watchId=null;
  room?.relay.clearLocal();resetViewSequence();
  if(room&&id)room.toHost('unwatch',{fixture:id});
  if(jogo.competitionMatch?.remote)hideTable();
  if(competition)showDashboard();
}
function renderAgenda(){
  countdowns=[];
  const section=make('section',undefined,'competition-agenda');
  const heading=make('div',undefined,'agenda-heading');
  heading.appendChild(make('h3','Agenda de confrontos'));
  heading.appendChild(make('span',publicTables.filter(t=>t.status==='live').length+' mesa ao vivo','agenda-live-count'));section.appendChild(heading);
  const grid=make('div',undefined,'agenda-grid');
  const order={live:0,scheduled:1,done:2};const list=publicTables.slice().sort((a,b)=>order[a.status]-order[b.status]||(a.status==='done'?b.due-a.due:a.due-b.due));
  for(const t of list){
    const m=fixture(t.id);if(!m)continue;
    const mine=[m.a,m.b].includes(self),card=make('article',undefined,'agenda-card agenda-'+t.status+(mine?' agenda-own':''));
    const top=make('div',undefined,'agenda-card-top');top.appendChild(make('span',m.group?'Grupo '+m.group:m.phase));
    const time=make('b','','agenda-time '+(t.status==='live'?'is-live':''));top.appendChild(time);countdowns.push({el:time,t});card.appendChild(top);
    const duel=make('div',undefined,'agenda-duel');renderNextMatch(m,duel);card.appendChild(duel);
    card.appendChild(make('div',(m.score||t.score||[0,0]).join(' × ')+(t.status==='live'?' · '+t.viewers+' assistindo':''),'agenda-score'));
    if(t.status==='done'){grid.appendChild(card);continue;}
    const action=make('button',mine?(t.ready.includes(self)?'Presença confirmada':t.status==='live'?'Em jogo':'Jogar'):(watchId===m.id?'Cancelar transmissão':t.status==='live'?'Assistir partida':'Assistir ao iniciar'),mine?'btn-game':'secondary-button');
    action.disabled=mine?(t.status!=='scheduled'||t.ready.includes(self)):!!(ownFixture()&&tableInfo(ownFixture().id)?.ready.includes(self));
    action.addEventListener('click',mine?playNext:()=>requestWatch(m.id));card.appendChild(action);grid.appendChild(card);
  }
  if(!list.length)grid.appendChild(make('p','Preparando os próximos confrontos…','competition-note'));
  section.appendChild(grid);updateCountdowns();return section;
}
function handleRoom(sender,d){
  if(!room)return;
  if(room.host){
    if(room.relay.hostMessage(sender,d))return;
    if(d.type==='quit'){agenda?.absent.add(sender);agenda?.disconnected.delete(sender);hostTick();publishAgenda();return;}
    const t=agenda?.tables.get(d.fixture),m=fixture(d.fixture);
    if(!t||!m)return;
    if(d.type==='returned'&&t.status==='done'&&t.humans.includes(sender)){returning.delete(sender);hostTick();return;}
    if(d.type==='ready-fixture'){if(Date.now()>=t.due){hostTick();return;}if(agenda.markReady(t.id,sender)){hostTick();publishAgenda();}return;}
    if(d.type==='watch'&&!t.humans.includes(sender)&&t.status!=='done'){
      for(const other of agenda.tables.values())if(other.viewers.delete(sender))notifyStream(other);
      room.relay.setOpt(sender,d.relay===true,d.relayDesktop===true);t.viewers.add(sender);notifyStream(t);publishAgenda();
      room.to(sender,'watch-accepted',{fixture:t.id});if(frames.has(t.id))room.to(sender,'view-frame',{fixture:t.id,frame:frames.get(t.id)});return;
    }
    if(d.type==='unwatch'){t.viewers.delete(sender);room.relay.setOpt(sender,false);if(t.status==='live')room.relay.sync(t);notifyStream(t);publishAgenda();return;}
    if(t.status!=='live'||!t.humans.includes(sender)||t.pausedUntil)return;
    const both=t.humans.length===2,authority=both?m.a:t.humans[0];
    if(d.type==='ready-game'&&both){
      const already=t.gameReady.size===2;t.gameReady.add(sender);
      if(!already&&t.gameReady.size===2)room.to(m.a,'sync-game',{fixture:m.id});
    }else if(d.type==='packet'&&both&&d.packet?.v===5&&d.packet.match===m.id){
      room.to(sender===m.a?m.b:m.a,'packet',{fixture:m.id,packet:d.packet});
    }else if(d.type==='frame'&&sender===authority){relayFrame(t,d.frame);}
    else if(d.type==='result'&&sender===authority){if(finishOnline(t,d.score)){hostTick();publishAgenda();}}
    return;
  }
  if(d.type==='start'){
    self=room.self;competition=d.competition;publicTables=d.tables||[];clockOffset=d.now-Date.now();saveResume(true);showDashboard();startAgendaClock();applyAgendaChange();
  }else if(d.type==='agenda'){competition=d.competition;publicTables=d.tables||[];clockOffset=d.now-Date.now();applyAgendaChange();saveResume();}
  else if(d.type==='checkpoint-frame'){if(room.checkpoint){room.checkpoint.frame=d.frame;room.checkpoint.frameId=d.fixture;}frames.set(d.fixture,d.frame);const t=tableInfo(d.fixture);if(t){if(jogo.competitionMatch?.id===d.fixture&&!jogo.competitionMatch.bot&&jogo.competitionMatch.side===2)jogo.competitionClockLeft=d.frame.clockLeft;const k=d.score.join(':');if(t.score?.join(':')!==k){t.score=d.score;renderDashboard();}}saveResume();}
  else if(d.type==='fixture'){startFixture(d.fixture);}
  else if(d.type==='cancel'){roomLost(d.message||'Competição cancelada.');}
  else if(['sync-game','packet','watch-accepted','view-frame','stream','connection-pause','relay-grant','relay-revoke','relay-reward'].includes(d.type))deliverGame(d);
}
// Delivery to the local player is explicitly separated from host routing.
function deliverGame(d){
  if(d.type==='connection-pause'){
    if(jogo.competitionMatch?.id!==d.fixture||jogo.competitionMatch.remote)return;
    if(d.frame){cancelConfronto();restoreMatchFrame(d.frame);jogo.netWaiting=!jogo.competitionMatch.bot&&jogo.netRole==='guest'&&!!d.frame.moving;}
    jogo.competitionPauseUntil=d.until?d.until-clockOffset:0;
    setCompetitionPaused(d.paused);return;
  }
  if(d.type==='stream'){if(d.wanted)streamWanted.add(d.fixture);else streamWanted.delete(d.fixture);return;}
  if(d.type==='watch-accepted'){if(watchId===d.fixture&&tableInfo(d.fixture)?.status==='live')openView(d.fixture);return;}
  if(d.type==='relay-grant'){if(watchId===d.grant?.fixture&&(d.grant.parent!==self||relayEnabled()))room.relay.grant(d.grant);return;}
  if(d.type==='relay-revoke'){room.relay.drop(d.token);return;}
  if(d.type==='relay-reward'){awardRelay(d.key,d.amount);return;}
  if(d.type==='view-frame'){acceptView(d);return;}
  if(d.fixture!==jogo.competitionMatch?.id)return;
  if(d.type==='sync-game'&&jogo.netRole==='host'){
    jogo.netActive=true;jogo.netWaiting=false;onlineConfrontoReady();jogo.updateHUD();
    room.sendMatch(d.fixture,{v:5,type:'competition-init',match:d.fixture,state:jogo.onlineSnapshot()});
  }else if(d.type==='packet'){
    if(jogo.competitionPaused&&d.packet.type!=='competition-init')return;
    if(d.packet.type==='competition-init'&&jogo.netRole==='guest'){
      jogo.applyOnlineSnapshot(d.packet.state);jogo.netActive=true;jogo.netWaiting=false;onlineConfrontoReady();jogo.updateHUD();
    }else jogo.receivePeer(d.packet);
  }
}
export function initCompetitionUI(){
  $('chooseX1Flow').addEventListener('click',()=>step('stepMatchTypeView'));
  $('chooseCompetitionFlow').addEventListener('click',()=>step('stepCompetitionNetwork'));
  $('compChooseOffline').addEventListener('click',()=>{$('compNetwork').value='offline';showSetup();});
  $('compChooseOnline').addEventListener('click',()=>{$('compNetwork').value='online';$('compJoinPanel').classList.add('hidden');step('stepCompetitionOnline');});
  $('compCreateRoom').addEventListener('click',showSetup);
  $('compJoinRoom').addEventListener('click',()=>{$('compJoinPanel').classList.remove('hidden');$('compJoinStatus').textContent='';});
  $('backFromCompNetwork').addEventListener('click',()=>step('stepHomeView'));
  $('backFromCompOnline').addEventListener('click',()=>step('stepCompetitionNetwork'));
  $('backFromX1').addEventListener('click',()=>step('stepHomeView'));
  $('backFromCompSetup').addEventListener('click',()=>step($('compNetwork').value==='online'?'stepCompetitionOnline':'stepCompetitionNetwork'));
  $('compFormat').addEventListener('change',setupCounts);$('compNetwork').addEventListener('change',setupCounts);
  for(const id of ['compCount','compMode','compTable','compTarget','compEntry'])$(id).addEventListener('input',updateConfig);
  $('compStart').addEventListener('click',create);$('compJoin').addEventListener('click',join);
  $('compRoomAccept').addEventListener('click',accept);
  $('compRoomStart').addEventListener('click',startRoom);
  $('compRoomBack').addEventListener('click',()=>abandon({refund:true}));
  $('compRoomCopy').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(room?.code||'');$('compRoomStatus').textContent='Código copiado.';}catch{$('compRoomStatus').textContent='Selecione o código para copiar.';}});
  $('compPlay').addEventListener('click',playNext);$('compSpectatorBack')?.addEventListener('click',stopWatching);
  $('compWatch').addEventListener('click',watchNext);$('compSkip').addEventListener('click',skipNext);
  $('compExit').addEventListener('click',()=>{
    if(competition?.podium)abandon({refund:false});
    else jogo.openConfirm('Abandonar competição?',room?'Você perderá a inscrição. A competição continuará se outro participante permanecer conectado.':'A competição será encerrada. A inscrição não será devolvida.',()=>abandon({refund:false}));
  });
  Object.assign(jogo,{resumeCompetition,leaveCompetition,competitionRoundFinished,competitionRestart,competitionReturn,competitionLost:roomLost,skipSpectator});
}
