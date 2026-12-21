// Canvas, imagem da mesa, acabamento, bolas, taco e desenho da mira.
// $jogo é o contexto compartilhado (não é uma variável global do navegador).
import { jogo as $jogo } from './estado.js';
import { cueProfile } from './tacos.js';
import { watchingOpponent } from './adversario.js';

export function cueRadiusAt(distance) {
        const t = $jogo.clamp(distance / $jogo.CUE_LENGTH, 0, 1);
        return 2.35 + 4.05 * Math.pow(t, .92);
      }

export function cueSlice(c, start, end, color) {
        c.fillStyle = color;
        c.beginPath();
        c.moveTo(start, -$jogo.cueRadiusAt(start));
        c.lineTo(end, -$jogo.cueRadiusAt(end));
        c.lineTo(end, $jogo.cueRadiusAt(end));
        c.lineTo(start, $jogo.cueRadiusAt(start));
        c.closePath(); c.fill();
      }

// Acabamentos originais inspirados nas referências; a mesma arte é
// desenhada na mesa e no medidor, com a geometria original do taco.
function paintPremiumCue(c, length, thickness, shadow, id) {
        c.save();
        c.scale(length/$jogo.CUE_LENGTH,thickness);
        const L=$jogo.CUE_LENGTH, tip=$jogo.CUE_TIP_LENGTH, ferrule=tip+12;
        const joint=L*.57, grip=L*.71, collar=L*.91, bumper=L-7;
        const radius=$jogo.cueRadiusAt;
        const gloss=colors=>{
          const g=c.createLinearGradient(0,-7,0,7);
          const stops=[0,.24,.43,.65,1];
          colors.forEach((v,i)=>g.addColorStop(stops[i],v));
          return g;
        };
        const fill=(a,b,colors)=>$jogo.cueSlice(c,a,b,Array.isArray(colors)?gloss(colors):colors);
        const dark=['#090a0c','#222628','#51565a','#171a1d','#030405'];
        const chrome=['#33383b','#c2c5c4','#ffffff','#969b9d','#323538'];
        const gold=['#5f3a14','#c79a41','#fff1b1','#9f6c28','#42230e'];
        const maple=['#a57d48','#ebcca0','#fff2d4','#d1ac7b','#9c7649'];
        const red=['#43080b','#a80e19','#f64a43','#9d0c16','#260508'];
        const ivory=['#a5a49e','#e6e1d5','#fffdf2','#c8c2b4','#7e7b74'];
        const blue=['#0b1118','#192a45','#41618a','#14253e','#050b11'];
        if(shadow){
          c.fillStyle='rgba(0,0,0,.34)';c.beginPath();
          c.moveTo(0,2);c.lineTo(L,2);c.lineTo(L,radius(L)+3.8);
          c.lineTo(0,radius(0)+2.6);c.closePath();c.fill();
        }
        fill(0,tip,id==='red-efect'?dark:['#124460','#379aca','#92def0','#186b93','#072d48']);
        fill(tip,ferrule,id==='red-efect'?chrome:ivory);
        fill(ferrule,joint,maple);
        // Veios delicados no eixo de madeira.
        c.strokeStyle='rgba(118,80,40,.28)';c.lineWidth=.35;
        for(const f of [-.55,-.17,.44]){
          c.beginPath();c.moveTo(ferrule+3,radius(ferrule+3)*f);
          c.lineTo(joint-4,radius(joint-4)*f);c.stroke();
        }
        if(id==='burst'){
          fill(joint-2,bumper,blue);
          fill(grip,collar,dark);
          for(let x=grip+1;x<collar;x+=4){
            c.strokeStyle='rgba(180,190,205,.23)';c.lineWidth=.5;
            c.beginPath();c.moveTo(x,-radius(x)*.75);c.lineTo(x+1,radius(x)*.75);c.stroke();
          }
          for(const x of [joint-1,joint+5,grip-4,collar,bumper-6]) fill(x,x+2.4,gold);
          c.fillStyle='#d5ac61';
          for(const x of [joint+32,collar+22]){
            c.beginPath();c.moveTo(x-11,0);c.lineTo(x,-radius(x)*.58);c.lineTo(x+11,0);c.lineTo(x,radius(x)*.58);c.closePath();c.fill();
          }
        } else if(id==='red-efect'){
          fill(joint-2,bumper,red);
          fill(grip-4,collar-5,dark);
          fill(joint-3,joint+4,chrome);fill(joint+4,joint+7,'#18191b');
          fill(collar-6,collar-4,chrome);fill(bumper-5,bumper,chrome);
          // Arabescos pretos originais sobre o vermelho laqueado.
          c.strokeStyle='#16080a';c.lineWidth=1.1;
          for(const [a,b] of [[joint+10,grip-9],[collar+1,bumper-8]]){
            for(let x=a+5;x<b-5;x+=14){
              c.beginPath();c.moveTo(x-5,0);c.bezierCurveTo(x-3,-4,x+7,-4,x+4,0);
              c.bezierCurveTo(x+1,3.6,x-5,3.2,x-2,0);c.bezierCurveTo(x,1.9,x+2,-.8,x+1,-1.4);c.stroke();
              c.beginPath();c.moveTo(x+3,2);c.lineTo(x+8,-2.7);c.stroke();
            }
          }
        } else {
          // Maple, emendas escuras, filetes e empunhadura tipo linho branco.
          fill(joint-1,grip,maple);
          fill(grip,collar,ivory);
          fill(collar,bumper-12,dark);fill(bumper-12,bumper,ivory);
          fill(joint-5,joint+8,dark);fill(joint-3,joint+5,chrome);
          fill(joint-5,joint-3,gold);fill(joint+5,joint+7,gold);
          c.fillStyle='#201511';
          for(const sign of [-1,1]){
            c.beginPath();c.moveTo(joint+10,sign*radius(joint+10)*.19);
            c.lineTo(grip,sign*radius(grip));c.lineTo(grip,0);c.closePath();c.fill();
            c.strokeStyle='#d6b777';c.lineWidth=.75;
            c.beginPath();c.moveTo(joint+12,sign*radius(joint+12)*.2);
            c.lineTo(grip-1,sign*radius(grip-1)*.87);c.stroke();
          }
          for(let x=grip+1;x<collar;x+=2.8){
            c.strokeStyle='rgba(90,75,51,.24)';c.lineWidth=.35;
            c.beginPath();c.moveTo(x,-radius(x)*.88);c.lineTo(x+1.4,radius(x)*.88);c.stroke();
          }
          for(const x of [grip,collar,collar+4,bumper-14,bumper-12]) fill(x,x+1.4,gold);
          c.fillStyle='#f1deb0';
          for(const x of [collar+10,collar+21]){
            if(x>bumper-15)continue;
            c.beginPath();c.moveTo(x-4,0);c.lineTo(x,-radius(x)*.68);c.lineTo(x+4,0);c.lineTo(x,radius(x)*.68);c.closePath();c.fill();
          }
        }
        fill(bumper-1,L-1,dark);
        c.fillStyle='#151513';c.beginPath();c.roundRect(L-4,-radius(L),4,2*radius(L),2);c.fill();
        c.restore();
      }

export function paintCue(c, length, thickness = 1, shadow = true) {
        const id=cueProfile().id;
        if(id!=='amateur') { paintPremiumCue(c,length,thickness,shadow,id); return; }
        c.save();
        c.scale(length / $jogo.CUE_LENGTH, thickness);
        const L = $jogo.CUE_LENGTH, tip = $jogo.CUE_TIP_LENGTH, ferrule = tip + 12, joint = L * .55, bumper = L - 7;
        if (shadow) {
          c.fillStyle = 'rgba(0,0,0,.34)';
          c.beginPath(); c.moveTo(1, 2); c.lineTo(L, 2);
          c.lineTo(L, $jogo.cueRadiusAt(L) + 3.8); c.lineTo(1, $jogo.cueRadiusAt(1) + 2.6);
          c.closePath(); c.fill();
        }
        const tipGrad = c.createLinearGradient(0, -3, 0, 3);
        tipGrad.addColorStop(0, '#80e5ff'); tipGrad.addColorStop(.32, '#39c6ed'); tipGrad.addColorStop(.85, '#0579a9'); tipGrad.addColorStop(1, '#03486b');
        $jogo.cueSlice(c, 0, tip, tipGrad);
        const ferruleGrad = c.createLinearGradient(0, -3.3, 0, 3.3);
        ferruleGrad.addColorStop(0, '#fdf9ee'); ferruleGrad.addColorStop(.45, '#fff'); ferruleGrad.addColorStop(1, '#a9b5b8');
        $jogo.cueSlice(c, tip, ferrule, ferruleGrad);
        const ash = c.createLinearGradient(0, -6.5, 0, 6.5);
        ash.addColorStop(0, '#8f6338'); ash.addColorStop(.25, '#e8bc7c'); ash.addColorStop(.44, '#ffe1ae'); ash.addColorStop(.64, '#d5a46a'); ash.addColorStop(1, '#84542f');
        $jogo.cueSlice(c, ferrule, joint + 1, ash);
        c.strokeStyle = 'rgba(107,64,25,.24)'; c.lineWidth = .42;
        for (const f of [-.46, .48]) {
          c.beginPath(); c.moveTo(ferrule + 4, $jogo.cueRadiusAt(ferrule + 4) * f);
          c.lineTo(joint - 4, $jogo.cueRadiusAt(joint - 4) * f); c.stroke();
        }
        const ebony = c.createLinearGradient(0, -8, 0, 8);
        ebony.addColorStop(0, '#1b100b'); ebony.addColorStop(.25, '#5c2a19');
        ebony.addColorStop(.43, '#75412a'); ebony.addColorStop(.68, '#34170e'); ebony.addColorStop(1, '#100705');
        $jogo.cueSlice(c, joint, bumper, ebony);
        c.fillStyle = '#432116'; c.beginPath(); c.moveTo(joint - 45, 0);
        c.lineTo(joint, -$jogo.cueRadiusAt(joint)); c.lineTo(joint, $jogo.cueRadiusAt(joint)); c.closePath(); c.fill();
        $jogo.cueSlice(c, joint, joint + 3, '#1b0e09');
        $jogo.cueSlice(c, joint + 3, joint + 4.3, '#d4b98e');
        $jogo.cueSlice(c, joint + 4.3, joint + 7, '#2b170f');
        c.fillStyle = 'rgba(244,209,153,.30)'; c.beginPath(); c.moveTo(joint + 26, 0);
        c.lineTo(joint + 64, -$jogo.cueRadiusAt(joint + 64) * .45); c.lineTo(joint + 64, $jogo.cueRadiusAt(joint + 64) * .45); c.closePath(); c.fill();
        c.fillStyle = '#100e0d'; c.beginPath();
        c.roundRect(bumper - 1, -$jogo.cueRadiusAt(bumper), L - bumper + 1, 2 * $jogo.cueRadiusAt(L), 2); c.fill();
        c.restore();
      }

export function applyModernTableFinish(c) {
        const image = c.getImageData(0, 0, $jogo.LOGICAL_W, $jogo.LOGICAL_H);
        const pixels = image.data;
        let seed = 1337;
        const rand = () => {
          seed = (seed * 16807) % 2147483647;
          return (seed - 1) / 2147483646;
        };
        const smooth = (a, b, v) => {
          const t = $jogo.clamp((v-a)/(b-a),0,1);
          return t*t*(3-2*t);
        };
        const band = (v, center, width) => Math.exp(-Math.pow((v-center)/width,2));

        for (let py = 0; py < $jogo.LOGICAL_H; py++) {
          for (let px = 0; px < $jogo.LOGICAL_W; px++) {
            const i = (py * $jogo.LOGICAL_W + px) * 4;
            if (!pixels[i+3]) continue;
            const x = $jogo.IMAGE_X + px / $jogo.IMAGE_SCALE;
            const y = $jogo.IMAGE_Y + py / $jogo.IMAGE_SCALE;
            const r = pixels[i], g = pixels[i+1], b = pixels[i+2];
            const noise = rand() - .5;
            const dominance = g - Math.max(r,b);
            const clothMask = smooth(5,28,dominance);
            if (clothMask > 0) {
              // Feltro de lã penteada, sem manchas fotográficas. Microfibras finas e luz difusa.
              const u = (x - 301) / 250;
              const v = (y - 179) / 130;
              const light = 7.5 - 5.5*u*u - 4.8*v*v - 2.8*v;
              const weave = .72*Math.sin(px*2.16 + py*.28)
                          + .56*Math.cos(py*2.56 - px*.22)
                          + .48*Math.sin((px+py)*1.7) + noise*4.7;
              const edgeDist = Math.min(x-52.5,549.5-x,y-51.5,306.5-y);
              // A borracha continua com o relevo e as sombras da foto, sem mudar o bico.
              const cushion = 1-smooth(-1.4,5,edgeDist);
              const originalLight = $jogo.clamp((g-155)*.40,-32,28);
              const cushionLight = cushion * (originalLight-8);
              const shade = light + weave + cushionLight;

              const nr = 74 + shade*.86;
              const ng = 105 + shade;
              const nb = 44 + shade*.62;
              pixels[i] = r+(nr-r)*clothMask;
              pixels[i+1] = g+(ng-g)*clothMask;
              pixels[i+2] = b+(nb-b)*clothMask;
              continue;
            }

            // Verniz sobre madeira: reflexo transversal, friso de luz e veio longitudinal.
            // Trabalha somente nas seis tábuas; o metal, as redes e as caçapas ficam intactos.
            const horizontal = (x>=51 && x<=550 && (x<=290.5 || x>=313.5)) &&
              ((y>=20.5 && y<=41) || (y>=316 && y<=337));
            const vertical = y>=52 && y<=306 &&
              ((x>=20.5 && x<=41) || (x>=560 && x<=580));
            if (!horizontal && !vertical) continue;
            const along = horizontal ? x : y;
            // 0 = borda exterior; 1 = borda próxima do pano.
            const cross = $jogo.clamp(horizontal
              ? (y<179 ? (y-21)/19.5 : (337-y)/19.5)
              : (x<300 ? (x-21)/19.5 : (580-x)/19.5), 0, 1);
            // Preenche também os antigos nós escuros, mas mantém a borda da foto.
            const alongEdge = horizontal
              ? (x<301 ? Math.min(x-51,290.5-x) : Math.min(x-313.5,550-x))
              : Math.min(y-52,306-y);
            const surface = smooth(-.2,1.4,Math.min(alongEdge,19.5*Math.min(cross,1-cross)));
            const woodMask = Math.max(surface, smooth(3,15,r-g)) * (1-smooth(120,180,g));
            if (woodMask <= 0) continue;
            const longLight = .80 + .20*Math.cos((along-170)*.010);
            const bevel = 13*band(cross,.10,.09) - 20*band(cross,.012,.043)
                        - 15*band(cross,.96,.065);
            const grain = 2.5*Math.sin(cross*71 + 1.6*Math.sin(along*.047))
                        + 1.55*Math.sin(cross*119 + .85*Math.cos(along*.067))
                        + noise*2.1;
            // Reflexo alongado e suave da camada de verniz, sem aspecto metálico.
            const reflection = longLight * (43*band(cross,.27,.17) + 44*band(cross,.16,.026));
            const base = 4*Math.sin(along*.012)+grain+bevel;
            const nr = 96 + base + reflection;
            const ng = 50 + base*.68 + reflection*.85;
            const nb = 28 + base*.46 + reflection*.71;
            pixels[i] = r+(nr-r)*woodMask;
            pixels[i+1] = g+(ng-g)*woodMask;
            pixels[i+2] = b+(nb-b)*woodMask;
          }
        }
        c.putImageData(image, 0, 0);

        // Reconstitui as marcações discretas do pano sem carregar o desgaste da foto.
        c.save();
        c.scale($jogo.IMAGE_SCALE, $jogo.IMAGE_SCALE);
        c.translate(-$jogo.IMAGE_X, -$jogo.IMAGE_Y);
        c.strokeStyle = 'rgba(194,216,153,.20)';
        c.lineWidth = .52;
        c.beginPath();
        c.moveTo(157.8,51.7); c.lineTo(157.8,306.2);
        c.moveTo(157.8,130.3);
        c.ellipse(157.8,179.8,44.7,49.5,0,-Math.PI/2,Math.PI/2,true);
        c.stroke();
        c.fillStyle = 'rgba(194,216,153,.34)';
        for (const x of [157.8,300,427,507]) {
          c.beginPath(); c.arc(x,180,.65,0,Math.PI*2); c.fill();
        }
        c.restore();
      }

export function drawFinishedPockets(c) {
        const image=c.getImageData(0,0,$jogo.LOGICAL_W,$jogo.LOGICAL_H);
        const data=image.data, original=new Uint8ClampedArray(data);
        const smooth=(a,b,v)=>{const t=$jogo.clamp((v-a)/(b-a),0,1);return t*t*(3-2*t);};
        const sample=(x,y,i)=>{
          const ix=$jogo.clamp(Math.round((x-$jogo.IMAGE_X)*$jogo.IMAGE_SCALE),0,$jogo.LOGICAL_W-1);
          const iy=$jogo.clamp(Math.round((y-$jogo.IMAGE_Y)*$jogo.IMAGE_SCALE),0,$jogo.LOGICAL_H-1);
          return original[(iy*$jogo.LOGICAL_W+ix)*4+i];
        };
        const border=$jogo.CUSHIONS.flat();
        const isInside=(x,y)=>{
          let inside=false;
          for(let i=0,j=border.length-1;i<border.length;j=i++){
            const a=border[i],b=border[j];
            if((a.y>y)!==(b.y>y) && x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)inside=!inside;
          }
          return inside;
        };
        // A linha de sombra segue os bicos reais, e não uma linha reta atravessando a boca.
        for(const p of $jogo.POCKETS){
          const nearby=$jogo.CUSHION_SEGMENTS.filter(seg=>Math.hypot(
            (seg.ax+seg.bx)/2-p.centerX,(seg.ay+seg.by)/2-p.centerY)<160 || (
            p.centerX>seg.minX-100 && p.centerX<seg.maxX+100 &&
            p.centerY>seg.minY-100 && p.centerY<seg.maxY+100));
          const middle=p.central;
          const gx=$jogo.IMAGE_X+p.centerX/$jogo.IMAGE_SCALE,gy=$jogo.IMAGE_Y+p.centerY/$jogo.IMAGE_SCALE;
          const isTop=gy<179, isLeft=gx<300;
          // Centros da área restaurada ficam um pouco atrás da entrada física.
          const bx=middle?gx:(isLeft?43:558),by=isTop?(middle?39:43):(middle?319:315);
          const radiusX=middle?26:35, radiusY=middle?25:35;
          const x0=Math.max(0,Math.floor((bx-radiusX-$jogo.IMAGE_X)*$jogo.IMAGE_SCALE));
          const x1=Math.min($jogo.LOGICAL_W-1,Math.ceil((bx+radiusX-$jogo.IMAGE_X)*$jogo.IMAGE_SCALE));
          const y0=Math.max(0,Math.floor((by-radiusY-$jogo.IMAGE_Y)*$jogo.IMAGE_SCALE));
          const y1=Math.min($jogo.LOGICAL_H-1,Math.ceil((by+radiusY-$jogo.IMAGE_Y)*$jogo.IMAGE_SCALE));
          for(let py=y0;py<=y1;py++) for(let px=x0;px<=x1;px++){
            const i=(py*$jogo.LOGICAL_W+px)*4;
            if(!data[i+3])continue;
            const x=$jogo.IMAGE_X+px/$jogo.IMAGE_SCALE,y=$jogo.IMAGE_Y+py/$jogo.IMAGE_SCALE;
            const t=Math.hypot((x-bx)/radiusX,(y-by)/radiusY);
            const cover=1-smooth(.76,1,t);
            if(cover<=0)continue;
            // Reconstitui o verniz e o feltro, modelando o relevo das borrachas.
            let dist=Infinity;
            for(const seg of nearby){
              const z=$jogo.clamp((px-seg.ax)*seg.tx+(py-seg.ay)*seg.ty,0,seg.len);
              dist=Math.min(dist,Math.hypot(px-seg.ax-z*seg.tx,py-seg.ay-z*seg.ty));
            }
            const inside=isInside(px,py);
            const lx=isLeft?x:601-x,ly=isTop?y:358-y;
            // Na madeira, a faixa do pano segue naturalmente o encontro das tábuas.
            const edge=middle?ly:Math.min(lx,ly);
            const cloth=(inside?1:(1-smooth(19,24,dist)))*smooth(38.7,40.4,edge);
            const u=(x-301)/250,v=(y-179)/130;
            const light=7.5-5.5*u*u-4.8*v*v-2.8*v;
            const micro=.72*Math.sin(px*2.16+py*.28)+.56*Math.cos(py*2.56-px*.22);
            // Face superior do bico + discreta sombra na borda voltada ao jogo.
            const shade=light+micro+(inside
              ? 1.8*Math.exp(-Math.pow((dist-1.7)/2.5,2))-1.5*Math.exp(-dist*dist/2)
              : -2.5+6*Math.exp(-Math.pow((dist-12)/8,2))-3.5*Math.exp(-dist*dist/5));
            const felt=[74+shade*.86,105+shade,44+shade*.62];
            const wx=middle?1:smooth(-5,5,lx-ly);
            const horizontalX=middle?(x<gx?gx-41:gx+41):(isLeft?105:497);
            const horizontalY=isTop?$jogo.clamp(y,22,38.8):$jogo.clamp(y,319.2,336);
            const verticalX=isLeft?$jogo.clamp(x,22,38.8):$jogo.clamp(x,562.2,579);
            const verticalY=isTop?108:250;
            for(let k=0;k<3;k++){
              const wood=wx*sample(horizontalX,horizontalY,k)+(1-wx)*sample(verticalX,verticalY,k);
              const col=cloth*felt[k]+(1-cloth)*wood;
              data[i+k]+=cover*(col-data[i+k]);
            }
          }
        }
        c.putImageData(image,0,0);

        // Relevo das borrachas: a aresta interna coincide com os segmentos físicos.
        c.save();
        c.globalCompositeOperation='source-atop';
        for (const points of $jogo.CUSHIONS) {
          const outer=points.map((v,i)=>{
            const a=points[Math.max(0,i-1)], b=points[Math.min(points.length-1,i+1)];
            const d=Math.hypot(b.x-a.x,b.y-a.y)||1;
            const width=(i===0||i===points.length-1)?9:20;
            return {x:v.x+(b.y-a.y)/d*width,y:v.y-(b.x-a.x)/d*width};
          });
          const path=()=>{c.beginPath();c.moveTo(points[0].x,points[0].y);for(const v of points.slice(1))c.lineTo(v.x,v.y);for(const v of [...outer].reverse())c.lineTo(v.x,v.y);c.closePath();};
          const mid=Math.floor(points.length/2), v=points[mid], o=outer[mid];
          const g=c.createLinearGradient(o.x,o.y,v.x,v.y);
          g.addColorStop(0,'#34471f');g.addColorStop(.18,'#536d32');g.addColorStop(.48,'#617a39');g.addColorStop(.82,'#405923');g.addColorStop(1,'#293c19');
          path();c.fillStyle=g;c.fill();
          c.beginPath();c.moveTo(points[0].x,points[0].y);for(const v of points.slice(1))c.lineTo(v.x,v.y);
          c.strokeStyle='rgba(20,32,11,.60)';c.lineWidth=2.1;c.stroke();
          c.beginPath();c.moveTo(outer[0].x,outer[0].y);for(const v of outer.slice(1))c.lineTo(v.x,v.y);
          c.strokeStyle='rgba(185,205,128,.24)';c.lineWidth=1.2;c.stroke();
        }
        for(const p of $jogo.POCKETS){
          c.save();c.translate(p.centerX,p.centerY);c.transform(p.tx,p.ty,p.nx,p.ny,0,0);
          const w=p.len*.5, back=p.central?27:29, front=p.central?15:13;
          // Chapa externa de aço escovado, sem invadir a área útil do pano.
          const metal=c.createLinearGradient(-w-5,-back-9,w+5,-4);
          metal.addColorStop(0,'#555b5c');metal.addColorStop(.19,'#c4c9c7');metal.addColorStop(.38,'#edf0e9');metal.addColorStop(.57,'#929997');metal.addColorStop(.8,'#d4d7d0');metal.addColorStop(1,'#666c69');
          c.beginPath();c.moveTo(-w-5,-5);c.lineTo(-w-5,-back*.60);c.quadraticCurveTo(-w-5,-back-8,0,-back-8);c.quadraticCurveTo(w+5,-back-8,w+5,-back*.60);c.lineTo(w+5,-5);c.closePath();c.fillStyle=metal;c.fill();
          c.strokeStyle='#515653';c.lineWidth=1.2;c.stroke();
          const mouth=()=>{c.beginPath();c.moveTo(-w,-1);c.bezierCurveTo(-w-1,-back*.65,-w*.68,-back,0,-back);c.bezierCurveTo(w*.68,-back,w+1,-back*.65,w,-1);c.quadraticCurveTo(w*.96,front*.65,w*.56,front*.88);c.quadraticCurveTo(0,front+3,-w*.56,front*.88);c.quadraticCurveTo(-w*.96,front*.65,-w,-1);c.closePath();};
          const hole=c.createRadialGradient(0,2,2,0,-5,back+4);hole.addColorStop(0,'#030504');hole.addColorStop(.70,'#080b08');hole.addColorStop(1,'#343a32');
          mouth();c.fillStyle=hole;c.fill();c.strokeStyle='#252b23';c.lineWidth=1.4;c.stroke();
          c.beginPath();c.moveTo(-w+.8,-5);c.bezierCurveTo(-w,-back*.65,-w*.65,-back+.8,0,-back+.8);c.bezierCurveTo(w*.65,-back+.8,w,-back*.65,w-.8,-5);c.strokeStyle='rgba(240,244,235,.56)';c.lineWidth=1.1;c.stroke();
          c.restore();
        }
        c.restore();
      }

export function buildTableLayer() {
        const layer = document.createElement('canvas');
        layer.width = $jogo.LOGICAL_W; layer.height = $jogo.LOGICAL_H;
        const c = layer.getContext('2d');
        c.save();
        c.scale($jogo.IMAGE_SCALE, $jogo.IMAGE_SCALE);
        c.translate(-$jogo.IMAGE_X, -$jogo.IMAGE_Y);
        c.beginPath();
        c.moveTo(52,21.3);
        c.lineTo(290,21.3); c.quadraticCurveTo(302,18,314,21.3);
        c.lineTo(549,21.3); c.lineTo(550,25.5);
        c.quadraticCurveTo(578,23,576,52.5);
        c.lineTo(580,53); c.lineTo(580,305.5);
        c.lineTo(576.5,306); c.quadraticCurveTo(578,334,550,332);
        c.lineTo(549,336.8); c.lineTo(315,336.8);
        c.quadraticCurveTo(302,340,289,336.8);
        c.lineTo(52,336.8); c.lineTo(51,332);
        c.quadraticCurveTo(23,334,25.5,306);
        c.lineTo(21,305.5); c.lineTo(21,53);
        c.lineTo(25.5,52.5); c.quadraticCurveTo(22,23,51,25.5);
        c.closePath();
        c.clip();
        c.imageSmoothingEnabled = true;
        c.imageSmoothingQuality = 'high';
        c.drawImage($jogo.tableImage, 0, 0);
        c.restore();
        c.setTransform(1, 0, 0, 1, 0, 0);
        $jogo.applyModernTableFinish(c);
        $jogo.drawFinishedPockets(c);
        $jogo.tableLayer = layer;
      }

export function drawTable() {
        if ($jogo.tableLayer) $jogo.ctx.drawImage($jogo.tableLayer, 0, 0);
        else if ($jogo.tableImage.complete && $jogo.tableImage.naturalWidth) {
          $jogo.buildTableLayer();
          $jogo.ctx.drawImage($jogo.tableLayer, 0, 0);
        } else {
          $jogo.ctx.fillStyle = '#62321c'; $jogo.ctx.fillRect(0, 0, $jogo.LOGICAL_W, $jogo.LOGICAL_H);
          $jogo.ctx.fillStyle = '#4a692c'; $jogo.ctx.fillRect($jogo.PLAY_X, $jogo.PLAY_Y, $jogo.PLAY_W, $jogo.PLAY_H);
        }
      }

// A orientação é mantida na própria bola pelo motor, inclusive nas
// mensagens de sincronização online. Não há alinhamento ao parar.
const FRONT = [1,0,0,0];

export function ballVisualOrientation(b) {
  const q=b.visualRoll;
  if(!Array.isArray(q)||q.length!==4||!q.every(Number.isFinite))return FRONT;
  const len=Math.hypot(...q);
  return len>1e-8?q.map(v=>v/len):FRONT;
}

// Projeta a interseção de uma calota esférica com o hemisfério visível.
// Ao contrário de uma elipse plana, ainda mostra a borda da marca quando
// o centro passa para trás da bola, inclusive as duas marcas simultâneas.
function drawSphereBadge(ctx,b,x,y,r,n,u,v){
  const radius=.52,cosAlpha=Math.sqrt(1-radius*radius);
  const depth=Math.max(-1,Math.min(1,n[2]));
  if(depth<=-radius)return;
  const h=Math.hypot(n[0],n[1]);
  const ex=h>1e-8?n[0]/h:1,ey=h>1e-8?n[1]/h:0;
  const theta=Math.atan2(h,depth);
  const extent=depth>=0?radius:Math.sqrt(Math.max(0,1-(cosAlpha/h)**2));
  if(extent<1e-6)return;
  const left=[],right=[];
  const samples=24;
  for(let i=0;i<=samples;i++){
    // Mais amostras nas extremidades para um contorno suave.
    const t=extent*Math.sin(-Math.PI/2+Math.PI*i/samples);
    const section=Math.sqrt(Math.max(0,1-t*t));
    const spread=Math.acos(Math.min(1,cosAlpha/section));
    const lo=Math.max(-Math.PI/2,theta-spread);
    const hi=Math.min(Math.PI/2,theta+spread);
    if(lo>hi+1e-8)continue;
    left.push([section*Math.sin(lo),t]);
    right.push([section*Math.sin(hi),t]);
  }
  if(left.length<2)return;
  ctx.save();
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.clip();
  ctx.beginPath();
  const outline=left.concat(right.reverse());
  for(let i=0;i<outline.length;i++){
    const [radial,lateral]=outline[i];
    const px=x+r*(ex*radial-ey*lateral),py=y+r*(ey*radial+ex*lateral);
    if(i===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);
  }
  ctx.closePath();
  // Cor do material, sem contorno nem sombra própria de adesivo.
  // A iluminação da esfera inteira será aplicada depois da impressão.
  ctx.fillStyle='#f2f0e9';ctx.fill();
  // O número e o círculo são partes da mesma superfície. No limite
  // lateral a impressão some naturalmente por compressão e oclusão.
  if(depth>.025){
    ctx.clip();
    ctx.globalAlpha*=Math.min(1,(depth-.025)/.16);
    ctx.translate(x+n[0]*r*cosAlpha,y+n[1]*r*cosAlpha);
    ctx.transform(u[0],u[1],v[0],v[1],0,0);
    const label=String(b.id);
    ctx.fillStyle='#17191b';
    ctx.font='900 '+Math.max(1.5,r*(label.length===1?.83:.73))+'px Arial, sans-serif';
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(label,0,r*.03,r*radius*1.76);
  }
  ctx.restore();
}

function drawNumberOnSphere(ctx,b,x,y,r,q){
  const [w,a,c,d]=q;
  const u=[1-2*(c*c+d*d),2*(a*c+w*d),2*(a*d-w*c)];
  const v=[2*(a*c-w*d),1-2*(a*a+d*d),2*(c*d+w*a)];
  const n=[2*(a*d+w*c),2*(c*d-w*a),1-2*(a*a+c*c)];
  // Duas inscrições diametralmente opostas, solidárias à mesma esfera.
  drawSphereBadge(ctx,b,x,y,r,n,u,v);
  drawSphereBadge(ctx,b,x,y,r,n.map(k=>-k),u.map(k=>-k),v);
}

// Iluminação compartilhada pela resina colorida, área branca e numeral.
// As máscaras são esféricas e permanecem fixas em relação às luzes da mesa.
function finishNumberedBall(ctx,x,y,r){
  ctx.save();
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.clip();

  // Sombra gradual do volume: o branco acompanha a curvatura, sem
  // parecer uma peça plana sobreposta ao corpo colorido.
  const shade=ctx.createRadialGradient(x-r*.25,y-r*.28,r*.08,x,y,r);
  shade.addColorStop(0,'rgba(7,12,15,0)');
  shade.addColorStop(.35,'rgba(7,12,15,.015)');
  shade.addColorStop(.62,'rgba(7,12,15,.14)');
  shade.addColorStop(.83,'rgba(7,12,15,.40)');
  shade.addColorStop(1,'rgba(7,12,15,.76)');
  ctx.fillStyle=shade;ctx.fillRect(x-r,y-r,r*2,r*2);

  // Reflexo difuso da mesma fonte luminosa atravessa a marca e a resina.
  const glow=ctx.createRadialGradient(x-r*.36,y-r*.40,r*.015,x-r*.36,y-r*.40,r*.53);
  glow.addColorStop(0,'rgba(255,255,255,.70)');
  glow.addColorStop(.23,'rgba(255,255,255,.36)');
  glow.addColorStop(.55,'rgba(255,255,255,.12)');
  glow.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle=glow;ctx.fillRect(x-r,y-r,r*2,r*2);

  // Pequeno brilho especular na camada polida, por cima de toda a bola.
  ctx.fillStyle='rgba(255,255,255,.48)';
  ctx.beginPath();ctx.ellipse(x-r*.43,y-r*.50,r*.20,r*.085,-.5,0,Math.PI*2);ctx.fill();
  ctx.restore();
}

export function drawBalls() {
        for (const b of $jogo.balls) {
          if (b.pocketed && !b.fall) continue;
          let x = b.x, y = b.y, r = b.r;
          const rollX = b.rollX || 0;
          const rollY = b.rollY || 0;
          $jogo.ctx.save();
          if (b.fall) {
            const f = b.fall, t = $jogo.clamp(f.age / f.duration, 0, 1), ease = 1 - Math.pow(1 - t, 2);
            x = f.fromX + (f.toX - f.fromX) * ease; y = f.fromY + (f.toY - f.fromY) * ease;
            r = b.r * Math.max(.05, 1 - t * t);
            $jogo.ctx.globalAlpha = Math.max(0, 1 - t * .95);
          }

          const shX = 3;
          const shY = 5;
          $jogo.ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
          $jogo.ctx.beginPath();
          $jogo.ctx.ellipse(x + shX, y + shY, r * 0.96, r * 0.88, 0, 0, Math.PI * 2);
          $jogo.ctx.fill();

          const ctx=$jogo.ctx;
          if(b.isCue){
            const grad=ctx.createRadialGradient(x-r*.35,y-r*.35,r*.12,x,y,r);
            grad.addColorStop(0,'#ffffff');
            grad.addColorStop(.75,'#e2e8f0');
            grad.addColorStop(1,'#94a3b8');
            ctx.fillStyle=grad;
          }else{
            ctx.fillStyle=b.color;
          }
          ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();

          if(!b.isCue){
            drawNumberOnSphere(ctx,b,x,y,r,ballVisualOrientation(b));
            finishNumberedBall(ctx,x,y,r);
          }else{
            // A branca mantém o acabamento já existente.
            ctx.fillStyle='rgba(255,255,255,.48)';
            ctx.beginPath();ctx.ellipse(x-r*.43,y-r*.50,r*.22,r*.10,-.5,0,Math.PI*2);ctx.fill();
          }

          if (b.isCue) {
            const dotX = x + Math.cos(rollX) * r * 0.32;
            const dotY = y + Math.sin(rollY) * r * 0.32;
            $jogo.ctx.fillStyle = 'rgba(148, 163, 184, 0.42)';
            $jogo.ctx.beginPath();
            $jogo.ctx.arc(dotX, dotY, r * 0.16, 0, Math.PI * 2);
            $jogo.ctx.fill();
          }
          $jogo.ctx.restore();
        }
      }

export function getCueGeometry() {
        const cueStart = $jogo.BALL_R + 12 + $jogo.cuePullback;
        const cueLen = $jogo.CUE_LENGTH * Math.cos($jogo.radians($jogo.cueElevation));
        const bx = -Math.cos($jogo.aimAngle), by = -Math.sin($jogo.aimAngle);
        const tipX = $jogo.cueBall.x + bx * cueStart, tipY = $jogo.cueBall.y + by * cueStart;
        const buttX = $jogo.cueBall.x + bx * (cueStart + cueLen), buttY = $jogo.cueBall.y + by * (cueStart + cueLen);
        return { tipX, tipY, buttX, buttY, bx, by, cueStart, cueLen };
      }

export function isPointNearCue(p) {
        const { tipX, tipY, buttX, buttY } = $jogo.getCueGeometry();
        const vx = buttX - tipX, vy = buttY - tipY;
        const lenSq = vx * vx + vy * vy || 1;
        const t = $jogo.clamp(((p.x - tipX) * vx + (p.y - tipY) * vy) / lenSq, 0, 1);
        const px = tipX + t * vx, py = tipY + t * vy;
        return Math.hypot(p.x - px, p.y - py) <= 22;
      }

export function drawAimAndCue() {
        if ($jogo.placementMode || $jogo.remotePreviewPlacing || $jogo.isMoving || $jogo.gameOver || $jogo.cueBall.pocketed || ($jogo.matchType==='online' && $jogo.turnLocked() && !watchingOpponent())) return;
        const hit = $jogo.getAimGuide();
        const aiming=$jogo.isAimingHold || $jogo.remotePreviewAiming || !!$jogo.botAimPlan;

        $jogo.ctx.save();
        $jogo.ctx.strokeStyle = aiming ? 'rgba(134, 255, 178, 0.9)' : 'rgba(255, 255, 255, 0.72)';
        $jogo.ctx.lineWidth = aiming ? 2.4 : 2;
        $jogo.ctx.setLineDash([7, 7]);
        $jogo.ctx.beginPath();
        $jogo.ctx.moveTo($jogo.cueBall.x, $jogo.cueBall.y);
        for (const p of hit.path) $jogo.ctx.lineTo(p.x, p.y);
        $jogo.ctx.stroke();
        $jogo.ctx.setLineDash([]);

        if (hit.type === 'stop') {
          if (hit.ideal) {
            $jogo.ctx.strokeStyle = 'rgba(255,255,255,0.22)';
            $jogo.ctx.lineWidth = 1.3; $jogo.ctx.setLineDash([5, 8]);
            $jogo.ctx.beginPath(); $jogo.ctx.moveTo(hit.x, hit.y); $jogo.ctx.lineTo(hit.ideal.x, hit.ideal.y); $jogo.ctx.stroke();
            $jogo.ctx.setLineDash([]);
          }
          $jogo.ctx.fillStyle = 'rgba(255,255,255,0.88)';
          $jogo.ctx.beginPath(); $jogo.ctx.arc(hit.x, hit.y, 3, 0, Math.PI * 2); $jogo.ctx.fill();
        }

        if (hit.type === 'rail' || hit.type === 'ball') {
          $jogo.ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
          $jogo.ctx.lineWidth = 1.6;
          $jogo.ctx.beginPath();
          $jogo.ctx.arc(hit.x, hit.y, $jogo.BALL_R, 0, Math.PI * 2);
          $jogo.ctx.stroke();
        }

        if (hit.hitBall) {
          const nx = hit.hitBall.x - hit.x;
          const ny = hit.hitBall.y - hit.y;
          const len = Math.hypot(nx, ny) || 1;
          $jogo.ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
          $jogo.ctx.lineWidth = 2.2;
          $jogo.ctx.beginPath();
          $jogo.ctx.moveTo(hit.hitBall.x, hit.hitBall.y);
          const exit = $jogo.traceTable(hit.hitBall.x, hit.hitBall.y, nx / len, ny / len);
          const transfer = Math.max(0, hit.dx * nx / len + hit.dy * ny / len) * hit.arrivalSpeed * 0.97;
          const maxGuide=cueProfile().guideLength;
          const guideLength = Math.min(90, exit.t, $jogo.shotPower === 0 ? 90 : $jogo.rollingDistance(transfer)) * (maxGuide / 90);
          $jogo.ctx.lineTo(hit.hitBall.x + (nx / len) * guideLength, hit.hitBall.y + (ny / len) * guideLength);
          $jogo.ctx.stroke();
        }

        const { cueStart, cueLen } = $jogo.getCueGeometry();
        $jogo.ctx.translate($jogo.cueBall.x, $jogo.cueBall.y);
        $jogo.ctx.rotate($jogo.aimAngle + Math.PI);
        $jogo.ctx.translate(cueStart, 0);

        if (aiming) {
          $jogo.ctx.strokeStyle = 'rgba(88,227,139,.65)';
          $jogo.ctx.lineWidth = 1.6;
          $jogo.ctx.beginPath(); $jogo.ctx.roundRect(-5, -10.5, cueLen + 10, 21, 9); $jogo.ctx.stroke();
        }
        $jogo.paintCue($jogo.ctx, cueLen, 1, true);

        $jogo.ctx.restore();
      }

Object.assign($jogo, { cueRadiusAt, cueSlice, paintCue, applyModernTableFinish, drawFinishedPockets, buildTableLayer, drawTable, drawBalls, getCueGeometry, isPointNearCue, drawAimAndCue });

export function iniciarCanvas() {
      $jogo.canvas = document.getElementById('gameCanvas');
      $jogo.ctx = $jogo.canvas.getContext('2d');
}

export function carregarImagemMesa() {
      $jogo.tableImage = new Image();
      $jogo.tableImage.src = new URL('../assets/mesa.webp', import.meta.url).href;
      $jogo.tableLayer = null;
}

export function iniciarDimensoesTaco() {
      $jogo.CUE_LENGTH = 520;
      $jogo.CUE_TIP_LENGTH = 8;
      $jogo.MAX_CUE_PULLBACK = 90;
      $jogo.METER_PAD = 8;
}
