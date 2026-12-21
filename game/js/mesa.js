// Geometria das tabelas, bicos, caçapas e escolha de dificuldade.
// $jogo é o contexto compartilhado (não é uma variável global do navegador).
import { jogo as $jogo } from './estado.js';

export function makeSegment(a, b) {
        const dx = b.x - a.x, dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        const tx = dx / len, ty = dy / len;
        return { ax:a.x, ay:a.y, bx:b.x, by:b.y, len, tx, ty, nx:-ty, ny:tx,
          minX:Math.min(a.x,b.x),maxX:Math.max(a.x,b.x),minY:Math.min(a.y,b.y),maxY:Math.max(a.y,b.y) };
      }

export function makeCushionSegments(CUSHIONS) { return CUSHIONS.flatMap(points =>
        points.slice(1).map((b,i) => {
          const seg = $jogo.makeSegment(points[i],b);
          return {...seg, jaw:seg.len<95};
        })
      );

      }

export function setTableDifficulty(level) {
        $jogo.tableDifficulty = level;
        const target = level === 'dura' ? 30 : level === 'media' ? 35 : null;
        const shifts = $jogo.BASE_POCKETS.map(p => ({p, amount:target===null?0:Math.max(0,(p.len-target)/2)}));
        $jogo.CUSHIONS = $jogo.BASE_CUSHIONS.map(points => points.map(v => {
          let x=v.x,y=v.y;
          for(const {p,amount} of shifts){
            const dx=v.x-p.centerX,dy=v.y-p.centerY;
            const distance=Math.hypot(dx,dy);
            if(distance>=78) continue;
            const side=dx*p.tx+dy*p.ty;
            const weight=Math.max(0,Math.min(1,(78-distance)/48));
            x-=Math.sign(side)*p.tx*amount*weight;
            y-=Math.sign(side)*p.ty*amount*weight;
          }
          return {x,y};
        }));
        $jogo.CUSHION_SEGMENTS=$jogo.makeCushionSegments($jogo.CUSHIONS);
        $jogo.POCKETS=shifts.map(({p,amount})=>({...p,...$jogo.makeSegment({x:p.ax+p.tx*amount,y:p.ay+p.ty*amount},{x:p.bx-p.tx*amount,y:p.by-p.ty*amount})}));
        $jogo.tableLayer=null;
      }

Object.assign($jogo, { makeSegment, makeCushionSegments, setTableDifficulty });

export function iniciarGeometriaMesa() {
      $jogo.BASE_CUSHIONS = [
        [[51,37],[56,42],[61,47],[66,50],[73,51.5],[278,51.5],[284,50],[288.5,46],[291.5,39],[292,34.5]],
        [[312,34.5],[313,39],[316,46],[320,50],[326,51.5],[526,51.5],[535,50],[540,47],[546,42],[550,37]],
        [[563,51],[558,56],[552.5,63],[549.5,71],[549.5,284],[552,291],[557,298],[563,305]],
        [[550,322],[545,316],[539,311],[533,307.5],[527,306.5],[326,306.5],[319,308],[315,312],[312,319],[311.5,324]],
        [[292,324],[291,319],[289,312],[284,308],[278,306.5],[73,306.5],[66,308],[60,312],[54,317],[51,322]],
        [[38,305],[43,300],[49,292],[52.5,284],[52.5,73],[50,65],[45,58],[38,52]],
      ].map(points => points.map(([x,y]) => $jogo.pt(x,y)));
      $jogo.BASE_POCKETS = [
        { name:'superior esquerda', a:[45,58], b:[56,42] },
        { name:'superior central', a:[291.5,39], b:[313,39] },
        { name:'superior direita', a:[546,42], b:[558,56] },
        { name:'inferior direita', a:[557,298], b:[545,316] },
        { name:'inferior central', a:[312,319], b:[291,319] },
        { name:'inferior esquerda', a:[54,317], b:[43,300] },
      ].map(p => {
        const gate=$jogo.makeSegment($jogo.pt(...p.a),$jogo.pt(...p.b));
        const central=p.name.includes('central');
        return {name:p.name,...gate,central,
          lip:central?18:12,
          centerX:(gate.ax+gate.bx)/2,centerY:(gate.ay+gate.by)/2};
      });
      $jogo.tableDifficulty = 'mole';
      $jogo.tableNames = {mole:'Mesa Mole',media:'Mesa Média',dura:'Mesa Dura'};
      $jogo.CUSHIONS = $jogo.BASE_CUSHIONS;
      $jogo.CUSHION_SEGMENTS = $jogo.makeCushionSegments($jogo.CUSHIONS);
      $jogo.POCKETS = $jogo.BASE_POCKETS;
}
