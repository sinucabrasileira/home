import { jogo } from './estado.js';
export const TARGETS=[1,3,5,7,15];
export function target(value){return TARGETS.includes(Number(value))?Number(value):1;}
export function resetSeries(value=jogo.seriesTarget){jogo.seriesTarget=target(value);jogo.seriesWins={1:0,2:0};jogo.seriesFinished=false;}
export function pendingSeries(){return !!jogo.gameOver&&!jogo.seriesFinished&&jogo.seriesTarget>1;}
export function tally(winner,forfeit=false){
  if(!jogo.seriesWins)resetSeries();
  if(jogo.seriesFinished)return true;
  jogo.seriesWins[winner]=forfeit?jogo.seriesTarget:Math.min(jogo.seriesTarget,jogo.seriesWins[winner]+1);
  jogo.seriesFinished=jogo.seriesWins[winner]>=jogo.seriesTarget;
  return jogo.seriesFinished;
}
export function seriesLabel(){return 'Quem bate '+target(jogo.seriesTarget);}
export function scoreLabel(){return (jogo.seriesWins?.[1]||0)+' × '+(jogo.seriesWins?.[2]||0)+' · '+seriesLabel();}
resetSeries(1);
