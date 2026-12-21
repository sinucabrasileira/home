// A competição online possui uma única mesa agendada ou em jogo.
export const BOT_DELAY=30000, SOLO_DELAY=60000, DUO_DELAY=120000, RECONNECT_MS=60000;
export const humanIds=(c,m)=>[m.a,m.b].filter(id=>c.participants.find(p=>p.id===id)?.human);
export class OnlineAgenda {
  constructor(c){this.c=c;this.tables=new Map();this.absent=new Set();this.disconnected=new Map();this.budgets=new Map();}
  sync(now,blocked=new Set()){
    if([...this.tables.values()].some(t=>t.status!=='done'))return;
    const m=this.c.matches.find(m=>!m.score);if(!m||blocked.has(m.a)||blocked.has(m.b))return;
    const humans=humanIds(this.c,m);for(const id of humans)if(!this.disconnected.has(id)&&!this.absent.has(id))this.budgets.delete(id);
    const delay=humans.length===2?DUO_DELAY:humans.length===1?SOLO_DELAY:BOT_DELAY;
    this.tables.set(m.id,{id:m.id,a:m.a,b:m.b,status:'scheduled',due:now+delay,ready:[],viewers:new Set(),gameReady:new Set(),humans,score:[0,0]});
  }
  public(){return Array.from(this.tables.values(),t=>({id:t.id,status:t.status,due:t.due,ready:[...t.ready],reason:t.reason||'',score:t.score||[0,0],viewers:t.viewers.size,pausedUntil:t.pausedUntil||0,rounds:t.rounds||0}));}
  markReady(id,player){const t=this.tables.get(id);if(!t||t.status!=='scheduled'||!t.humans.includes(player)||this.absent.has(player)||this.disconnected.has(player))return false;if(!t.ready.includes(player))t.ready.push(player);return true;}
  start(t){if(t.status!=='scheduled')return false;t.status='live';return true;}
  finish(t,reason=''){t.status='done';t.reason=reason;t.pausedUntil=0;}
  checkpoint(){return {tables:[...this.tables.values()].map(t=>({...t,viewers:[...t.viewers],gameReady:[...t.gameReady]})),absent:[...this.absent],disconnected:[...this.disconnected],budgets:[...this.budgets]};}
  restore(s){if(!s)return;this.tables=new Map(s.tables.map(t=>[t.id,{...t,viewers:new Set(t.viewers),gameReady:new Set(t.gameReady)}]));this.absent=new Set(s.absent);this.disconnected=new Map(s.disconnected);this.budgets=new Map(s.budgets);}
}
