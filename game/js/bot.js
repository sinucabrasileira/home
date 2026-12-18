// Nomes, níveis e decisões dos adversários automáticos.
// $jogo é o contexto compartilhado (não é uma variável global do navegador).
import { jogo as $jogo } from './estado.js';

export function scheduleBotMoveIfNeeded() {
        clearTimeout($jogo.botThinkTimer);
        if ($jogo.matchType !== 'bot' || $jogo.currentPlayer !== 2 || $jogo.gameOver || $jogo.isMoving || !$jogo.startScreen.classList.contains('hidden')) return;
        $jogo.botThinkTimer = setTimeout(() => {
          if ($jogo.matchType !== 'bot' || $jogo.currentPlayer !== 2 || $jogo.gameOver || $jogo.isMoving || $jogo.cueBall.pocketed) return;
          const targets = $jogo.balls.filter(b => !b.isCue && !b.pocketed && !b.isPenalty);
          const parity = $jogo.playerParity[2];
          let candidates = parity && $jogo.gameMode === 'par_impar' ? targets.filter(b=>$jogo.matchesParity(b,parity)) : targets;
          if (parity && !candidates.length) candidates=$jogo.balls.filter(b=>b.isPenalty&&!b.pocketed);
          const skill=($jogo.botLevel-1)/9;
          const obstacles=$jogo.balls.filter(b=>!b.pocketed);
          function clearPath(x,y,tx,ty,ignoreA,ignoreB) {
            const dx=tx-x,dy=ty-y,len=Math.hypot(dx,dy); if(len<0.01)return true;
            return !obstacles.some(b=>{if(b===ignoreA||b===ignoreB)return false;const t=((b.x-x)*dx+(b.y-y)*dy)/(len*len);return t>0&&t<1&&Math.hypot(b.x-x-t*dx,b.y-y-t*dy)<$jogo.BALL_R+b.r+0.5;});
          }
          const plans=[];
          for(const b of candidates) for(const p of $jogo.POCKETS){
            const dx=p.centerX-b.x,dy=p.centerY-b.y,d=Math.hypot(dx,dy); if(d<1)continue;
            const ux=dx/d,uy=dy/d,gx=b.x-ux*(b.r+$jogo.cueBall.r),gy=b.y-uy*(b.r+$jogo.cueBall.r);
            const ax=gx-$jogo.cueBall.x,ay=gy-$jogo.cueBall.y,l=Math.hypot(ax,ay); if(l<1)continue;
            const cut=(ax*ux+ay*uy)/l; if(cut<0.25)continue;
            if(gx<$jogo.PLAY_X+$jogo.BALL_R||gx>$jogo.PLAY_X+$jogo.PLAY_W-$jogo.BALL_R||gy<$jogo.PLAY_Y+$jogo.BALL_R||gy>$jogo.PLAY_Y+$jogo.PLAY_H-$jogo.BALL_R)continue;
            if(!clearPath($jogo.cueBall.x,$jogo.cueBall.y,gx,gy,$jogo.cueBall,b)||!clearPath(b.x,b.y,p.centerX,p.centerY,b,$jogo.cueBall))continue;
            const hit=$jogo.traceTable($jogo.cueBall.x,$jogo.cueBall.y,ax/l,ay/l); if(hit.t<l-1)continue;
            plans.push({angle:Math.atan2(ay,ax),score:l+d+(1-cut)*500,power:$jogo.clamp(0.32+(l+d/cut)/$jogo.PLAY_W*0.52,0.22,0.95)});
          }
          plans.sort((a,b)=>a.score-b.score);
          $jogo.resetShotModifiersAfterShot();
          if(plans.length && Math.random()<0.35+0.65*skill){
            const plan=plans[Math.floor(Math.random()*Math.min(plans.length,1+Math.floor((1-skill)*4)))];
            $jogo.aimAngle=plan.angle;$jogo.shotPower=plan.power;
          } else {
            const ordered=candidates.slice().sort((a,b)=>Math.hypot(a.x-$jogo.cueBall.x,a.y-$jogo.cueBall.y)-Math.hypot(b.x-$jogo.cueBall.x,b.y-$jogo.cueBall.y));
            const visible=ordered.filter(b=>clearPath($jogo.cueBall.x,$jogo.cueBall.y,b.x,b.y,$jogo.cueBall,b));
            const pool=visible.length?visible:ordered;
            const b=pool[Math.floor(Math.random()*Math.min(pool.length,1+Math.floor((1-skill)*4)))];
            $jogo.aimAngle=b?Math.atan2(b.y-$jogo.cueBall.y,b.x-$jogo.cueBall.x):0;$jogo.shotPower=b?$jogo.clamp(0.38+Math.hypot(b.x-$jogo.cueBall.x,b.y-$jogo.cueBall.y)/$jogo.PLAY_W*0.55,0.25,0.95):0.55;
          }
          $jogo.aimAngle+=(Math.random()-0.5)*(0.16*(1-skill)+0.004);
          $jogo.shotPower=$jogo.clamp($jogo.shotPower+(Math.random()-0.5)*0.25*(1-skill),0.12,1);
          $jogo.syncPowerUI();
          $jogo.shoot(true);
        }, 700);
      }

Object.assign($jogo, { scheduleBotMoveIfNeeded });

export function iniciarNiveisBot() {
      $jogo.botNames = ['Katrina','Lobisomem','Nego Wallyson','Pernambuquinho','Brinquinho','Moranguinho','Noel','Maycon','Felipinho','Baianinho de Mauá'];
      $jogo.botLevel = 1;
}

export function iniciarTemporizadorBot() {
      $jogo.botThinkTimer = null;
}
