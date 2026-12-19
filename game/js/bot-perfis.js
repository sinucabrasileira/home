// A habilidade depende do nível, não do nome ou da foto do adversário.
import { jogo } from './estado.js';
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
  jogo.botRoster=Object.fromEntries(BOT_LEVELS.map((p,i)=>[p.id,defaults[i].map(nome=>({nome,foto:''}))]));
  jogo.botLevel=1;jogo.botPlayer=jogo.botRoster[BOT_LEVELS[0].id][0];
  if(typeof fetch!=='function')return;
  jogo.botCatalogPending=fetch(new URL('../dados/jogadores.json',import.meta.url),{cache:'no-cache'})
    .then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json();})
    .then(data=>{
      for(const p of BOT_LEVELS){
        if(!Array.isArray(data[p.id]))continue;
        const players=data[p.id].filter(x=>x&&typeof x.nome==='string'&&x.nome.trim()).map(x=>({nome:x.nome.trim().slice(0,40),foto:typeof x.foto==='string'?x.foto.trim():''}));
        if(players.length)jogo.botRoster[p.id]=players;
      }
      jogo.renderBotSelection?.();
    }).catch(e=>console.warn('Catálogo local indisponível; usando jogadores padrão.',e)).finally(()=>{jogo.botCatalogPending=null;});
}
export function botPlayers(level=jogo.botLevel){return jogo.botRoster?.[botProfile(level).id]||[{nome:'Adversário',foto:''}];}
export function chooseBotPlayer(level){const group=botPlayers(level);jogo.botLevel=level;jogo.botPlayer=group[Math.floor(Math.random()*group.length)];return jogo.botPlayer;}
const avatarTokens=new WeakMap();
export function setBotAvatar(el,player){
  if(!el)return;
  const token={};avatarTokens.set(el,token);
  el.textContent=player?.nome?.split(/\s+/).slice(0,2).map(n=>n[0]).join('').toUpperCase()||'🤖';
  if(!player?.foto)return;
  const img=document.createElement('img');img.alt='';
  img.addEventListener('load',()=>{if(avatarTokens.get(el)!==token)return;el.textContent='';el.appendChild(img);});
  img.addEventListener('error',()=>{});img.src=player.foto; // conserva iniciais se a foto não existir
}
