// A habilidade depende do nível, não do nome ou da foto do adversário.
import { jogo } from './estado.js';
import { styleRankAvatar } from './ranking.js';
export const BOT_LEVELS=Object.freeze([
  {id:'muito-facil',nome:'Muito fácil',entrada:10,descricao:'Bolas na boca e perto da caçapa',near:125,straight:1.01,rails:0,spin:false,defense:false,curve:false,error:.075,forceError:.10,budget:0},
  {id:'facil',nome:'Fácil',entrada:20,descricao:'Bolas fáceis e tacadas retas',near:140,straight:.83,rails:0,spin:false,defense:false,curve:false,error:.035,forceError:.065,budget:0},
  {id:'normal',nome:'Normal',entrada:40,descricao:'Cortes, efeitos e tabelas para sair de sinuca',near:Infinity,straight:0,rails:2,spin:true,defense:false,curve:false,error:.012,forceError:.035,budget:180},
  {id:'dificil',nome:'Difícil',entrada:60,descricao:'Defesa, curvas e preparação da próxima bola',near:Infinity,straight:0,rails:2,spin:true,defense:true,curve:true,error:.004,forceError:.015,budget:400},
  {id:'muito-dificil',nome:'Muito difícil',entrada:80,descricao:'Defesas estratégicas, faltas táticas e desarme',near:Infinity,straight:0,rails:3,spin:true,defense:true,curve:true,tacticalFoul:true,error:.001,forceError:.005,budget:620},
  {id:'lendario',nome:'Lendário',entrada:100,descricao:'Precisão máxima e planejamento completo',near:Infinity,straight:0,rails:3,spin:true,defense:true,curve:true,tacticalFoul:true,error:0,forceError:0,budget:850}
]);
export function botProfile(level=jogo.botLevel){return BOT_LEVELS[level-1]||BOT_LEVELS[0];}
// Fallback também permite o jogo se o JSON não estiver disponível.
const defaults=[['Katrina','Jogador de Bar'],['Lobisomem','Nego Wallyson'],['Pernambuquinho','Brinquinho'],['Moranguinho','Noel'],['Maycon','Felipinho'],['Baianinho de Mauá','Mestre da Mesa']];
export function iniciarCatalogoBots(){
  jogo.botRoster=Object.fromEntries(BOT_LEVELS.map((p,i)=>[p.id,defaults[i].map(nome=>({nome,foto:'',level:i+1}))]));
  jogo.botLevel=1;jogo.botPlayer=jogo.botRoster[BOT_LEVELS[0].id][0];
  if(typeof fetch!=='function')return;
  jogo.competitionCatalog=[];
  jogo.botCatalogPending=fetch(new URL('../dados/jogadores.json',import.meta.url),{cache:'no-cache'})
    .then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json();})
    .then(data=>{
      jogo.competitionCatalog=[];
      for(const p of BOT_LEVELS){
        if(!Array.isArray(data[p.id]))continue;
        const players=data[p.id].filter(x=>x&&typeof x.nome==='string'&&x.nome.trim()).map(x=>({nome:x.nome.trim().slice(0,40),foto:typeof x.foto==='string'?x.foto.trim():'',level:BOT_LEVELS.indexOf(p)+1}));
        if(players.length)jogo.botRoster[p.id]=players;
        players.forEach((person,j)=>jogo.competitionCatalog.push({...person,id:"bot-"+p.id+"-"+j,level:BOT_LEVELS.indexOf(p)+1,human:false}));
      }
      jogo.renderBotSelection?.();
      warmBotAvatars();
    }).catch(e=>console.warn('Catálogo local indisponível; usando jogadores padrão.',e)).finally(()=>{jogo.botCatalogPending=null;});
}
export function botPlayers(level=jogo.botLevel){return jogo.botRoster?.[botProfile(level).id]||[{nome:'Adversário',foto:'',level}];}
export function chooseBotPlayer(level){const group=botPlayers(level);jogo.botLevel=level;jogo.botPlayer=group[Math.floor(Math.random()*group.length)];return jogo.botPlayer;}
// Cache compartilhado entre carretel, confirmação e placar. A foto só
// fica pronta depois do load/decode; não recriamos pedidos a cada giro.
const avatarTokens=new WeakMap(), photoCache=new Map();
const initialLabel=p=>p?.nome?.split(/\s+/).slice(0,2).map(n=>n[0]).join('').toUpperCase()||'🤖';
export function avatarStatus(player){
  if(!player?.foto)return 'missing';
  return photoCache.get(player.foto)?.status||'pending';
}
export function preloadAvatar(player){
  const src=player?.foto;if(!src)return Promise.resolve('missing');
  if(photoCache.has(src))return photoCache.get(src).promise;
  const img=document.createElement('img');img.alt='';img.decoding='async';
  const entry={status:'pending',img,promise:null};
  photoCache.set(src,entry);
  entry.promise=new Promise(resolve=>{
    let completed=false;
    const finish=status=>{
      if(completed)return;completed=true;clearTimeout(timeout);
      entry.status=status;resolve(status);
    };
    const timeout=setTimeout(()=>finish('error'),12000);
    const loaded=()=>{
      if(typeof img.decode==='function'){
        // Safari pode rejeitar decode mesmo com load válido.
        img.decode().catch(()=>{}).then(()=>finish('ready'));
      }else finish('ready');
    };
    img.addEventListener('load',loaded,{once:true});
    img.addEventListener('error',()=>finish('error'),{once:true});
    img.src=src;
    if(img.complete&&img.naturalWidth>0)loaded();
  });
  return entry.promise;
}
// Três downloads de fundo por vez, sem travar os menus. O nível escolhido
// tem prioridade imediata pelo showConfronto.
function warmBotAvatars(){
  const queue=Object.values(jogo.botRoster||{}).flat().filter(p=>p.foto);
  async function worker(){while(queue.length)await preloadAvatar(queue.shift());}
  const workers=Math.min(3,queue.length);
  for(let i=0;i<workers;i++)worker();
}
export function setBotAvatar(el,player){
  if(!el)return;
  styleRankAvatar(el,player);
  const token={};avatarTokens.set(el,token);
  const paint=()=>{
    if(avatarTokens.get(el)!==token)return;
    const entry=photoCache.get(player?.foto);
    if(entry?.status==='ready'){
      // Uma cópia do recurso já carregado/decodificado, sem piscar iniciais.
      const img=entry.img.cloneNode?.(false)||document.createElement('img');
      img.alt='';img.src=player.foto;
      if(el.classList.contains('competition-next-avatar')){img.style.width='100%';img.style.height='100%';img.style.objectFit='cover';}
      el.textContent='';el.appendChild(img);
    }else el.textContent=entry?.status==='pending'?'…':initialLabel(player);
  };
  if(!player?.foto){paint();return;}
  const pending=preloadAvatar(player);
  paint();
  if(avatarStatus(player)==='pending')pending.then(paint);
}

// No carretel, desenha os pixels já decodificados. Isso evita que
// a criação de dois novos elementos a cada passo dispare novos loads.
export function paintReelAvatar(el,player){
  const entry=photoCache.get(player?.foto);
  if(entry?.status!=='ready'){setBotAvatar(el,player);return;}
  try{
    const img=entry.img,canvas=document.createElement('canvas');
    canvas.width=canvas.height=480;
    const size=Math.min(img.naturalWidth,img.naturalHeight);
    if(!size)throw Error('Sem dimensões');
    const ctx=canvas.getContext('2d');
    ctx.drawImage(img,(img.naturalWidth-size)/2,(img.naturalHeight-size)/2,size,size,0,0,480,480);
    el.appendChild(canvas);
  }catch(_){setBotAvatar(el,player);}
}
