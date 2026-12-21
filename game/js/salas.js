// Sala separada da conexão X1. O anfitrião coordena os resultados fictícios.
// O DataChannel da sala também retransmite os pacotes de partidas humanas.
import { jogo } from './estado.js';
import { safeRP } from './ranking.js';
import { validConfig } from './competicoes.js';
import { safePeerPhoto } from './confronto.js';
const PREFIX='sinuca-comp-v3-', V=1;
const code=()=>jogo.onlineCode();
const name=s=>String(s||'Jogador').trim().slice(0,40)||'Jogador';
export class CompetitionRoom{
  constructor(events={}){this.events=events;this.peers=new Map();this.host=false;this.closed=false;this.members=[];this.peer=null;this.conn=null;this.accepted=false;}
  emit(type,...args){this.events[type]?.(...args);}
  send(c,type,data={}){if(!c?.open)return false;try{c.send({v:V,type,...data});return true;}catch{return false;}}
  broadcast(type,data){for(const c of this.peers.values())if(c.joined)this.send(c,type,data);}
  openPeer(id,callback){
    if(typeof Peer==='undefined'){this.emit('error','PeerJS indisponível. Verifique sua conexão.');return;}
    try{this.peer=new Peer(PREFIX+id,{debug:0});}
    catch{this.emit('error','Não foi possível criar conexão.');return;}
    const p=this.peer;this.timeout=setTimeout(()=>{if(!p.open&&!this.closed)this.emit('lost','Tempo de conexão esgotado.');},15000);
    p.on('open',()=>{clearTimeout(this.timeout);if(!this.closed)callback();});
    p.on('error',e=>{if(!this.closed)this.emit('lost',e.type==='peer-unavailable'?'Sala não encontrada.':'Falha na conexão da sala.');});
    p.on('close',()=>{if(!this.closed)this.emit('lost','Sala desconectada.');});
  }
  create(config,person){
    this.host=true;this.config=config;this.code=code();this.self='host';
    this.members=[{id:'host',nome:name(person.nome),foto:safePeerPhoto(person.foto),rp:safeRP(person.rp),human:true}];
    this.openPeer(this.code,()=>this.emit('members',this.members,this.code));
    this.peer?.on('connection',c=>{
      if(this.closed){c.close();return;}
      c.on('open',()=>{if(this.started||this.members.length>=this.config.count){this.send(c,'error',{message:'Sala cheia ou já iniciada.'});setTimeout(()=>c.close(),300);}});
      c.on('data',d=>this.hostData(c,d));
      c.on('close',()=>this.memberLost(c));c.on('error',()=>this.memberLost(c));
    });
  }
  join(roomCode,person){
    this.self='g-'+code()+code();
    this.openPeer(this.self,()=>{
      try{
        const c=this.conn=this.peer.connect(PREFIX+roomCode,{reliable:true,serialization:'json'});
        c.on('open',()=>this.send(c,'query',{nome:name(person.nome),foto:safePeerPhoto(person.foto),rp:safeRP(person.rp)}));
        c.on('data',d=>this.guestData(d));c.on('close',()=>{if(!this.closed)this.emit('lost','O anfitrião encerrou ou perdeu a conexão.');});
        c.on('error',()=>{if(!this.closed)this.emit('lost','Falha na sala.');});
        this.timeout=setTimeout(()=>{if(!this.config&&!this.closed)this.emit('lost','A sala não respondeu.');},15000);
      }catch{this.emit('lost','Não foi possível entrar na sala.');}
    });
  }
  hostData(c,d){
    if(this.closed||d?.v!==V)return;
    if(d.type==='query'&&!c.joined&&!this.started&&this.members.length<this.config.count){
      c.person={id:String(c.peer),nome:name(d.nome),foto:safePeerPhoto(d.foto),rp:safeRP(d.rp),human:true};
      this.send(c,'offer',{config:this.config,members:this.members,code:this.code});return;
    }
    if(d.type==='accept'&&c.person&&!c.joined&&!this.started&&this.members.length<this.config.count){
      c.joined=true;this.peers.set(c.person.id,c);this.members.push(c.person);
      this.send(c,'joined',{self:c.person.id});this.updateMembers();return;
    }
    if(d.type==='accept'&&!c.joined){this.send(c,'error',{message:'Não há vagas disponíveis.'});return;}
    if(c.joined&&this.started)this.emit('message',c.person.id,d);
  }
  guestData(d){
    if(this.closed||d?.v!==V)return;
    if(d.type==='offer'&&validConfig(d.config)&&!this.accepted){
      clearTimeout(this.timeout);this.config=d.config;this.code=d.code;this.members=d.members;this.emit('offer',d.config,d.members);return;
    }
    if(d.type==='joined'){this.self=d.self;return;}
    if(d.type==='members'){this.members=d.members;this.emit('members',d.members,this.code);return;}
    if(d.type==='error'){this.emit('lost',d.message||'Sala indisponível.');return;}
    if(this.accepted){if(d.type==='start')this.started=true;this.emit('message','host',d);}
  }
  accept(){this.accepted=true;return this.send(this.conn,'accept');}
  updateMembers(){this.broadcast('members',{members:this.members});this.emit('members',this.members,this.code);}
  memberLost(c){
    if(this.closed||!c.joined||!this.peers.has(c.person.id))return;
    this.peers.delete(c.person.id);
    if(this.started){this.emit('lost','Um participante perdeu a conexão. Competição cancelada.');return;}
    this.members=this.members.filter(p=>p.id!==c.person.id);this.updateMembers();
  }
  toHost(type,data){if(this.host)this.emit('message',this.self,{v:V,type,...data});else this.send(this.conn,type,data);}
  to(id,type,data){if(id===this.self)this.emit('deliver',{v:V,type,...data});else this.send(this.peers.get(id),type,data);}
  close(){if(this.closed)return;this.closed=true;clearTimeout(this.timeout);for(const c of this.peers.values())try{c.close();}catch{}try{this.conn?.close();}catch{}try{this.peer?.destroy();}catch{}this.peers.clear();}
}
