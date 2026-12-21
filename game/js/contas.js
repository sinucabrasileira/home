// Contas locais de demonstração. Não são autenticação para produção.
import { setBotAvatar } from './bot-perfis.js';
import { jogo } from './estado.js';
import { INITIAL_RP,safeRP,rankFor,rankDelta,applyRankChange,RANKS } from './ranking.js';
const KEY='sinucaContasV1', SESSION='sinucaSessaoV1';
export const INITIAL=500, CLAIM=200, INTERVAL=15*60*1000, CLAIM_LIMIT=10;
let currentId=null, ready=false, registering=false, rendered='',renderedAvatar='';
const $=id=>document.getElementById(id), fmt=n=>Number(n).toLocaleString('pt-BR');
function load(){const raw=localStorage.getItem(KEY);return raw?JSON.parse(raw):{accounts:{}};}
function save(db){localStorage.setItem(KEY,JSON.stringify(db));}
export function account(id=currentId){if(!id)return null;try{const db=load();return Object.hasOwn(db.accounts,id)?db.accounts[id]:null;}catch{return null;}}
export function accountRequired(){return ready;}
export function awardRP(key,delta){
  try{
    const a=changeAccount(x=>applyRankChange(x,key,delta));
    if(a){renderAccount();return a;}
  }catch(e){console.error('Não foi possível salvar RP.',e);}
  return null;
}
export function changeAccount(fn,id=currentId){
  if(!id)return null;
  const db=load(), a=Object.hasOwn(db.accounts,id)?db.accounts[id]:null;if(!a)return null;
  if(fn(a)===false)return null;
  save(db);return a;
}
export function record(a,title,delta){a.history.unshift({title,delta,balance:a.balance,at:Date.now()});a.history=a.history.slice(0,200);}
export function closePending(a, title='Partida abandonada'){
  if(!a.pending)return;
  if(a.pending.kind==='online'||a.pending.kind==='competition-online'){
    const amount=Math.min(a.pending.stake,Number.MAX_SAFE_INTEGER-a.balance);
    a.balance+=amount;record(a,a.pending.kind==='competition-online'?'Competição online sem resultado confirmado · estorno':'Nega online sem resultado confirmado · estorno',amount);a.pending=null;return;
  }
  if(a.pending.kind==='bot'&&Number.isInteger(a.pending.level))applyRankChange(a,'bot:'+a.pending.id,rankDelta(rankFor(a).level,a.pending.level,false));
  if(a.pending.kind!=='competition')a.losses++;a.lost+=a.pending.stake;record(a,title+' (entrada de '+a.pending.stake+')',0);a.pending=null;
}
const username=v=>v.trim().toLowerCase();
const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
async function hash(password,salt){
  if(!globalThis.crypto?.subtle)throw Error('Abra o jogo via GitHub Pages (HTTPS) ou localhost.');
  const enc=new TextEncoder(),key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
  return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:enc.encode(salt),iterations:120000,hash:'SHA-256'},key,256));
}
function activate(id){
  changeAccount(a=>{
    let resume;try{resume=JSON.parse(sessionStorage.getItem('sinucaCompetitionResumeV5')||'null');}catch{}
    if(!(a.pending?.kind==='competition-online'&&resume?.accountId===id&&resume?.sessionId===a.pending.id&&Date.now()-resume.at<=65000))closePending(a);
  },id);
  sessionStorage.setItem(SESSION,id);currentId=id;
  const a=account();if(!a)throw Error('Conta não encontrada.');
  if(jogo.profileName)jogo.profileName.value=a.name;
  $('authScreen')?.classList.add('hidden');
  $('startScreen')?.removeAttribute?.('inert');
  jogo.syncCreditUI?.();renderAccount();
  return a;
}
export async function registerAccount(name,user,password){
  name=name.trim();user=username(user);
  if(!name||name.length>24)throw Error('Informe um nome de até 24 caracteres.');
  if(!/^[a-z0-9_.-]{3,24}$/.test(user))throw Error('Usuário: 3 a 24 letras, números, ponto, hífen ou _.');
  if(password.length<6||password.length>128)throw Error('A senha deve ter de 6 a 128 caracteres.');
  const salt=hex(crypto.getRandomValues(new Uint8Array(16))),digest=await hash(password,salt),db=load();
  if(Object.hasOwn(db.accounts,user))throw Error('Este usuário já existe neste navegador.');
  const balance=INITIAL;
  Object.defineProperty(db.accounts,user,{value:{id:user,name,salt,digest,balance,rp:INITIAL_RP,rankEvents:[],lastClaimAt:Date.now(),wins:0,losses:0,won:0,lost:0,pending:null,history:[]},enumerable:true,writable:true,configurable:true});
  record(db.accounts[user],'Créditos iniciais',balance);save(db);return activate(user);
}
export async function loginAccount(user,password){
  const id=username(user),a=Object.hasOwn(load().accounts,id)?account(id):null;
  if(!a||await hash(password,a.salt)!==a.digest)throw Error('Usuário ou senha incorretos.');
  return activate(id);
}
export function claimCredit(){
  const a=changeAccount(a=>{
    // Revalida o saldo persistido no momento do resgate, além de bloquear o botão.
    if(a.balance>=CLAIM_LIMIT)return false;
    const now=Date.now();if(a.lastClaimAt&&now-a.lastClaimAt<INTERVAL)return false;
    a.lastClaimAt=now;const amount=Math.min(CLAIM,Number.MAX_SAFE_INTEGER-a.balance);a.balance+=amount;record(a,'Resgate gratuito',amount);
  });
  jogo.syncCreditUI?.();renderAccount();return a;
}
export function logout(){
  if(currentId)jogo.openModeSelection?.();
  sessionStorage.removeItem(SESSION);currentId=null;
  if(jogo.profileName)jogo.profileName.value='';
  $('authPassword').value='';$('authConfirm').value='';$('authMessage').textContent='';
  switchForm(false);$('authScreen').classList.remove('hidden');$('startScreen')?.setAttribute('inert','');
  jogo.syncCreditUI?.();
}
// Recompensas recreativas locais; não são créditos monetários nem validação antifraude.
export const relayEnabled=()=>account()?.relayEnabled===true;
function relayDay(now=new Date()){return now.toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'});}
export function awardRelay(key,amount){
  if(!relayEnabled()||typeof key!=='string'||key.length>200||amount!==1)return false;
  try{
    const a=changeAccount(a=>{
      if(!a.relayRewards||a.relayRewards.day!==relayDay())a.relayRewards={day:relayDay(),earned:0,keys:[]};
      const r=a.relayRewards;
      if(r.earned>=200||r.keys.includes(key)||a.balance>=Number.MAX_SAFE_INTEGER)return false;
      r.keys.push(key);r.earned++;a.balance++;record(a,'Colaboração na transmissão',1);
    });
    if(a){jogo.syncCreditUI?.();renderAccount();return true;}
  }catch(e){console.error('Não foi possível salvar a recompensa.',e);}
  return false;
}
function countdown(a){
  if(!a)return;
  const remaining=a.lastClaimAt?Math.max(0,INTERVAL-(Date.now()-a.lastClaimAt)):0;
  const s=Math.ceil(remaining/1000), time=Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
  const lowBalance=a.balance<CLAIM_LIMIT;
  $('claimButton').disabled=!lowBalance||remaining>0;
  $('claimButton').textContent=!lowBalance?'Resgatar +'+fmt(CLAIM):remaining?'Resgatar em '+time:'Resgatar +'+fmt(CLAIM);
  $('claimStatus').textContent=!lowBalance?'Disponível com saldo abaixo de '+CLAIM_LIMIT:remaining?'Próximo resgate gratuito':'Créditos gratuitos disponíveis';
}
export function renderAccount(){
  if(!ready)return;
  const a=account();if(!a)return;
  $('accountName').textContent=a.name;$('accountUser').textContent='@'+a.id;
  const avatarSignature=JSON.stringify([a.id,a.name,a.photo||'',safeRP(a.rp)]);
  if(avatarSignature!==renderedAvatar){setBotAvatar($('accountAvatar'),{nome:a.name,foto:a.photo||'',rp:safeRP(a.rp)});renderedAvatar=avatarSignature;}
  const rank=rankFor(a),next=RANKS[rank.level];
  const rankText=$('accountRank');
  if(rankText){
    rankText.textContent=rank.name+' · '+fmt(safeRP(a.rp))+' RP';
    rankText.style.color=rank.color;
    rankText.title=next?'Faltam '+fmt(next.min-safeRP(a.rp))+' RP para '+next.name:'Categoria máxima';
  }
  if($('relayOptIn'))$('relayOptIn').checked=!!a.relayEnabled;
  if($('relayRewardToday'))$('relayRewardToday').textContent='Hoje: '+(a.relayRewards?.day===relayDay()?a.relayRewards.earned:0)+' / 200 fichas';
  if($('profilePhotoRemove'))$('profilePhotoRemove').disabled=!a.photo;

  $('accountWins').textContent=fmt(a.wins);$('accountLosses').textContent=fmt(a.losses);$('accountGains').textContent='+'+fmt(a.won);
  $('accountLost').textContent='−'+fmt(a.lost);countdown(a);
  const signature=JSON.stringify([a.id,a.history]);if(signature===rendered)return;rendered=signature;
  const list=$('accountHistory');list.textContent='';
  // Entradas debitadas e prêmios creditados: o extrato soma as movimentações reais.
  for(const item of a.history.slice(0,30)){
    const row=document.createElement('li'),desc=document.createElement('div'),title=document.createElement('strong'),date=document.createElement('small'),amount=document.createElement('span');
    title.textContent=item.title;date.textContent=new Date(item.at).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})+' · Saldo '+fmt(item.balance);
    amount.textContent=(item.delta>0?'+':'')+fmt(item.delta);amount.className=item.delta<0?'negative':'positive';
    desc.appendChild(title);desc.appendChild(date);row.appendChild(desc);row.appendChild(amount);list.appendChild(row);
  }
}
function switchForm(value){
  registering=value;
  $('authNameRow').classList.toggle('hidden',!value);$('authConfirmRow').classList.toggle('hidden',!value);
  $('authName').required=value;$('authConfirm').required=value;
  $('authLoginTab').setAttribute('aria-selected',String(!value));$('authRegisterTab').setAttribute('aria-selected',String(value));
  $('authTitle').textContent=value?'Crie sua conta':'Entre para jogar';
  $('authSubmit').textContent=value?'Criar conta':'Entrar';
  $('authPassword').setAttribute('autocomplete',value?'new-password':'current-password');
  $('authMessage').textContent='';
}
export function iniciarContas(){
  if(!$('authScreen'))return;
  ready=true;jogo.syncAccountUI=renderAccount;
  $('authLoginTab').addEventListener('click',()=>switchForm(false));
  $('authRegisterTab').addEventListener('click',()=>switchForm(true));
  $('authForm').addEventListener('submit',async e=>{
    e.preventDefault();const submit=$('authSubmit');if(submit.disabled)return;
    const create=registering;submit.disabled=true;$('authMessage').textContent='Aguarde…';
    try{
      const pwd=$('authPassword').value;if(create&&pwd!==$('authConfirm').value)throw Error('As senhas não coincidem.');
      if(create)await registerAccount($('authName').value,$('authUser').value,pwd);else await loginAccount($('authUser').value,pwd);
      $('authPassword').value='';$('authConfirm').value='';$('authMessage').textContent='';
    }catch(e){$('authMessage').textContent=e.message||'Não foi possível acessar o armazenamento.';}finally{submit.disabled=false;}
  });
  $('claimButton').addEventListener('click',()=>{
    try{claimCredit();}catch(e){$('claimStatus').textContent='Não foi possível salvar o resgate.';}
  });
  $('accountLogout').addEventListener('click',()=>{try{logout();}catch(e){$('claimStatus').textContent='Não foi possível sair. Verifique o armazenamento.';}});
  $('relayOptIn')?.addEventListener('change',()=>{try{changeAccount(a=>{a.relayEnabled=!!$('relayOptIn').checked;});renderAccount();}catch(e){renderAccount();}});
  bindProfilePhoto();
  switchForm(false);
  try{const id=sessionStorage.getItem(SESSION);if(id&&account(id))activate(id);else $('startScreen').setAttribute('inert','');}
  catch(e){$('authMessage').textContent='Não foi possível acessar os dados locais. Verifique o armazenamento do navegador.';}
  if(typeof setInterval==='function')setInterval(()=>{if(currentId)countdown(account());},1000);
}

// Reduz a imagem local a JPEG quadrado, evitando armazenamento e pacotes grandes.
async function compressPhoto(file){
  if(!file||!file.type.startsWith('image/')||file.size>15*1024*1024)throw Error('Escolha uma imagem de até 15 MB.');
  const url=URL.createObjectURL(file), img=new Image();
  try{
    await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('Imagem inválida.'));img.src=url;});
    const side=Math.min(img.naturalWidth,img.naturalHeight);
    if(!side)throw Error('Imagem inválida.');
    const canvas=document.createElement('canvas');canvas.width=canvas.height=192;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#263e30';ctx.fillRect(0,0,192,192);
    ctx.drawImage(img,(img.naturalWidth-side)/2,(img.naturalHeight-side)/2,side,side,0,0,192,192);
    for(let quality=.87;quality>=.27;quality-=.12){
      const result=canvas.toDataURL('image/jpeg',quality);
      if(result.startsWith('data:image/jpeg;base64,')&&result.length<=48000)return result;
    }
    throw Error('Não foi possível reduzir a imagem.');
  }finally{URL.revokeObjectURL(url);}
}
function bindProfilePhoto(){
  const file=$('profilePhotoFile'),choose=$('profilePhotoChoose'),remove=$('profilePhotoRemove'),status=$('profilePhotoStatus');
  if(!file||!choose||!remove||!status)return;
  let generation=0;
  choose.addEventListener('click',()=>file.click());
  remove.addEventListener('click',()=>{
    generation++;
    try{changeAccount(a=>{delete a.photo;});renderAccount();status.textContent='Foto removida.';}
    catch{status.textContent='Não foi possível salvar a alteração.';}
  });
  file.addEventListener('change',async()=>{
    const selected=file.files?.[0];file.value='';if(!selected)return;
    const id=currentId,run=++generation;choose.disabled=true;status.textContent='Preparando foto…';
    try{
      const photo=await compressPhoto(selected);
      if(id!==currentId||generation!==run)return;
      if(!changeAccount(a=>{a.photo=photo;},id))throw Error('Conta indisponível.');
      renderAccount();status.textContent='Foto atualizada.';
    }catch(e){if(id===currentId&&generation===run)status.textContent=e.message||'Não foi possível salvar a foto.';}
    finally{choose.disabled=false;}
  });
}
