// A chave da sala no servidor de sinalização PeerJS é o árbitro da eleição:
// somente quem conseguir registrar o ID da sala pode coordená-la.
import { CompetitionRelay } from './competition-relay.js';
import { jogo } from './estado.js';
import { safeRP } from './ranking.js';
import { validConfig } from './competicoes.js';
import { safePeerPhoto } from './confronto.js';
const PREFIX='sinuca-comp-v5-',V=2;
const code=()=>jogo.onlineCode();
const name=s=>String(s||'Jogador').trim().slice(0,40)||'Jogador';
export class CompetitionRoom{
  constructor(events={}){this.events=events;this.peers=new Map();this.host=false;this.closed=false;this.members=[];this.peer=null;this.client=null;this.server=null;this.conn=null;this.accepted=false;this.recovering=false;this.checkpoint=null;this.coordinator='';this.relay=new CompetitionRelay(this);}
  emit(type,...args){return this.events[type]?.(...args);}
  send(c,type,data={}){if(!c?.open)return false;if((type==='view-frame'||type==='frame')&&(c.dataChannel?.bufferedAmount||0)>262144)return false;try{c.send({v:V,type,...data});return true;}catch{return false;}}
  broadcast(type,data){for(const c of this.peers.values())if(c.joined)this.send(c,type,data);}
  updateCheckpoint(snapshot){this.checkpoint=snapshot;}
  create(config,person){
    this.host=true;this.config=config;this.code=code();this.self=PREFIX+'h-'+code()+code();this.coordinator=this.self;
    this.members=[{id:this.self,nome:name(person.nome),foto:safePeerPhoto(person.foto),rp:safeRP(person.rp),human:true}];
    this.openServer(false);
  }
  openServer(election){
    if(this.closed||this.claiming)return;
    if(typeof Peer==='undefined'){this.emit('error','PeerJS indisponível.');return;}
    let p;try{p=new Peer(PREFIX+this.code,{debug:0});}catch{if(!election)this.emit('lost','Não foi possível criar sala.');return;}
    this.claiming=p;
    const fail=()=>{if(this.claiming!==p)return;this.claiming=null;clearTimeout(this.claimTimer);try{p.destroy();}catch{}if(election)this.retry();else this.emit('lost','Não foi possível criar sala.');};
    this.claimTimer=setTimeout(fail,12000);
    p.on('open',()=>{
      if(this.closed||this.claiming!==p){try{p.destroy();}catch{}return;}
      clearTimeout(this.claimTimer);this.claiming=null;this.server=p;this.peer=p;this.host=true;this.coordinator=this.self;this.recovering=false;
      clearTimeout(this.retryTimer);this.retryTimer=null;clearTimeout(this.deadlineTimer);
      if(election){this.conn?.close();this.conn=null;this.emit('promoted',this.checkpoint);}
      else this.emit('members',this.members,this.code);
    });
    p.on('connection',c=>this.bindServer(c));
    p.on('error',()=>{if(this.claiming===p)fail();});
    p.on('close',()=>{if(this.closed)return;if(this.claiming===p){fail();return;}if(this.server===p)this.serverLost();});
    p.on('disconnected',()=>{if(this.server===p&&!this.closed){try{p.reconnect();}catch{}}});
  }
  serverLost(){
    if(!this.started){this.emit('lost','Sala desconectada.');return;}
    this.server=null;this.host=false;for(const c of this.peers.values())try{c.close();}catch{}this.peers.clear();this.beginRecovery();
  }
  bindServer(c){
    if(this.closed){c.close();return;}
    c.on('data',d=>this.hostData(c,d));
    c.on('close',()=>this.memberLost(c));c.on('error',()=>this.memberLost(c));
  }
  join(roomCode,person){
    this.code=roomCode;this.self=PREFIX+'g-'+code()+code();this.person=person;this.openClient();
  }
  restore(meta){
    this.code=meta.code;this.self=meta.self;this.config=meta.config;this.members=meta.members;this.coordinator=meta.coordinator;
    this.checkpoint=meta.checkpoint;this.accepted=this.started=true;this.beginRecovery();
  }
  openClient(){
    if(this.closed)return;
    if(this.client?.open){this.connect();return;}
    if(this.clientOpening)return;
    this.clientOpening=true;
    let p;try{p=new Peer(this.self,{debug:0});}catch{this.clientOpening=false;this.retry();return;}
    this.client=p;if(!this.host)this.peer=p;
    p.on('connection',c=>this.relay.incoming(c));
    p.on('open',()=>{if(this.closed||this.client!==p)return;this.clientOpening=false;this.connect();});
    p.on('error',e=>{
      if(this.closed||this.client!==p||this.host)return;
      // Um colaborador indisponível não deve derrubar a conexão da sala.
      if(e.type==='peer-unavailable'&&this.conn?.open&&!this.recovering)return;
      if(!this.started){this.emit('lost',e.type==='peer-unavailable'?'Sala não encontrada.':'Falha de conexão.');return;}
      if(this.clientOpening){this.clientOpening=false;this.client=null;try{p.destroy();}catch{}}
      this.beginRecovery();this.retry();
    });
    p.on('close',()=>{if(this.closed||this.client!==p)return;this.client=null;this.clientOpening=false;if(!this.host)this.beginRecovery();});
    p.on('disconnected',()=>{try{p.reconnect();}catch{}});
  }
  connect(){
    if(this.closed||this.host||!this.client?.open||this.connecting)return;
    this.connecting=true;
    let c;try{c=this.client.connect(PREFIX+this.code,{reliable:true,serialization:'json'});}catch{this.connecting=false;this.retry();return;}
    this.conn=c;
    clearTimeout(this.connectTimer);this.connectTimer=setTimeout(()=>{if(this.conn===c){this.connecting=false;try{c.close();}catch{}if(this.started)this.retry();else this.emit('lost','A sala não respondeu.');}},5000);
    c.on('open',()=>{if(this.conn!==c||this.host)return;
      if(this.started)this.send(c,'resume',{self:this.self});
      else{const p=this.person;this.send(c,'query',{nome:name(p.nome),foto:safePeerPhoto(p.foto),rp:safeRP(p.rp)});}
    });
    c.on('data',d=>{if(this.conn===c&&!this.host)this.guestData(d);});
    const lost=()=>{if(this.closed||this.host||this.conn!==c)return;this.conn=null;this.connecting=false;clearTimeout(this.connectTimer);if(this.started)this.beginRecovery();else this.emit('lost','Sala desconectada.');};
    c.on('close',lost);c.on('error',lost);
  }
  beginRecovery(){
    if(this.closed||this.host)return;
    if(!this.started){this.emit('lost','Sala desconectada.');return;}
    if(!this.recovering){this.relay.clearLocal();this.recovering=true;this.recoveryAt=Date.now();this.connecting=false;this.emit('reconnecting');this.deadlineTimer=setTimeout(()=>{if(this.recovering&&!this.host)this.emit('lost','Tempo de reconexão esgotado.');},60000);}
    this.retry();
  }
  retry(){
    if(this.closed||this.host||!this.started||!this.recovering||this.retryTimer)return;
    this.retryTimer=setTimeout(()=>{
      this.retryTimer=null;if(this.closed||this.host||!this.recovering)return;
      const rank=Math.max(0,this.members.findIndex(p=>p.id===this.self));
      if(this.checkpoint&&Date.now()-this.recoveryAt>=2500+rank*1000&&!this.connecting)this.openServer(true);
      if(!this.connecting)this.openClient();
      this.retry();
    },1500);
  }
  hostData(c,d){
    if(this.closed||!this.host||d?.v!==V)return;
    if(d.type==='resume'&&this.started){
      const member=this.members.find(p=>p.id===String(c.peer)&&p.id===d.self);
      if(!member){this.send(c,'error',{message:'Vaga não reconhecida.'});return;}
      const old=this.peers.get(member.id);c.person=member;c.joined=true;this.peers.set(member.id,c);if(old&&old!==c)try{old.close();}catch{}
      this.send(c,'resumed',{checkpoint:this.checkpoint,coordinator:this.self,members:this.members});this.emit('resumed',member.id);return;
    }
    if(d.type==='query'&&!c.joined&&!this.started&&this.members.length<this.config.count){
      c.person={id:String(c.peer),nome:name(d.nome),foto:safePeerPhoto(d.foto),rp:safeRP(d.rp),human:true};
      this.send(c,'offer',{config:this.config,members:this.members,code:this.code});return;
    }
    if(d.type==='accept'&&c.person&&!c.joined&&!this.started&&this.members.length<this.config.count){
      c.joined=true;this.peers.set(c.person.id,c);this.members.push(c.person);
      this.send(c,'joined',{self:c.person.id});this.updateMembers();return;
    }
    if(!c.joined){this.send(c,'error',{message:'Sala cheia ou já iniciada.'});return;}
    if(c.joined&&this.started&&this.peers.get(c.person.id)===c)this.emit('message',c.person.id,d);
  }
  guestData(d){
    if(this.closed||d?.v!==V)return;
    if(d.type==='offer'&&validConfig(d.config)&&!this.accepted){clearTimeout(this.connectTimer);this.connecting=false;this.config=d.config;this.code=d.code;this.members=d.members;this.emit('offer',d.config,d.members);return;}
    if(d.type==='joined'){this.self=d.self;return;}
    if(d.type==='members'){this.members=d.members;this.emit('members',d.members,this.code);return;}
    if(d.type==='resumed'&&this.started){
      clearTimeout(this.connectTimer);clearTimeout(this.retryTimer);clearTimeout(this.deadlineTimer);this.retryTimer=null;this.connecting=false;this.recovering=false;
      if(this.claiming){const pending=this.claiming;this.claiming=null;clearTimeout(this.claimTimer);try{pending.destroy();}catch{}}
      this.coordinator=d.coordinator;this.members=d.members;this.checkpoint=d.checkpoint||this.checkpoint;this.emit('recovered',this.checkpoint);return;
    }
    if(d.type==='error'){if(this.started){this.connecting=false;this.retry();}else this.emit('lost',d.message||'Sala indisponível.');return;}
    if(this.accepted){if(d.type==='start'){this.started=true;this.coordinator=d.coordinator;this.members=d.members||this.members;}if(d.checkpoint)this.checkpoint=d.checkpoint;this.emit('message',this.coordinator,d);}
  }
  accept(){this.accepted=true;return this.send(this.conn,'accept');}
  updateMembers(){this.broadcast('members',{members:this.members});this.emit('members',this.members,this.code);}
  memberLost(c){
    if(this.closed||!c.joined||this.peers.get(c.person.id)!==c)return;
    this.peers.delete(c.person.id);
    if(this.started){this.emit('absent',c.person.id);return;}
    this.members=this.members.filter(p=>p.id!==c.person.id);this.updateMembers();
  }
  // Canal de dados direto da mesa, independente do Peer da coordenação.
  // Se a rota direta não abrir, a sala continua como transporte de reserva.
  openMatchLink(fixture,side,ready){
    this.closeMatchLink();
    const base=PREFIX+'table-'+this.code+'-'+fixture+'-',link={fixture,side,ready:false,closed:false,conn:null,peer:null};
    this.matchLink=link;
    const finish=()=>{if(link.closed||link.ready)return;link.ready=true;clearTimeout(link.timer);ready();};
    const fallback=()=>{if(link.closed)return;link.direct=false;finish();};
    const bind=c=>{
      if(link.closed){c.close();return;}link.conn=c;
      c.on('open',()=>{if(!link.closed&&!link.ready){link.direct=true;finish();}});
      c.on('data',d=>{if(!link.closed&&d?.v===5&&d.match===fixture)this.emit('deliver',{type:'packet',fixture,packet:d});});
      c.on('close',fallback);c.on('error',fallback);
    };
    try{
      const p=link.peer=new Peer(base+side,{debug:0});
      p.on('connection',c=>{if(side===1&&c.peer===base+'2')bind(c);else c.close();});
      p.on('open',()=>{if(side===2&&!link.closed)bind(p.connect(base+'1',{reliable:true,serialization:'json'}));});
      p.on('error',fallback);p.on('close',fallback);
      link.timer=setTimeout(fallback,6000);
    }catch{fallback();}
  }
  sendMatch(fixture,packet){
    const l=this.matchLink;
    if(l?.fixture===fixture&&l.direct&&l.conn?.open)try{l.conn.send(packet);return true;}catch{l.direct=false;}
    return this.toHost('packet',{fixture,packet});
  }
  closeMatchLink(){
    const l=this.matchLink;this.matchLink=null;if(!l)return;l.closed=true;clearTimeout(l.timer);
    try{l.conn?.close();}catch{}try{l.peer?.destroy();}catch{}
  }
  connected(id){return this.host?(id===this.self||!!this.peers.get(id)?.open):!this.recovering&&!!this.conn?.open;}
  toHost(type,data){if(this.host)this.emit('message',this.self,{v:V,type,...data});else return this.send(this.conn,type,data);return true;}
  to(id,type,data){if(id===this.self)this.emit('deliver',{v:V,type,...data});else this.send(this.peers.get(id),type,data);}
  close(){if(this.closed)return;this.closed=true;this.relay.clear();this.closeMatchLink();for(const t of ['claimTimer','retryTimer','deadlineTimer','connectTimer'])clearTimeout(this[t]);for(const c of this.peers.values())try{c.close();}catch{}try{this.conn?.close();}catch{}for(const p of new Set([this.claiming,this.client,this.server]))try{p?.destroy();}catch{}this.peers.clear();}
}
