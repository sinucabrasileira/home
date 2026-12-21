import { jogo } from './estado.js';
import { account,awardRP } from './contas.js';
import { safeRP,rankFor,rankDelta,newRP,PODIUM_RP } from './ranking.js';
import { creditBalance,syncCreditUI } from './creditos.js';
import { BOT_LEVELS,botPlayers,setBotAvatar } from './bot-perfis.js';
import { localPortrait,cancelConfronto,presentTournament,onlineConfrontoReady } from './confronto.js';
import { reserveCompetition,finishCompetitionEntry } from './competicao-creditos.js';
import { FORMATS,sizes,validConfig,prizes,shuffle,createCompetition,standings,nextFixture,recordResult,simulateFixture,winner } from './competicoes.js';
import { CompetitionRoom } from './salas.js';
const $=id=>document.getElementById(id),fmt=n=>Number(n).toLocaleString('pt-BR');
const make=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=String(text);if(cls)el.className=cls;return el;};
let spectatorTimer=null;
let competition=null,room=null,active=null,awaiting=new Set(),roomTimer=null,joining=false,sessionId='',self='human',busy=false,exitInProgress=false;
const catalog=()=>jogo.competitionCatalog||BOT_LEVELS.flatMap((_,i)=>botPlayers(i+1).map((p,j)=>({id:'bot-'+i+'-'+j,nome:p.nome,foto:p.foto,level:i+1,human:false})));
const me=()=>({...localPortrait(),id:self,human:true});
const person=id=>competition?.participants.find(p=>p.id===id);
const displayName=id=>person(id)?.nome||'—';
const isHost=()=>!room||room.host;
const setStatus=s=>{$('compStatus').textContent=s||'';};
function step(id){jogo.showMenuStep(id);}
function hideTable(){
  clearTimeout(spectatorTimer);spectatorTimer=null;
  clearTimeout(jogo.botThinkTimer);clearTimeout(jogo.netTimeout);jogo.botAimPlan=null;
  jogo.isMoving=false;jogo.gameOverModal.classList.add('hidden');jogo.setMatchMenuOpen(false);
  cancelConfronto();jogo.stopOnline();jogo.matchType='local';jogo.competitionMatch=null;
}
function resetRuntime(){clearTimeout(spectatorTimer);spectatorTimer=null;clearInterval(roomTimer);roomTimer=null;active=null;awaiting.clear();competition=null;busy=false;joining=false;sessionId='';jogo.competitionMatch=null;}
function abandon({refund=false,home=true,message=''}={}){
  if(exitInProgress)return;exitInProgress=true;
  try{
    if(room?.host&&room.started&&!competition?.podium)room.broadcast('cancel',{message:message||'Competição encerrada pelo anfitrião.'});
    room?.close();room=null;
    finishCompetitionEntry(0,{refund});
    if(jogo.competitionMatch)hideTable();
    resetRuntime();
    if(home){step('stepHomeView');$('competitionNotice').textContent=message;}
  }finally{exitInProgress=false;}
}
export function leaveCompetition(){
  if(!competition&&!room)return true;
  abandon({refund:!!room&&!room.started||!!room&&room.started,message:'Competição encerrada.'});return true;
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
  if(competition?.podium){room?.close();room=null;renderDashboard();return;}
  abandon({refund:true,message:msg});
}
function makeRoom(){
  return new CompetitionRoom({
    error:roomLost,lost:roomLost,members:(list,code)=>{if(room&&!room.host&&room.accepted){self=room.self;$('compRoomStatus').textContent='Inscrição confirmada. Aguardando início.';}renderMembers(list,code);},
    offer:(c,list)=>{
      $('compRoomOffer').classList.remove('hidden');
      $('compRoomOfferText').textContent=FORMATS[c.format]+' · '+jogo.modeName(c.mode)+' · '+jogo.tableNames[c.table]+' · Quem bate '+c.target+' · '+c.count+' participantes · Entrada '+fmt(c.entry)+' fichas · Prêmio líquido '+fmt(prizes(c.entry,c.count).net);
      $('compRoomAccept').disabled=c.entry>creditBalance();renderMembers(list,room.code);
    },
    message:handleRoom,deliver:deliverGame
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
  room.broadcast('start',{competition});showDashboard();
}
// O anfitrião registra os deltas junto ao resultado, para que cada
// participante aplique somente os próprios RP, uma vez por confronto.
function recordRankedResult(id,score){
  const m=competition.matches.find(f=>f.id===id);
  if(!m||!recordResult(competition,id,score))return false;
  const players=[person(m.a),person(m.b)];
  const levels=players.map(p=>rankFor(p).level);
  m.rankDeltas=players.map((p,i)=>p.human?rankDelta(levels[i],levels[1-i],score[i]>score[1-i]):null);
  players.forEach((p,i)=>{if(p.human)p.rp=newRP(p.rp,m.rankDeltas[i]);});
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
  if(!isHost()||active||awaiting.size||!competition)return;
  const m=nextFixture(competition);if(!botsOnly(m))return;
  if(commitBotFixture(m,simulateFixture(competition,m)))renderDashboard();
}
function watchNext(){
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
function renderNextMatch(m){
  const target=$('compNextMatch');
  target.textContent=competition.podium?'Competição concluída':m?'':'Aguardando resultados';
  if(competition.podium||!m)return;
  const duel=make('span',undefined,'competition-next-duel');
  duel.setAttribute('aria-label',displayName(m.a)+' contra '+displayName(m.b));
  function side(id,right){
    const p=person(id),rank=rankFor(p);
    const cell=make('span',undefined,'competition-next-player'+(right?' is-right':' is-left'));
    const avatar=make('span',undefined,'competition-next-avatar');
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
  const c=competition.config,p=prizes(c.entry,c.count),m=nextFixture(competition);
  $('compDashTitle').textContent=FORMATS[c.format];$('compDashMeta').textContent=jogo.modeName(c.mode)+' · '+jogo.tableNames[c.table]+' · Quem bate '+c.target+' · '+c.count+' jogadores';
  $('compDashPrize').textContent='Premiação: '+fmt(p.net)+' fichas · '+p.places.slice(0,c.count===4?2:3).map((v,i)=>(i+1)+'º '+fmt(v)).join(' · ');
  const main=$('compDashMain');main.textContent='';
  if(competition.podium){
    const podium=make('div',undefined,'competition-podium');
    competition.podium.forEach((id,i)=>{const cell=make('div',undefined,'competition-medal');cell.appendChild(make('strong',['🥇 1º','🥈 2º','🥉 3º'][i]));cell.appendChild(portrait(person(id)));cell.appendChild(make('b',p.places[i]===0?'Sem prêmio':fmt(p.places[i])+' fichas'));podium.appendChild(cell);});
    main.appendChild(podium);settlePodium();
  }
  if(c.format==='campeonato')main.appendChild(tableFor(standings(competition),'Classificação'));
  if(c.format==='copa')for(const g of competition.groups)main.appendChild(tableFor(standings(competition,g.ids,g.name),'Grupo '+g.name));
  if(c.format!=='campeonato')main.appendChild(renderBracket());
  const games=make('details',undefined,'competition-results');games.appendChild(make('summary','Partidas · '+competition.matches.filter(x=>x.score).length+' / '+competition.matches.length));
  for(const f of competition.matches)games.appendChild(make('p',displayName(f.a)+' '+(f.score?f.score.join(' × '):' × ')+' '+displayName(f.b)+' · '+(f.group?'Grupo '+f.group:f.phase)));
  main.appendChild(games);
  renderNextMatch(m);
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
  if(!isHost()||active||awaiting.size||!competition)return;
  const m=nextFixture(competition);if(!m||botsOnly(m))return;
  if(!room){startFixture(m);return;}
  active=m;gameReady.clear();earlyReturned.clear();
  room.broadcast('fixture',{fixture:m});startFixture(m);
  renderDashboard();
}
function startFixture(m){
  active=m;
  if(![m.a,m.b].includes(self)){renderDashboard();return;}
  const c=competition.config,op=person(m.a===self?m.b:m.a);
  jogo.gameMode=c.mode;jogo.setTableDifficulty(c.table);jogo.seriesTarget=c.target;
  if(!op.human){
    jogo.competitionMatch={id:m.id,a:m.a,b:m.b,side:self===m.a?1:2,bot:true};
    jogo.botLevel=op.level;jogo.botPlayer={nome:op.nome,foto:op.foto,level:op.level};
    jogo.launchMatch('bot');return;
  }
  // Dois humanos: usa o protocolo de mesa existente com transporte pela sala.
  const side=self===m.a?1:2;
  jogo.stopOnline();jogo.competitionMatch={id:m.id,a:m.a,b:m.b,side,bot:false};
  jogo.netRole=side===1?'host':'guest';jogo.netPlayer=side;jogo.netMatch=m.id;jogo.netSeq=0;
  jogo.onlineStake=0;jogo.netNames={1:person(m.a).nome,2:person(m.b).nome};jogo.netPhotos={1:person(m.a).foto,2:person(m.b).foto};jogo.netRanks={1:safeRP(person(m.a).rp),2:safeRP(person(m.b).rp)};
  jogo.netWaiting=true;jogo.netActive=false;jogo.netRematch=false;
  jogo.netConn={open:true,send:d=>room.toHost('packet',{fixture:m.id,packet:d}),close(){this.open=false;}};
  jogo.launchMatch('online',{skipIntro:true});
  presentTournament(person(self),op,0);
  room.toHost('ready-game',{fixture:m.id});
}
let gameReady=new Set(),earlyReturned=new Set(),lastFinished='';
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
  if(!jogo.seriesFinished)return false;
  hideTable();if(room&&!m.spectator)room.toHost('returned',{fixture:m.id});
  showDashboard();return true;
}
export function competitionRestart(){
  if(!jogo.competitionMatch)return false;
  if(!jogo.gameOver)return true;
  if(jogo.seriesFinished){competitionReturn();return true;}
  return false; // same nega/online rematch as X1
}
function handleRoom(sender,d){
  if(!room)return;
  if(room.host){
    if(!active&&d.type==='returned'&&d.fixture===lastFinished){awaiting.delete(sender);renderDashboard();return;}
    const m=active;if(!m||d.fixture!==m.id||![m.a,m.b].includes(sender))return;
    const both=person(m.a).human&&person(m.b).human;
    if(d.type==='ready-game'&&both){
      gameReady.add(sender);
      if(gameReady.has(m.a)&&gameReady.has(m.b))room.to(m.a,'sync-game',{fixture:m.id});
    }else if(d.type==='packet'&&both&&d.packet?.v===5&&d.packet.match===m.id){
      room.to(sender===m.a?m.b:m.a,'packet',{fixture:m.id,packet:d.packet});
    }else if(d.type==='result'&&(both?sender===m.a:person(sender).human)){
      if(!recordRankedResult(m.id,d.score))return;
      lastFinished=m.id;awaiting=new Set([m.a,m.b].filter(id=>person(id).human&&!earlyReturned.has(id)));active=null;gameReady.clear();
      room.broadcast('update',{competition});settlePodium();renderDashboard();
    }else if(d.type==='returned'){earlyReturned.add(sender);renderDashboard();}
    return;
  }
  if(d.type==='start'){
    self=room.self;competition=d.competition;showDashboard();
  }else if(d.type==='watching'){active=d.fixture;renderDashboard();}
  else if(d.type==='fixture'){startFixture(d.fixture);}
  else if(d.type==='update'){competition=d.competition;active=null;settlePodium();renderDashboard();}
  else if(d.type==='cancel'){roomLost(d.message||'Competição cancelada.');}
  else if(d.type==='sync-game'||d.type==='packet')deliverGame(d);
}
// Delivery to the local player is explicitly separated from host routing.
function deliverGame(d){
  if(d.fixture!==jogo.competitionMatch?.id)return;
  if(d.type==='sync-game'&&jogo.netRole==='host'){
    jogo.netActive=true;jogo.netWaiting=false;onlineConfrontoReady();jogo.updateHUD();
    room.toHost('packet',{fixture:d.fixture,packet:{v:5,type:'competition-init',match:d.fixture,state:jogo.onlineSnapshot()}});
  }else if(d.type==='packet'){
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
  $('compPlay').addEventListener('click',playNext);
  $('compWatch').addEventListener('click',watchNext);$('compSkip').addEventListener('click',skipNext);
  $('compExit').addEventListener('click',()=>{
    if(competition?.podium)abandon({refund:false});
    else jogo.openConfirm('Abandonar competição?','A competição será encerrada.'+(room?' As inscrições serão devolvidas.':' A inscrição não será devolvida.'),()=>abandon({refund:!!room}));
  });
  Object.assign(jogo,{leaveCompetition,competitionRoundFinished,competitionRestart,competitionReturn,competitionLost:roomLost,skipSpectator});
}
