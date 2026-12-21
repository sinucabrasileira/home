// Perfis dos tacos. Força interna normalizada (0–1); a escala do painel
// depende do modelo. Cada jogador tem a sua própria seleção.
import { jogo as $jogo } from './estado.js';

export const TACOS = Object.freeze([
  Object.freeze({id:'amateur', name:'Amateur', powerMax:100, spinLimit:.78, spinGain:1, railGrip:1, guideLength:45, bankGuide:false, details:'Força 100 · efeito padrão · mira curta'}),
  Object.freeze({id:'burst', name:'Burst', powerMax:200, spinLimit:.78, spinGain:1, railGrip:1, guideLength:45, bankGuide:false, details:'Força 200 · efeito padrão · mira curta'}),
  Object.freeze({id:'red-efect', name:'Red Efect', powerMax:200, spinLimit:.94, spinGain:1.24, railGrip:1.25, guideLength:45, bankGuide:false, details:'Força 200 · efeito avançado · mira curta'}),
  Object.freeze({id:'balabushka', name:'Balabushka', powerMax:200, spinLimit:.94, spinGain:1.24, railGrip:1.25, guideLength:90, bankGuide:false, details:'Força 200 · efeito avançado · mira longa'})
]);

const choices = {1:'amateur',2:'amateur'};
export function cueById(id) { return TACOS.find(c=>c.id===id); }
export function cueProfile(player=$jogo.currentPlayer) {
  if(($jogo.competitionMatch?.spectator&&!$jogo.competitionMatch?.remote) || $jogo.matchType==='bot' && player===2) return TACOS[0];
  return cueById(choices[player]) || TACOS[0];
}
export function setCueForPlayer(player,id) {
  if(![1,2].includes(player) || !cueById(id)) return false;
  if($jogo.matchType==='bot' && player===2 && id!=='amateur') return false;
  choices[player]=id;
  $jogo.guideKey=''; $jogo.guideMemo=null;
  return true;
}
export function cycleCue(step) {
  if(!$jogo.canPrepareShot() || $jogo.stickDrag) return false;
  const index=TACOS.findIndex(c=>c.id===cueProfile().id);
  const selected=TACOS[(index+step+TACOS.length)%TACOS.length];
  setCueForPlayer($jogo.currentPlayer,selected.id);
  $jogo.shotPower=0;
  // Mantém o ponto de efeito dentro da área segura do taco escolhido.
  $jogo.applySpinPosition($jogo.spinX,$jogo.spinY);
  $jogo.syncPowerUI();
  $jogo.syncCueSelector();
  return true;
}
