// A rede auxiliar transporta SOMENTE imagens de estado, nunca tacadas ou resultados.
const MAX_CHILDREN=4, ACK_MAX=2200, CONNECT_TIMEOUT=4500, RETRY=20000;
const token=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
export class CompetitionRelay {
  constructor(room){this.room=room;this.opted=new Map();this.routes=new Map();this.cooldown=new Map();this.credits=new Map();this.seq=0;this.epoch=token();this.grants=new Map();this.links=new Map();this.lastAck=0;}
  setOpt(id,wants,desktop=false){if(wants)this.opted.set(id,!!desktop);else this.opted.delete(id);}
  hostMessage(sender,d){
    if(d.type==='relay-failed'){
      const r=[...this.routes.values()].find(r=>r.token===d.token&&[r.parent,r.child].includes(sender));
      if(r)this.revoke(r.child,Date.now(),true);
      return true;
    }
    if(d.type!=='relay-ack')return false;
    const r=this.routes.get(sender),now=Date.now();
    if(r&&r.token===d.token&&r.fixture===d.fixture&&Number.isSafeInteger(d.seq)&&d.seq>r.ackSeq&&d.seq<=this.seq&&d.seq>=this.seq-60){
      r.ack=now;r.ackSeq=d.seq;
    }
    return true;
  }
  revoke(child,now=Date.now(),retry=false){
    const r=this.routes.get(child);if(!r)return;
    this.routes.delete(child);
    for(const id of [r.parent,r.child])this.room.to(id,'relay-revoke',{token:r.token});
    if(retry)this.cooldown.set(child,now+RETRY);
  }
  sync(t,now=Date.now()){
    if(!t||t.status!=='live'){for(const id of [...this.routes.keys()])this.revoke(id,now);return;}
    const viewers=[...t.viewers].filter(id=>id!==this.room.self&&this.room.connected(id));
    const roots=viewers.filter(id=>this.opted.has(id)).sort((a,b)=>Number(this.opted.get(b))-Number(this.opted.get(a))).slice(0,Math.ceil(viewers.length/(MAX_CHILDREN+1)));
    for(const [id,r] of [...this.routes]){
      const stale=now-(r.ack||r.created)> (r.ack?ACK_MAX:CONNECT_TIMEOUT);
      if(r.fixture!==t.id||!viewers.includes(id)||!roots.includes(r.parent)||roots.includes(id)||stale)this.revoke(id,now,stale);
    }
    for(const child of viewers){
      if(roots.includes(child)||this.routes.has(child)||(this.cooldown.get(child)||0)>now)continue;
      const parent=roots.find(id=>[...this.routes.values()].filter(r=>r.parent===id).length<MAX_CHILDREN);
      if(!parent)break;
      const r={fixture:t.id,parent,child,token:token(),created:now,ack:0,ackSeq:0};
      this.routes.set(child,r);
      this.room.to(parent,'relay-grant',{grant:r});this.room.to(child,'relay-grant',{grant:r});
    }
    // Um colaborador recebe no máximo um segundo de contribuição por segundo real,
    // independentemente de quantos espectadores atende.
    for(const parent of roots){
      const good=[...this.routes.values()].some(r=>r.parent===parent&&r.ack&&now-r.ack<=ACK_MAX);
      const v=this.credits.get(parent)||{ms:0,last:now,n:0};
      if(good)v.ms+=Math.min(1000,Math.max(0,now-v.last));v.last=now;
      if(v.ms>=60000){v.ms-=60000;this.room.to(parent,'relay-reward',{key:this.epoch+':'+parent+':'+(++v.n),amount:1});}
      this.credits.set(parent,v);
    }
  }
  broadcast(t,frame){
    const now=Date.now();this.sync(t,now);const seq=++this.seq;
    for(const id of t.viewers){
      const r=this.routes.get(id);
      if(r?.ack&&now-r.ack<=ACK_MAX)continue; // rota direta confirmada pelo espectador
      this.room.to(id,'view-frame',{fixture:t.id,frame,seq,epoch:this.epoch});
    }
  }
  // O cliente mantém apenas os canais concedidos pelo coordenador.
  grant(g){
    const me=this.room.self;
    if(!g||typeof g.token!=='string'||![g.parent,g.child].includes(me)||g.parent===g.child)return;
    if(this.grants.has(g.token))return;
    this.grants.set(g.token,g);
    if(me!==g.child)return;
    try{
      const c=this.room.client?.connect(g.parent,{reliable:true,serialization:'json'});
      if(!c){this.drop(g.token);return;}
      this.links.set(g.token,c);
      c.on('open',()=>{if(this.links.get(g.token)===c)c.send({type:'relay-hello',token:g.token});});
      c.on('data',d=>{
        if(this.links.get(g.token)!==c||d?.type!=='relay-frame'||d.token!==g.token||d.fixture!==g.fixture||!Number.isSafeInteger(d.seq))return;
        const accepted=this.room.emit('relayFrame',d);
        // ACK vem do destinatário, não de quem recebe a recompensa.
        const now=Date.now();
        if(accepted!==false&&now-this.lastAck>=700){this.lastAck=now;this.room.toHost('relay-ack',{token:g.token,fixture:g.fixture,seq:d.seq});}
      });
      c.on('close',()=>this.dropIf(g.token,c));c.on('error',()=>this.dropIf(g.token,c));
    }catch{this.drop(g.token);}
  }
  incoming(c){
    let bound=false;
    c.on('data',d=>{
      if(bound)return;
      const g=this.grants.get(d?.token);
      if(d?.type!=='relay-hello'||!g||g.parent!==this.room.self||g.child!==c.peer){c.close();return;}
      bound=true;const old=this.links.get(g.token);this.links.set(g.token,c);if(old&&old!==c)old.close();
      c.on('close',()=>this.dropIf(g.token,c));c.on('error',()=>this.dropIf(g.token,c));
    });
    c.on('error',()=>{if(!bound)try{c.close();}catch{}});
    // Uma conexão sem autorização válida não transmite dados.
    setTimeout(()=>{if(!bound)try{c.close();}catch{}},5000);
  }
  forward(d){
    for(const [id,g] of this.grants){
      if(g.parent!==this.room.self||g.fixture!==d.fixture)continue;
      const c=this.links.get(id);if(!c?.open||(c.dataChannel?.bufferedAmount||0)>262144)continue;
      try{c.send({type:'relay-frame',token:id,fixture:d.fixture,frame:d.frame,seq:d.seq,epoch:d.epoch});}catch{this.drop(id);}
    }
  }
  dropIf(id,c){if(this.links.get(id)===c){this.drop(id);this.room.toHost('relay-failed',{token:id});}}
  drop(id){const c=this.links.get(id);this.links.delete(id);this.grants.delete(id);try{c?.close();}catch{}}
  clearLocal(){for(const id of [...this.grants.keys()])this.drop(id);this.lastAck=0;}
  clear(){this.clearLocal();this.routes.clear();this.opted.clear();this.cooldown.clear();this.credits.clear();}
}
