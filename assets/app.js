{
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Math.random().toString(36).slice(2,10);
const LS={get(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
const plain=o=>{const c=JSON.parse(JSON.stringify(o||{}));delete c.id;return c};
const pad=n=>String(n).padStart(2,'0');
const today=()=>{const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
const pd=s=>{const [y,m,d]=String(s).split('-').map(Number);return new Date(y||2000,(m||1)-1,d||1)};
const dd=s=>Math.round((pd(s)-pd(today()))/864e5);
const MON=['sty','lut','mar','kwi','maj','cze','lip','sie','wrz','paź','lis','gru'],WD=['nd','pn','wt','śr','cz','pt','sb'];
const TYPE={trening:'Trening',mecz:'Mecz',womy:'WOMY',inne:'Inne'};
const pct=(a,b)=>b?Math.round(a/b*100):0;

/* ---------- dane ---------- */
const S={players:[],events:[],matches:[],rivals:[],cfg:{},checks:{},clips:[]};
let DB=null,ME=LS.get('me',''),AM=LS.get('am',null),Q='',STSEL='all';
const KEY='druzyna-siatkowka-v1',COLS=['players','events','matches','rivals','cfg','checks','clips'];
const local={},lsubs={};
function loadLocal(){try{const raw=JSON.parse(localStorage.getItem(KEY)||'{}');COLS.forEach(c=>{local[c]=new Map(Object.entries(raw[c]&&typeof raw[c]==='object'?raw[c]:{}))})}catch(e){}}
loadLocal();
function persist(){try{const o={};COLS.forEach(c=>o[c]=Object.fromEntries(local[c]||new Map()));localStorage.setItem(KEY,JSON.stringify(o))}catch(e){toast('Przeglądarka nie pozwala zapisać danych na tym urządzeniu.')}}
addEventListener('storage',e=>{if(e.key===KEY&&!DB){loadLocal();COLS.forEach(c=>lsubs[c]?.())}});
let toastT;
function toast(t){const e=$('#toast');e.textContent=t;e.classList.add('on');clearTimeout(toastT);toastT=setTimeout(()=>e.classList.remove('on'),3500)}
const STAT={load:'Łączenie z danymi drużyny…',ok:'Dane drużyny zsynchronizowane: każdy widzi to samo.',slow:'Nie udało się jeszcze połączyć: dane mogą być nieaktualne.',err:'Brak połączenia z danymi drużyny.',local:window.claude?'Tryb lokalny: zaloguj się w Claude, żeby zmiany trafiały do całej drużyny.':'Dane zapisują się na tym urządzeniu. Przeniesiesz je kopią zapasową w zakładce Skład.'};
const setStatus=k=>{$('#stat').textContent=STAT[k]};
function fail(e){const c=e&&e.code;toast(c==='invalid_argument'?'Nie masz uprawnień do zapisu. Poproś właściciela strony o dostęp z edycją.':c==='quota_exceeded'?'Baza danych jest pełna. Usuńcie stare mecze lub wydarzenia.':'Nie udało się zapisać. Spróbuj ponownie.')}
function sub(col){
  const apply=rows=>{if(col==='cfg'||col==='checks'){const o={};rows.forEach(r=>o[r.id]=r);S[col]=o}else S[col]=rows;changed()};
  if(DB){const t=setTimeout(()=>setStatus('slow'),10000);
    DB.collection(col).onSnapshot(s=>{if(!s.metadata.fromCache){clearTimeout(t);setStatus('ok')}apply(s.docs.map(d=>({...d.data(),id:d.id})))},()=>{clearTimeout(t);setStatus('err')});
  }else{lsubs[col]=()=>apply([...(local[col]||new Map()).entries()].map(([id,d])=>({...d,id})));lsubs[col]()}
}
const ready=(async()=>{await 0;try{if(window.claude&&claude.use)DB=await claude.use('db')}catch(e){DB=null}
  setStatus(DB?'load':'local');COLS.forEach(sub)})();
const busy={},nxt={};
async function put(col,id,data){await ready;
  if(!DB){(local[col]??=new Map()).set(id,JSON.parse(JSON.stringify(data)));persist();lsubs[col]?.();return}
  const k=col+'/'+id;nxt[k]=data;if(busy[k])return;busy[k]=1;
  try{while(nxt[k]){const d=nxt[k];nxt[k]=null;await DB.collection(col).doc(id).set(d)}}catch(e){nxt[k]=null;fail(e)}finally{busy[k]=0}}
function merge(a,b){const o={...a};for(const k in b)o[k]=b[k]&&typeof b[k]==='object'&&!Array.isArray(b[k])?merge(a[k]||{},b[k]):b[k];return o}
async function upd(col,id,patch){await ready;
  if(!DB){const m=local[col]??=new Map();m.set(id,merge(m.get(id)||{},patch));persist();lsubs[col]?.();return}
  try{await DB.collection(col).doc(id).update(patch)}catch(e){fail(e)}}
async function del(col,id){await ready;if(!DB){local[col]?.delete(id);persist();lsubs[col]?.();return}try{await DB.collection(col).doc(id).delete()}catch(e){fail(e)}}
const getDoc=(col,id)=>col==='cfg'||col==='checks'?S[col][id]:S[col].find(x=>x.id===id);

/* ---------- ustawienia 5-1 ---------- */
const SL=['S','OH1','MB1','OPP','OH2','MB2','L'];
const SH={S:'R',OPP:'A',OH1:'P1',OH2:'P2',MB1:'Ś1',MB2:'Ś2',L:'L'};
const RN={S:'Rozgrywający',OPP:'Atakujący',OH1:'Przyjmujący 1',OH2:'Przyjmujący 2',MB1:'Środkowy 1',MB2:'Środkowy 2',L:'Libero'};
const RC={S:'s',OPP:'a',OH1:'p',OH2:'p',MB1:'m',MB2:'m',L:'l'};
const ORD={A:['S','OH1','MB1','OPP','OH2','MB2'],B:['S','MB1','OH1','OPP','MB2','OH2']};
const ZX={1:.83,2:.83,3:.5,4:.17,5:.17,6:.5},ZY={1:.8,2:.16,3:.16,4:.16,5:.8,6:.8};
const GAME=[1,6,5,4,3,2],nextRot=z=>z===1?6:z-1;
const MODES=[['strefy','Strefy (formalnie)'],['przyjecie','Przyjęcie zagrywki'],['zagrywka','Nasza zagrywka'],['gra','Gra po przejściu']];
const order=()=>ORD.A;
function zones(r){const k=(7-r)%6,m={};order().forEach((s,i)=>m[s]=((i-k)%6+6)%6+1);return m}
const pl=id=>S.players.find(p=>p.id===id);
let LUO=null;const slotP=s=>pl((LUO||S.cfg.lineup||{})[s]);
const slotName=s=>slotP(s)?.name||RN[s];
const slotTag=s=>{const p=slotP(s);return p&&String(p.num??'').trim()?String(p.num).trim().slice(0,3):SH[s]};
/* przyjęcie zagrywki 5-1 według schematów trenera (P1…P6 = R1…R6), wariant A */
const RCV_A={1:{OPP:[.08,.627],MB1:[.36,.591],OH2:[.2,.786],L:[.5,.822],OH1:[.73,.786],S:[.92,.893]},
  6:{OPP:[.66,.2],MB1:[.93,.537],OH2:[.12,.733],S:[.58,.37],L:[.36,.831],OH1:[.79,.786]},
  5:{MB2:[.08,.502],S:[.22,.591],OPP:[.93,.564],OH2:[.27,.769],OH1:[.49,.831],L:[.84,.822]},
  4:{S:[.07,.431],MB2:[.17,.546],OH2:[.22,.751],OH1:[.49,.742],L:[.75,.742],OPP:[.88,.884]},
  3:{S:[.64,.413],MB2:[.94,.502],OH1:[.16,.68],L:[.43,.733],OH2:[.69,.706],OPP:[.5,.884]},
  2:{S:[.87,.413],MB1:[.08,.537],OH1:[.24,.689],OH2:[.53,.751],L:[.8,.769],OPP:[.375,.81]}};
function layout(r,mode){
  if(mode==='rozegranie'){const L=layout(r,'przyjecie');L.P.S=[.62,.05];return L}
  const z=zones(r),fr=s=>z[s]>=2&&z[s]<=4,P={};
  const bm=fr('MB1')?'MB2':'MB1';
  const useL=mode!=='strefy'&&!(mode==='zagrywka'&&z[bm]===1);
  if(useL)z.L=z[bm];
  const act=Object.keys(z).filter(s=>!(useL&&s===bm));
  if(mode==='strefy'||mode==='zagrywka'){act.forEach(s=>P[s]=[ZX[z[s]],ZY[z[s]]]);
    if(mode==='zagrywka'){act.forEach(s=>{if(fr(s))P[s][1]=.1});const sv=act.find(s=>z[s]===1);P[sv]=[.86,1.1]}}
  else if(mode==='przyjecie'){
    const rc=act.filter(s=>RC[s]==='p'||RC[s]==='l').sort((a,b)=>ZX[z[a]]-ZX[z[b]]||(fr(b)-fr(a)));
    const pre=RCV_A[r];
    if(pre)act.forEach(s=>P[s]=[...pre[s]]);
    else{rc.forEach((s,i)=>P[s]=[[.2,.5,.8][i],fr(s)?.58:.66]);
    const pair={4:5,3:6,2:1,5:4,6:3,1:2},at=n=>act.find(s=>z[s]===n);
    act.filter(s=>!rc.includes(s)&&fr(s)).forEach(s=>{
      P[s]=[s==='S'?({4:.35,3:.62,2:.86})[z[s]]:z[s]===4?.1:ZX[z[s]],.08]});
    act.filter(s=>!rc.includes(s)&&!fr(s)).forEach(s=>{
      const c=at(pair[z[s]]);
      if(s==='S')P[s]=rc.includes(c)?[Math.min(.94,P[c][0]+.12),P[c][1]+.14]:[P[c][0]+(z[s]===5?.09:.07),.22];
      else P[s]=[({1:.93,6:.65,5:.07})[z[s]],.88]})}
    const sv=S.cfg.receive?.['R'+r];
    if(sv)act.forEach(s=>{const p=sv[s];if(Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))P[s]=[p[0],p[1]]});
    else if(!pre)repair(P,z,act,new Set(rc));
  }else if(mode==='atak'){const B=layout(r,'przyjecie').P;act.forEach(s=>{const b=attackTarget(s,{fr,z});
    P[s]=RC[s]==='s'?b:!b?[...(B[s]||[.42,.7])]:fr(s)?[b[0],.13]:[b[0],.42]})}
  else act.forEach(s=>{const t=RC[s];
    P[s]=fr(s)?(t==='p'?[.17,.12]:t==='m'?[.5,.1]:[.83,.12]):(t==='l'||t==='m'?[.17,.8]:t==='p'?[.5,.88]:[.83,.8])});
  return{z,P,act,bm,useL,fr};
}
const PAIRS=[[4,5],[3,6],[2,1]],ROWS=[[4,3,2],[5,6,1]];
function faults(P,z,act){const at=n=>act.find(s=>z[s]===n),v=[];
  PAIRS.forEach(([f,b])=>{const A=at(f),B=at(b);if(A&&B&&P[A]&&P[B]&&!(P[A][1]<P[B][1]))v.push([A,B,'y'])});
  ROWS.forEach(row=>{for(let i=0;i<2;i++){const A=at(row[i]),B=at(row[i+1]);if(A&&B&&P[A]&&P[B]&&!(P[A][0]<P[B][0]))v.push([A,B,'x'])}});
  return v}
function repair(P,z,act,fixed){const at=n=>act.find(s=>z[s]===n),G=.08,D=.15;
  for(let it=0;it<80;it++){let ok=true;
    const fix=(A,B,ax)=>{const d=P[A][ax]+G-P[B][ax];if(d<=0)return;ok=false;const fa=fixed.has(A),fb=fixed.has(B),k=fa&&!fb?0:fb&&!fa?1:.5;P[A][ax]-=d*k;P[B][ax]+=d*(1-k)};
    PAIRS.forEach(([f,b])=>{const A=at(f),B=at(b);if(A&&B)fix(A,B,1)});
    ROWS.forEach(row=>{for(let i=0;i<2;i++){const A=at(row[i]),B=at(row[i+1]);if(A&&B)fix(A,B,0)}});
    for(const a of act)for(const b of act){if(a>=b)continue;const dx=P[b][0]-P[a][0],dy=P[b][1]-P[a][1],d=Math.hypot(dx,dy);
      if(d<D){ok=false;const m=fixed.has(a)&&!fixed.has(b)?b:a,o=m===a?b:a,sy=P[m][1]>=P[o][1]?1:-1;P[m][1]+=sy*(D-d)*.6;P[m][0]+=(P[m][0]>=P[o][0]?1:-1)*(D-d)*.4}}
    act.forEach(s=>{P[s][0]=Math.min(.94,Math.max(.06,P[s][0]));P[s][1]=Math.min(.95,Math.max(.05,P[s][1]))});
    if(ok)break}}
const locked=()=>S.cfg.courtlock?.locked!==false;
const CR={r:1,mode:'strefy'};let PLAYT=[];const BOT='Linia końcowa i pole zagrywki';
function stopPlay(){PLAYT.forEach(clearTimeout);PLAYT=[];$('#court').classList.remove('slow');const t=$('#phase');t.classList.remove('on');t.textContent=BOT}
const cx=x=>15+x*270,cy=y=>40+y*270;
$('#zn').innerHTML=[1,2,3,4,5,6].map(z=>`<text x="${cx(ZX[z])}" y="${cy(ZY[z])+10}">${z}</text>`).join('');
$('#toks').innerHTML=SL.map(s=>`<g class="tok r-${RC[s]}" id="tok-${s}" data-s="${s}" style="transform:translate(150px,175px);opacity:0"><circle r="19"/><text class="t1" dy="6"></text></g>`).join('');
let LAY=null;
function attackTarget(s,L){const t=RC[s],f=L.fr(s);
  if(t==='s')return[.62,.05];if(t==='l')return null;
  if(f){const sw=L.z.OPP===4;return t==='m'?[.45,.29]:(t==='p')!==sw?[.07,.29]:[.93,.29]}
  return t==='p'?[.45,.44]:t==='a'?[.86,.44]:null}
function drawArrows(L){const g=$('#arrows');
  if(CR.mode!=='przyjecie'){g.style.opacity=0;return}
  g.innerHTML=L.act.map(s=>{const a=L.P[s],b=attackTarget(s,L);if(!a||!b)return'';
    const x1=cx(a[0]),y1=cy(a[1]),x2=cx(b[0]),y2=cy(b[1]),dx=x2-x1,dy=y2-y1,d=Math.hypot(dx,dy);if(d<30)return'';
    const ux=dx/d,uy=dy/d,sx=x1+ux*21,sy=y1+uy*21,ex=x2-ux*4,ey=y2-uy*4,bend=(a[0]<b[0]?-1:1)*Math.min(26,d*.18),mx=(sx+ex)/2-uy*bend,my=(sy+ey)/2+ux*bend;
    const S=RC[s]==='s',back=!L.fr(s)&&!S;
    return`<path class="${S?'as':'ad'}${back?' bk':''}" marker-end="url(#${S?'ahs':'ahd'})" d="M${sx.toFixed(1)},${sy.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}"/>`}).join('');
  g.style.opacity=1}
function drawCourt(){
  const L=LAY=layout(CR.r,CR.mode);
  SL.forEach(s=>{const g=$('#tok-'+s);let p=L.P[s],o=1;
    if(!p){o=0;p=s==='L'?L.P[L.bm]:s===L.bm?L.P.L:null}
    if(p)g.style.transform=`translate(${cx(p[0]).toFixed(1)}px,${cy(p[1]).toFixed(1)}px)`;
    g.style.opacity=o;g.querySelector('.t1').textContent=slotTag(s);g.setAttribute('aria-label',slotName(s))});
  const bad=new Set();if(CR.mode==='przyjecie'||CR.mode==='strefy')faults(L.P,L.z,L.act).forEach(([a,b])=>{bad.add(a);bad.add(b)});L.bad=bad;
  SL.forEach(s=>$('#tok-'+s).classList.toggle('bad',bad.has(s)));drawArrows(L);
  $('#zn').style.opacity=CR.mode==='strefy'||CR.mode==='zagrywka'?1:0;
  const lk=locked(),lb=$('#lockbtn');lb.setAttribute('aria-pressed',lk);lb.title=lb.ariaLabel=lk?'Pozycje zablokowane, kliknij, aby odblokować':'Pozycje odblokowane, kliknij, aby zablokować';
  lb.innerHTML=`<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="${lk?'M8 11V7a4 4 0 0 1 8 0v4':'M8 11V7a4 4 0 0 1 7.6-1.8'}"/></svg>`;
  $('#court').classList.toggle('drag',CR.mode==='przyjecie'&&!lk);
}
function legalBox(){const v=faults(LAY.P,LAY.z,LAY.act);
  if(!v.length)return'<div class="legal ok">Ustawienie zgodne z przepisami.</div>';
  return`<div class="legal no"><b>Błąd ustawienia</b> (zaznaczone na czerwono):<br>${v.map(([a,b,k])=>k==='y'?`${esc(slotName(a))} (strefa ${LAY.z[a]}) musi stać bliżej siatki niż ${esc(slotName(b))} (strefa ${LAY.z[b]}).`:`${esc(slotName(a))} (strefa ${LAY.z[a]}) musi stać bardziej w lewo niż ${esc(slotName(b))} (strefa ${LAY.z[b]}).`).join('<br>')}</div>`}
function rCourt(){
  $('#rots').innerHTML=GAME.map(r=>`<button class="chip" data-act="rot" data-r="${r}" aria-pressed="${CR.r===r}">R${r}</button>`).join('');
  $('#modes').innerHTML=MODES.map(([k,t])=>`<button class="chip" data-act="mode" data-m="${k}" aria-pressed="${CR.mode===k}">${t}</button>`).join('');
  drawCourt();
  const {z,act,fr}=LAY,r=CR.r,byZ=zs=>zs.map(n=>{const s=act.find(x=>z[x]===n)||Object.keys(z).find(x=>z[x]===n&&x!=='L');return esc(slotName(s))}).join(' · ');
  const srv=Object.keys(z).find(s=>z[s]===1&&s!=='L');
  const sFront=fr('S'),saved=!!S.cfg.receive?.['R'+r];
  $('#rinfo').innerHTML=`<h3>R${r} · rozgrywający w strefie ${r}</h3>
    <div class="rows"><span class="mut">Przód 4–3–2</span><b>${byZ([4,3,2])}</b><span class="mut">Tył 5–6–1</span><b>${byZ([5,6,1])}</b><span class="mut">Zagrywa</span><b>${esc(slotName(srv))}</b></div>
    ${CR.mode==='przyjecie'||CR.mode==='strefy'?legalBox():''}${CR.mode==='przyjecie'&&saved?'<button class="x" style="margin-top:8px" data-act="rreset">Przywróć domyślne ustawienie przyjęcia</button>':''}`;
}
/* przeciąganie w trybie przyjęcia */
{const svg=$('#court');let dg=null;
  const loc=e=>{const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const l=p.matrixTransform(svg.getScreenCTM().inverse());return[Math.min(1.1,Math.max(-.04,(l.x-15)/270)),Math.min(1.15,Math.max(.03,(l.y-40)/270))]};
  svg.addEventListener('pointerdown',e=>{const g=e.target.closest('.tok');if(!g||CR.mode!=='przyjecie'||!LAY.P[g.dataset.s])return;
    if(locked()){toast('Pozycje są zablokowane. Kliknij kłódkę, żeby je przesuwać.');return}
    dg={s:g.dataset.s,g,p:null};g.style.transition='none';$('#arrows').style.opacity=0;svg.setPointerCapture(e.pointerId);e.preventDefault()});
  svg.addEventListener('pointermove',e=>{if(!dg)return;dg.p=loc(e);dg.g.style.transform=`translate(${cx(dg.p[0])}px,${cy(dg.p[1])}px)`});
  const end=()=>{if(!dg)return;const {s,g,p}=dg;dg=null;g.style.transition='';if(!p)return;
    const cur=plain(S.cfg.receive),k='R'+CR.r,row={};LAY.act.forEach(x=>row[x]=LAY.P[x].map(v=>+v.toFixed(3)));
    row[s]=p.map(v=>+v.toFixed(3));cur[k]=row;S.cfg.receive={...cur,id:'receive'};put('cfg','receive',cur);rCourt()};
  svg.addEventListener('pointerup',end);svg.addEventListener('pointercancel',end);
}

/* ---------- mecz na żywo ---------- */
const QS=[['-','Błąd'],['+','Pozytywne'],['#','Idealne']];
const WHY_W=['Atak','Blok','As','Błąd rywala'],WHY_L=['Błąd zagrywki','Błąd ataku','Zablokowani','Złe przyjęcie','Atak rywala','Inny błąd'];
function setState(st){let rot=st.r0,srv=!!st.s0,us=0,them=0;for(const x of st.ra||[]){if(x.w){us++;if(!srv){rot=nextRot(rot);srv=true}}else{them++;srv=false}}return{rot,srv,us,them}}
const curMatch=()=>S.matches.find(m=>m.id===AM&&!m.done);
const rotOpts=sel=>GAME.map(r=>`<option value="${r}"${r===sel?' selected':''}>R${r}</option>`).join('');
const setsLine=m=>(m.sets||[]).map(s=>{const t=setState(s);return t.us+':'+t.them}).join(', ');
function saveMatch(M){put('matches',M.id,plain(M))}
const PS={rec:['Przyjęcie',[['neg','Błąd'],['poz','Pozytywne'],['perf','Idealne']]],att:['Atak',[['+','+1'],['0','0'],['-','−1']]],blk:['Blok',[['pkt','Punktowy']]],srv:['Zagrywka',[['err','Błąd'],['poz','Pozytywna'],['as','As']]]};
const AUTO={'rec:neg':[0,'Złe przyjęcie'],'blk:pkt':[1,'Blok'],'att:+':[1,'Atak'],'att:-':[0,'Błąd ataku'],'srv:as':[1,'As'],'srv:err':[0,'Błąd zagrywki']},RECQ={neg:'-',poz:'+',perf:'#'};
const psLabel=x=>{const g=PS[x.k];return g?g[0]+' '+((g[1].find(v=>v[0]===x.v)||[])[1]||''):''};
const pShort=id=>{const p=pl(id);if(!p)return'Usunięty zawodnik';const w=String(p.name||'').trim().split(/\s+/),n=w.length>1?w[0]+' '+w[w.length-1][0]+'.':w[0]||'';return(String(p.num??'').trim()?'#'+String(p.num).trim()+' ':'')+n};
const pName=id=>{const p=pl(id);return p?(String(p.num??'').trim()?'#'+String(p.num).trim()+' ':'')+p.name:'Usunięty zawodnik'};
const nextN=st=>1+Math.max(0,...(st.ra||[]).map(x=>x.n||0),...(st.ps||[]).map(x=>x.n||0),...(st.sb||[]).map(x=>x.n||0));
let SUB=null,SELP='',PEND=null,QREC='',MOREPS=false,NEWM=false,NEWE=false,NEWR=false,EDITID=null,NEWP=false,EDITL=false;
function quick(t,sv){
  const G=layout(t.rot,t.srv?'zagrywka':'gra'),fr=G.fr,pid=s=>slotP(s)?.id||'',nm=s=>slotP(s)?pShort(slotP(s).id):RN[s];
  let first;
  if(t.srv)first=`<div class="qrow"><span class="ql">${esc(nm(sv))}<small>zagrywa</small></span>${PS.srv[1].map(([v,n])=>`<button class="qb ${v==='err'?'neg':v==='as'?'pos':''}" data-act="qa" data-k="srv" data-v="${v}" data-p="${esc(pid(sv))}" data-s="${sv}">${n}</button>`).join('')}</div>`;
  else{const R=layout(t.rot,'przyjecie'),rc=R.act.filter(s=>RC[s]==='p'||RC[s]==='l').sort((a,b)=>R.P[a][0]-R.P[b][0]);
    first=rc.map(s=>`<div class="qrow"><span class="ql">${esc(nm(s))}</span>${PS.rec[1].map(([v,n])=>`<button class="qb ${v==='neg'?'neg':v==='perf'?'pos':''}${QREC===s+':'+v?' on':''}" data-act="qa" data-k="rec" data-v="${v}" data-p="${esc(pid(s))}" data-s="${s}">${n}</button>`).join('')}</div>`).join('')}
  const W=[['att','+','Atak'],['blk','pkt','Blok'],['','','Błąd rywala']],Lo=[['att','-','Błąd ataku'],['att','-','Zablokowani'],['','','Atak rywala'],['','','Inny błąd']];
  const btn=(w,[k,v,y])=>`<button class="qm ${w?'pos':'neg'}${PEND&&PEND.y===y?' on':''}" data-act="qm" data-w="${w}" data-k="${k}" data-v="${v}" data-y="${esc(y)}">${y}</button>`;
  let pick='';
  if(PEND){const cand=G.act.filter(s=>PEND.k==='blk'?fr(s):RC[s]!=='l'&&(fr(s)?RC[s]!=='s':RC[s]==='p'||RC[s]==='a')).sort((a,b)=>fr(b)-fr(a));
    pick=`<div class="pick"><span class="mut">${esc(PEND.y)}: kto?</span>${cand.map(s=>`<button class="chip${fr(s)?' court':''}" data-act="qp" data-p="${esc(pid(s))}">${esc(nm(s))}${fr(s)?'':' · 2. linia'}</button>`).join('')}<button class="chip" data-act="qp" data-p="">Bez zawodnika</button><button class="x" data-act="qcancel">Anuluj</button></div>`}
  return`<div class="pst"><h3>1. ${t.srv?'Zagrywka':'Przyjęcie: kto i jak?'}</h3>${first}
    <h3 style="margin-top:16px">2. Jak skończyła się akcja?</h3>
    <div class="qgrid"><div><span class="mut">Punkt dla nas</span><div class="seg">${W.map(x=>btn(1,x)).join('')}</div></div><div><span class="mut">Punkt dla rywala</span><div class="seg">${Lo.map(x=>btn(0,x)).join('')}</div></div></div>
    ${pick}
    <div class="why" style="margin-top:12px"><span class="mut">W trakcie akcji:</span><button class="chip${PEND&&PEND.y==='Atak w grze'?' on':''}" data-act="qm" data-w="" data-k="att" data-v="0" data-y="Atak w grze">Atak w grze (0)</button></div></div>`;
}
function record({p,k,v,w,y}){const m=curMatch();if(!m)return;const M=plain(m);M.id=m.id;const st=M.sets[M.sets.length-1];st.ra=st.ra||[];st.ps=st.ps||[];const n=nextN(st);
  if(p&&k)st.ps.push({p,k,v,n});
  if(w===0||w===1){const t=setState(st);st.ra.push({r:t.rot,s:t.srv?1:0,q:t.srv?'':Q,w,y:y||'',n});Q='';QREC='';toast((w?'Punkt dla nas':'Punkt dla rywala')+(y?': '+y:''))}
  else if(p&&k)toast(pName(p)+': '+psLabel({k,v}));
  PEND=null;if(p&&k||w===0||w===1)saveMatch(M);else rMatch()}
function rMatch(){const m=curMatch();LUO=m&&m.lu?m.lu:null;try{rMatch0()}finally{LUO=null}}
function rMatch0(){
  const el=$('#mbody'),m=curMatch();
  $('#plusm').hidden=!!m;$('#plusm').setAttribute('aria-expanded',NEWM);
  if(!m){
    const fin=[...S.matches].filter(x=>x.done).sort((a,b)=>String(b.date).localeCompare(String(a.date))||(b.at||0)-(a.at||0)),open=S.matches.filter(x=>!x.done);
    const won=x=>{let w=0,l=0;(x.sets||[]).forEach(s=>{const t=setState(s);if(t.us>t.them)w++;else if(t.them>t.us)l++});return[w,l]};
    el.innerHTML=`${NEWM?`<form class="form" id="mf"><label>Rywal<input name="opp" required list="rvl" placeholder="np. SP 123"></label><datalist id="rvl">${S.rivals.map(r=>`<option value="${esc(r.name)}">`).join('')}</datalist>
      <label>Data<input type="date" name="date" value="${today()}"></label><label>Zaczynamy w<select name="r0">${rotOpts(1)}</select></label>
      <label>Pierwsza zagrywka<select name="s0"><option value="0">Rywal (przyjmujemy)</option><option value="1">My</option></select></label><button>Zacznij mecz</button><button type="button" class="x" data-act="newm">Anuluj</button></form>`:''}
      ${open.length?`<div class="tip" style="margin:14px 0">${open.map(x=>`Mecz w trakcie: <b>${esc(x.opp)}</b> <span class="mut">(${esc(x.date)})</span> <button class="chip" data-act="resume" data-id="${esc(x.id)}">Kontynuuj</button> <button class="x" data-act="del" data-col="matches" data-id="${esc(x.id)}">Usuń</button>`).join('<br>')}</div>`:''}
      ${fin.length?`<ul class="list">${fin.map(x=>{const [w,l]=won(x);return`<li><span style="display:flex;gap:12px;align-items:center"><span class="mres ${w>l?'w':w<l?'l':'d'}">${w}:${l}</span><span><b>${esc(x.opp)}</b><br><span class="mut">${esc(x.date)} · ${esc(setsLine(x))}</span></span></span><span><button class="chip" data-act="stview" data-id="${esc(x.id)}">Statystyki</button> <button class="x" data-act="del" data-col="matches" data-id="${esc(x.id)}">Usuń</button></span></li>`}).join('')}</ul>`:`<p class="mut" style="margin-top:14px">Nie ma jeszcze zakończonych meczów. Kliknij <b>+</b> w prawym górnym rogu, żeby zacząć nowy.</p>`}`;
    if(NEWM)setTimeout(()=>el.querySelector('#mf input[name=opp]')?.focus(),0);
    return}
  const st=m.sets[m.sets.length-1],t=setState(st),z=zones(t.rot),sv=Object.keys(z).find(s=>z[s]===1),last=(st.ra||[]).at(-1);
  const prev=m.sets.slice(0,-1).map(s=>{const x=setState(s);return x.us+':'+x.them}).join(', ');
  el.innerHTML=`<div class="board"><span class="bn">My</span><span class="bset">Set ${m.sets.length}</span><span class="bn">${esc(m.opp)}</span><b class="bs">${t.us}</b><span class="bprev">${prev?esc(prev):''}</span><b class="bs">${t.them}</b></div>
   <div class="state"><span class="rbig">R${t.rot}</span><span><b>${t.srv?'Zagrywamy':'Przyjmujemy'}</b>${t.srv?' · zagrywa '+esc(slotName(sv)):''}</span><a class="chip lnk" href="#ustawienia" data-act="showrot" data-r="${t.rot}">Pokaż ustawienie</a></div>
   ${quick(t,sv)}
   <div class="pts small"><button class="win" data-act="point" data-w="1">Punkt dla nas<small>bez szczegółów</small></button><button class="lose" data-act="point" data-w="0">Punkt dla rywala<small>bez szczegółów</small></button></div>
   ${last?`<div class="why"><span class="mut">Ostatnia akcja (${last.w?'nasz punkt':'punkt rywala'}), dlaczego?</span>${(last.w?WHY_W:WHY_L).map(y=>`<button class="chip${last.y===y?' on':''}" data-act="why" data-y="${esc(y)}">${y}</button>`).join('')}</div>`:''}
   <div class="seg" style="margin-top:14px"><button data-act="subt" aria-expanded="${!!SUB}">Zmiana zawodnika${(st.sb||[]).length?` · ${(st.sb||[]).length} w secie`:''}</button><button data-act="undo"${last||(st.ps||[]).length||(st.sb||[]).length?'':' disabled'}>Cofnij ostatnią akcję</button><button data-act="endm" data-confirm="Na pewno zakończyć?">Zakończ mecz</button><button class="x" data-act="cancelm" data-confirm="Usunąć cały mecz?">Anuluj mecz</button></div>
   ${SUB?subPanel(m):''}
   <details><summary><b>Następny set</b></summary><form class="form" id="nsf"><label>Zaczynamy w<select name="r0">${rotOpts(t.rot)}</select></label><label>Pierwsza zagrywka<select name="s0"><option value="0">Rywal</option><option value="1">My</option></select></label><button>Zacznij set ${m.sets.length+1}</button></form></details>
   <details id="moreps"${MOREPS?' open':''}><summary><b>Inne akcje zawodnika</b></summary>${pstPanel(t,sv)}</details>
   <ul class="log">${[...(st.ra||[]).map((x,i)=>({n:x.n||0,i,h:`R${x.r} · ${x.s?'zagrywka':'przyjęcie'}${x.q?' '+esc(x.q):''} · ${x.w?'punkt':'strata'}${x.y?' · '+esc(x.y):''}`})),...(st.ps||[]).map((x,i)=>({n:x.n||0,i:i+.5,h:`${esc(pName(x.p))} · ${esc(psLabel(x))}`})),...(st.sb||[]).map((x,i)=>({n:x.n||0,i:i+.7,h:`<b>Zmiana:</b> ${esc(pName(x.in))} za ${x.out?esc(pName(x.out)):'—'} (${esc(RN[x.slot]||'')})`}))].sort((a,b)=>b.n-a.n||b.i-a.i).slice(0,8).map(x=>`<li>${x.h}</li>`).join('')}</ul>`;
}
function subPanel(m){
  const lu=m.lu||S.cfg.lineup||{},used=new Set(Object.values(lu).filter(Boolean)),bench=[...S.players].filter(p=>!used.has(p.id)).sort(sortP);
  if(!SUB.slot)return`<div class="pick"><span class="mut">Kto schodzi?</span>${SL.filter(s=>pl(lu[s])).map(s=>`<button class="chip" data-act="subout" data-s="${s}">${esc(pShort(lu[s]))} <span class="chs">· ${esc(RN[s])}</span></button>`).join('')}<button class="x" data-act="subt">Anuluj</button></div>`;
  return`<div class="pick"><span class="mut">Kto wchodzi za ${esc(pShort(lu[SUB.slot]))} (${esc(RN[SUB.slot])})?</span>${bench.length?bench.map(p=>`<button class="chip" data-act="subin" data-p="${esc(p.id)}">${esc(pShort(p.id))}${posOf(p).length?` <span class="chs">· ${esc(posOf(p).join(', '))}</span>`:''}</button>`).join(''):'<span class="mut">Brak zawodników na ławce. Dodaj ich w zakładce Skład.</span>'}<button class="x" data-act="subout" data-s="">Wstecz</button><button class="x" data-act="subt">Anuluj</button></div>`;
}
function pstPanel(t,sv){
  const L=layout(t.rot,t.srv?'zagrywka':'gra'),court=L.act.map(s=>slotP(s)).filter(Boolean),ids=new Set(court.map(p=>p.id)),rest=[...S.players].filter(p=>!ids.has(p.id)).sort(sortP);
  if(!S.players.length)return'<div class="pst"><h3>Statystyki zawodników</h3><p class="mut">Dodaj zawodników w zakładce Skład, żeby zapisywać ich akcje.</p></div>';
  if(SELP&&!pl(SELP))SELP='';
  const chip=(p,c)=>`<button class="chip${c?' court':''}${SELP===p.id?' on':''}" data-act="selp" data-p="${esc(p.id)}">${esc(pShort(p.id))}</button>`;
  const row=(k,pid)=>`<div class="why"><span class="mut">${PS[k][0]}</span>${PS[k][1].map(([v,n])=>`<button class="chip" data-act="ps" data-p="${esc(pid)}" data-k="${k}" data-v="${v}">${n}</button>`).join('')}</div>`;
  const srvP=slotP(sv);
  return`<div class="pst"><h3>Statystyki zawodników</h3>
    ${t.srv&&srvP?`<div class="why"><span class="mut">Zagrywa ${esc(pShort(srvP.id))}</span>${PS.srv[1].map(([v,n])=>`<button class="chip" data-act="ps" data-p="${esc(srvP.id)}" data-k="srv" data-v="${v}">${n}</button>`).join('')}</div>`:''}
    <div class="seg pgrid" style="margin:8px 0 4px">${court.map(p=>chip(p,1)).join('')}${rest.length?rest.map(p=>chip(p,0)).join(''):''}</div>
    ${court.length<6?'<p class="mut" style="font-size:14px">Przypisz zawodników do ról w zakładce Skład, żeby strona wiedziała, kto jest na boisku (obwódka) i kto zagrywa.</p>':''}
    ${SELP?(SELP===S.cfg.lineup?.L||posOf(pl(SELP)).includes('Libero')?['rec']:['rec','att','blk','srv']).map(k=>row(k,SELP)).join(''):'<p class="mut" style="font-size:14px">Wybierz zawodnika, potem jego akcję.</p>'}</div>`;
}

/* ---------- statystyki ---------- */
function agg(ms){const R={},Qa={},W={},L={};let n=0;GAME.forEach(r=>R[r]={rn:0,rw:0,sn:0,sw:0});
  ms.forEach(m=>(m.sets||[]).forEach(s=>(s.ra||[]).forEach(x=>{const o=R[x.r];if(!o)return;n++;
    if(x.s){o.sn++;if(x.w)o.sw++}else{o.rn++;if(x.w)o.rw++;const qk=x.q?(x.q==='!'?'-':x.q):'?',q=Qa[qk]??={n:0,w:0};q.n++;if(x.w)q.w++}
    {const b=x.w?W:L,y=x.y||'Brak informacji';b[y]=(b[y]||0)+1}})));return{R,Qa,W,L,n}}
const bar=(t,v,txt,c)=>`<div class="lbl"><span>${t}</span><span>${txt}</span></div><div class="trk"><i class="${c}" style="width:${Math.max(0,Math.min(100,v))}%"></i></div>`;
function pagg(ms){const P={};ms.forEach(m=>(m.sets||[]).forEach(s=>(s.ps||[]).forEach(x=>{const o=P[x.p]??={};const k=x.k+':'+x.v;o[k]=(o[k]||0)+1})));return P}
function pTable(ms){const P=pagg(ms),ids=Object.keys(P);if(!ids.length)return'';
  const g=(o,k)=>o[k]||0,c=v=>v?`<b>${v}</b>`:'<span class="mut">0</span>';
  ids.sort((a,b)=>{const pa=pl(a),pb=pl(b);return pa&&pb?sortP(pa,pb):pa?-1:1});
  return`<h3 style="margin-top:8px">Statystyki zawodników</h3>
  <div class="scroll ptabw"><table class="ptab"><thead><tr><th></th><th class="grp sep">Blok</th><th class="grp sep" colspan="4">Atak</th><th class="grp sep" colspan="3">Zagrywka</th><th class="grp sep" colspan="4">Przyjęcie</th></tr>
  <tr><th>Zawodnik</th><th class="sep">pkt</th><th class="sep">+1</th><th>0</th><th>−1</th><th>skut.</th><th class="sep">błąd</th><th>poz.</th><th>as</th><th class="sep">błąd</th><th>poz.</th><th>ideal.</th><th>dobre</th></tr></thead><tbody>
  ${ids.map(id=>{const o=P[id],at=g(o,'att:+')+g(o,'att:0')+g(o,'att:-'),rc=g(o,'rec:neg')+g(o,'rec:poz')+g(o,'rec:perf');
    return`<tr><td>${esc(pName(id))}</td><td class="sep">${c(g(o,'blk:pkt'))}</td><td class="sep">${c(g(o,'att:+'))}</td><td>${c(g(o,'att:0'))}</td><td>${c(g(o,'att:-'))}</td><td>${at?pct(g(o,'att:+'),at)+'%':'–'}</td>
    <td class="sep">${c(g(o,'srv:err'))}</td><td>${c(g(o,'srv:poz'))}</td><td>${c(g(o,'srv:as'))}</td><td class="sep">${c(g(o,'rec:neg'))}</td><td>${c(g(o,'rec:poz'))}</td><td>${c(g(o,'rec:perf'))}</td><td>${rc?pct(g(o,'rec:poz')+g(o,'rec:perf'),rc)+'%':'–'}</td></tr>`}).join('')}</tbody></table></div>
  <div class="pcards">${ids.map(id=>{const o=P[id],at=g(o,'att:+')+g(o,'att:0')+g(o,'att:-'),rc=g(o,'rec:neg')+g(o,'rec:poz')+g(o,'rec:perf'),sv=g(o,'srv:err')+g(o,'srv:poz')+g(o,'srv:as');
    const grp=(t,items,extra)=>`<div class="pg"><span class="pgt">${t}${extra?`<em>${extra}</em>`:''}</span><span class="pgv">${items.map(([l,v])=>`<span><i>${l}</i>${c(v)}</span>`).join('')}</span></div>`;
    return`<article class="pcard"><h4>${esc(pName(id))}</h4>
      ${grp('Atak',[['+1',g(o,'att:+')],['0',g(o,'att:0')],['−1',g(o,'att:-')]],at?'skut. '+pct(g(o,'att:+'),at)+'%':'')}
      ${grp('Przyjęcie',[['błąd',g(o,'rec:neg')],['poz.',g(o,'rec:poz')],['ideal.',g(o,'rec:perf')]],rc?'dobre '+pct(g(o,'rec:poz')+g(o,'rec:perf'),rc)+'%':'')}
      ${grp('Zagrywka',[['błąd',g(o,'srv:err')],['poz.',g(o,'srv:poz')],['as',g(o,'srv:as')]],'')}
      ${grp('Blok',[['pkt',g(o,'blk:pkt')]],'')}</article>`}).join('')}</div>`}
function rStats(){
  const ms=STSEL==='all'?S.matches:S.matches.filter(m=>m.id===STSEL),a=agg(ms),pmOf=o=>2*(o.rw+o.sw)-(o.rn+o.sn),ptab=pTable(ms);
  const sel=`<label style="max-width:360px">Zakres<select id="stsel"><option value="all">Wszystkie mecze</option>${S.matches.map(m=>`<option value="${esc(m.id)}"${m.id===STSEL?' selected':''}>${esc(m.opp)} · ${esc(m.date)}</option>`).join('')}</select></label>`;
  if(!a.n){$('#sbody').innerHTML=`<h2>Statystyki</h2>${sel}${ptab?'<div style="margin-top:16px">'+ptab+'</div>':''}<p class="mut" style="margin-top:14px">Brak danych. Nagrajcie mecz albo sparing w zakładce <a href="#mecz">Mecze</a>, a tu zobaczycie, w którym ustawieniu tracicie najwięcej punktów.</p>`;return}
  const rs=GAME.filter(r=>a.R[r].rn+a.R[r].sn>0),worst=rs.reduce((p,r)=>pmOf(a.R[r])<pmOf(a.R[p])?r:p,rs[0]),best=rs.reduce((p,r)=>pmOf(a.R[r])>pmOf(a.R[p])?r:p,rs[0]);
  const T=Object.values(a.R).reduce((s,o)=>({rn:s.rn+o.rn,rw:s.rw+o.rw,sn:s.sn+o.sn,sw:s.sw+o.sw}),{rn:0,rw:0,sn:0,sw:0});
  const sg=v=>(v>0?'+':v<0?'−':'')+Math.abs(v);
  const reasons=(o,c)=>{const e=Object.entries(o).sort((x,y)=>(x[0]==='Brak informacji')-(y[0]==='Brak informacji')||y[1]-x[1]),mx=Math.max(1,...e.map(x=>x[1]));return e.length?e.map(([k,v])=>bar(esc(k),v/mx*100,v,k==='Brak informacji'?'na':c)).join(''):'<p class="mut">Brak punktów w tym zakresie.</p>'};
  $('#sbody').innerHTML=`<h2>${worst===best?`Bilans ustawień: R${worst} (${sg(pmOf(a.R[worst]))})`:`Najsłabsze ustawienie: R${worst} (${sg(pmOf(a.R[worst]))}), najlepsze: R${best} (${sg(pmOf(a.R[best]))})`}</h2>
   ${sel}
   <div class="figs"><div class="fg"><span class="mut">Side-out</span><b>${pct(T.rw,T.rn)}%</b><span class="mut">${T.rw}/${T.rn} przy przyjęciu</span></div><div class="fg"><span class="mut">Break</span><b>${pct(T.sw,T.sn)}%</b><span class="mut">${T.sw}/${T.sn} przy zagrywce</span></div><div class="fg"><span class="mut">Akcje</span><b>${a.n}</b><span class="mut">${ms.length} ${ms.length===1?'mecz':'mecze/ów'}</span></div></div>
   ${ptab}
   <div class="g2"><div><h3>Każde ustawienie</h3>
     ${GAME.map(r=>{const o=a.R[r],pm=pmOf(o);return`<div class="rrow"><b class="rl">R${r}</b><div>${bar('Side-out',pct(o.rw,o.rn),pct(o.rw,o.rn)+'% ('+o.rw+'/'+o.rn+')','so')}${bar('Break',pct(o.sw,o.sn),pct(o.sw,o.sn)+'% ('+o.sw+'/'+o.sn+')','br')}</div><b class="pm ${pm>0?'good':pm<0?'bad':''}">${sg(pm)}</b></div>`}).join('')}</div>
   <div><h3>Przyjęcie a punkt</h3>
     ${[...QS,['?','Brak informacji']].map(([k,n])=>{const q=a.Qa[k]||{n:0,w:0};if(k==='?'&&!q.n)return'';return bar(k==='?'?n:`${k} ${n}`,pct(q.w,q.n),q.n?pct(q.w,q.n)+'% ('+q.w+'/'+q.n+')':'brak',k==='?'?'na':'so')}).join('')}
     <h3 style="margin-top:22px">Skąd nasze punkty</h3>${reasons(a.W,'so')}<h3 style="margin-top:22px">Skąd punkty rywala</h3>${reasons(a.L,'br')}</div></div>`;
}

/* ---------- kalendarz ---------- */
const byDate=(a,b)=>(a.date+(a.time||'')).localeCompare(b.date+(b.time||''));
function rCal(){
  const t=today(),ev=[...S.events].filter(e=>e.date).sort(byDate),up=ev.filter(e=>e.date>=t),past=ev.filter(e=>e.date<t).reverse();
  const row=e=>{const d=pd(e.date),att=e.att||{},ys=S.players.filter(p=>att[p.id]==='tak'),ns=S.players.filter(p=>att[p.id]==='nie'),no=S.players.length-ys.length-ns.length,mine=att[ME],id=esc(e.id);
    return`<li class="ev t-${esc(e.type)}"><div class="when"><b>${d.getDate()}</b><span>${MON[d.getMonth()]} · ${WD[d.getDay()]}</span>${e.time?`<span class="tm">${esc(e.time)}</span>`:''}</div>
    <div><span class="pill">${esc(TYPE[e.type]||'Inne')}</span><h3>${esc(e.title)}</h3>${e.place?`<p class="mut">${esc(e.place)}</p>`:''}${e.note?`<p>${esc(e.note)}</p>`:''}
    <div class="att">${ME&&ME!=='trener'?`<button class="chip${mine==='tak'?' on':''}" data-act="att" data-id="${id}" data-v="tak">Będę</button><button class="chip${mine==='nie'?' on no':''}" data-act="att" data-id="${id}" data-v="nie">Nie będę</button>`:''}
    <details><summary>Będzie ${ys.length} · Nie ${ns.length} · Bez odpowiedzi ${Math.max(0,no)}</summary><p>Będą: ${ys.map(p=>esc(p.name)).join(', ')||'—'}</p><p>Nie będzie: ${ns.map(p=>esc(p.name)).join(', ')||'—'}</p></details></div></div>
    <button class="x" data-act="del" data-col="events" data-id="${id}">Usuń</button></li>`};
  $('#plusc').setAttribute('aria-expanded',NEWE);
  $('#cbody').innerHTML=`${NEWE?`<form class="form" id="evf"><label>Rodzaj<select name="type"><option value="trening">Trening</option><option value="mecz">Mecz</option><option value="womy">WOMY</option><option value="inne">Inne</option></select></label>
    <label>Nazwa<input name="title" required placeholder="np. WOMY – półfinał"></label><label>Data<input type="date" name="date" required value="${t}"></label><label>Godzina<input type="time" name="time"></label>
    <label>Miejsce<input name="place" placeholder="hala, adres"></label><label>Uwagi<input name="note" placeholder="zbiórka 30 min wcześniej"></label><button>Dodaj</button><button type="button" class="x" data-act="newe">Anuluj</button></form>`:''}
    ${up.length?`<ul class="list">${up.map(row).join('')}</ul>`:'<p class="mut">Brak nadchodzących wydarzeń. Kliknij <b>+</b> w prawym górnym rogu, żeby dodać trening albo mecz.</p>'}
    ${past.length?`<details style="margin-top:16px"><summary>Minione (${past.length})</summary><ul class="list">${past.map(row).join('')}</ul></details>`:''}`;
}

/* ---------- rywale ---------- */
const RF=[['serve','Zagrywka'],['recv','Przyjęcie i obrona'],['att','Atak i kluczowi zawodnicy'],['plan','Nasz plan na nich']];
function rRivals(){
  const rv=[...S.rivals].sort((a,b)=>String(a.name).localeCompare(String(b.name),'pl'));
  $('#plusr').setAttribute('aria-expanded',NEWR);
  $('#rbody').innerHTML=`${NEWR?`<form class="form" id="rvf"><label>Nowa drużyna<input name="name" required placeholder="np. SP 45 Mokotów"></label><button>Dodaj rywala</button><button type="button" class="x" data-act="newr">Anuluj</button></form>`:''}
   ${rv.length?`<div class="cards">${rv.map(r=>`<article class="card"><header><h3>${esc(r.name)}</h3><button class="x" data-act="del" data-col="rivals" data-id="${esc(r.id)}">Usuń</button></header>
   ${RF.map(([f,t])=>`<label>${t}<textarea data-col="rivals" data-id="${esc(r.id)}" data-f="${f}" placeholder="${f==='plan'?'np. zagrywać na nr 7, blok na lewym skrzydle':''}">${esc(r[f])}</textarea></label>`).join('')}</article>`).join('')}</div>`:'<p class="mut">Kliknij <b>+</b> w prawym górnym rogu, żeby dodać drużynę, z którą gracie na WOMY.</p>'}`;
}


/* ---------- highlights ---------- */
const HK=['Atak','Blok','Zagrywka','Przyjęcie','Obrona','Rozegranie','Cała akcja','Inne'];
const HLIM=32*1048576,HLOC=300*1048576;
let NEWH=false,HMODE='file',HF='',HBUSY=false,hLast='',AS=null,ASTATE='wait';
const objURL={};
const IDB={d:null,open(){return this.d??=new Promise((ok,no)=>{const r=indexedDB.open('womy-filmy',1);r.onupgradeneeded=()=>r.result.createObjectStore('v');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})},
  async tx(m,fn){const d=await this.open();return new Promise((ok,no)=>{const t=d.transaction('v',m),q=fn(t.objectStore('v'));t.oncomplete=()=>ok(q&&q.result);t.onerror=()=>no(t.error);t.onabort=()=>no(t.error)})},
  put(k,b){return this.tx('readwrite',s=>s.put(b,k))},get(k){return this.tx('readonly',s=>s.get(k))},del(k){return this.tx('readwrite',s=>s.delete(k))}};
const assetsP=(async()=>{await 0;if(window.claude&&claude.use){try{AS=await claude.use('assets')}catch(e){AS=null}}
  await ready;ASTATE=AS?'cloud':DB?'none':'local';hNote();return AS})();
const mb=n=>n<104858?'0,1':(n/1048576).toFixed(n<10485760?1:0).replace('.',',');
const mLabel=m=>{const d=m.date?pd(m.date):null;return'vs '+(m.opp||'rywal')+(d&&!isNaN(d)?' · '+d.getDate()+' '+MON[d.getMonth()]:'')};
const VT={mp4:'video/mp4',m4v:'video/x-m4v',mov:'video/quicktime',webm:'video/webm',ogv:'video/ogg','3gp':'video/3gpp',mkv:'video/x-matroska',avi:'video/x-msvideo'};
const vType=f=>f.type||VT[(String(f.name).split('.').pop()||'').toLowerCase()]||'';
const NOTE={wait:'Sprawdzam, gdzie zapisać film…',cloud:'Film zobaczy cała drużyna. Limit: 32 MB na film (ok. 20–40 s z telefonu). Dłuższy film dodaj jako link.',
  local:'Film zapisze się tylko na tym urządzeniu. Żeby zobaczyła go cała drużyna, dodaj link (YouTube, Google Drive).',
  none:'Na tym koncie nie da się wgrywać plików. Dodaj link do filmu (YouTube, Google Drive).'};
function hNote(){const n=$('#hnote');if(!n)return;n.textContent=HMODE==='link'?'Link musi zaczynać się od https://. Film otworzy się w nowej karcie.':NOTE[ASTATE];
  const fb=$('#hf [data-m=file]');if(fb){fb.disabled=ASTATE==='none';if(ASTATE==='none'&&HMODE==='file')setHMode('link')}}
function setHMode(m){HMODE=m;const f=$('#hf');if(!f)return;
  f.querySelectorAll('[data-act=hmode]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===m));
  f.querySelector('.hfrow').hidden=m!=='file';f.querySelector('.hlink').hidden=m!=='link';f.querySelector('input[name=link]').required=m==='link';
  if(!HBUSY)$('#hsub').textContent=m==='link'?'Dodaj link':'Wgraj film';hNote()}
function setBusy(v){HBUSY=v;const b=$('#hsub');if(b){b.disabled=v;b.textContent=v?'Wysyłanie filmu…':HMODE==='link'?'Dodaj link':'Wgraj film'}}
function rHigh(force){
  $('#plush').setAttribute('aria-expanded',NEWH);$('#plush').setAttribute('aria-label',NEWH?'Zamknij dodawanie filmu':'Dodaj film');
  const hf=$('#hform');
  if(force||hf.dataset.k!==String(NEWH)){hf.dataset.k=String(NEWH);
    const pp=[...S.players].sort(sortP),me=pl(ME)?ME:'';
    const ms=[...S.matches].sort((a,b)=>(b.id===AM)-(a.id===AM)||String(b.date||'').localeCompare(String(a.date||''))||(b.at||0)-(a.at||0));
    hf.innerHTML=NEWH?`<form class="form hform" id="hf">
      <div class="seg hmode" role="group" aria-label="Rodzaj filmu"><button type="button" data-act="hmode" data-m="file" aria-pressed="true">Plik wideo</button><button type="button" data-act="hmode" data-m="link" aria-pressed="false">Link</button></div>
      <div class="hfrow"><label class="filebtn">Wybierz film<input type="file" accept="video/*" id="hfile"></label><span class="mut hfn" id="hfn">Nie wybrano pliku</span></div>
      <label class="hlink" hidden>Link do filmu<input name="link" type="url" inputmode="url" placeholder="https://youtu.be/…"></label>
      <label>Tytuł<input name="title" maxlength="80" placeholder="np. As w 3. secie"></label>
      <label>Zawodnik<select name="player"><option value="">Cała drużyna</option>${pp.map(p=>`<option value="${esc(p.id)}"${p.id===me?' selected':''}>${esc(pShort(p.id))}</option>`).join('')}</select></label>
      <label>Akcja<select name="kind">${HK.map(k=>`<option>${k}</option>`).join('')}</select></label>
      <label>Mecz<select name="match"><option value="">Bez meczu</option>${ms.map(m=>`<option value="${esc(m.id)}"${m.id===AM?' selected':''}>${esc(mLabel(m))}</option>`).join('')}</select></label>
      <button id="hsub">Wgraj film</button><button type="button" class="x" data-act="newh">Anuluj</button>
      <p class="mut hnote" id="hnote"></p></form>`:'';
    if(NEWH){setHMode(ASTATE==='none'?'link':HMODE);setBusy(HBUSY)}}
  const all=[...S.clips].sort((a,b)=>(b.at||0)-(a.at||0));
  const who=[...new Set(all.map(c=>c.player||''))].filter(id=>!id||pl(id)).sort((a,b)=>!a?1:!b?-1:sortP(pl(a),pl(b)));
  if(HF&&!who.includes(HF))HF='';
  const cl=all.filter(c=>!HF||HF==='_'&&!c.player||(c.player||'')===HF);
  const chip=(v,t,n)=>`<button class="chip${HF===v?' on':''}" data-act="hfil" data-p="${esc(v)}" aria-pressed="${HF===v}">${esc(t)} <span class="mut">${n}</span></button>`;
  const card=c=>{const own=!c.by||ME==='trener'||ME&&ME===c.by,m=S.matches.find(x=>x.id===c.match),d=new Date(c.at||0);
    let media;
    if(c.src==='asset'&&c.aid){const u=typeof c.url==='string'&&c.url.startsWith('/_blob/')?c.url:'/_blob/'+c.aid;media=`<video controls playsinline preload="metadata" src="${esc(u)}"></video>`}
    else if(c.src==='local'&&c.lid)media=`<video controls playsinline preload="metadata" data-lid="${esc(c.lid)}"></video><span class="hmiss">Ten film jest zapisany tylko na urządzeniu, z którego go wgrano.</span>`;
    else if(c.src==='link'&&/^https:\/\//i.test(c.url||'')){let h='';try{h=new URL(c.url).hostname.replace(/^www\./,'')}catch(e){}
      media=`<a class="hlinkbox" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 48 48" width="52" height="52" aria-hidden="true"><circle cx="24" cy="24" r="22" fill="rgb(255 255 255/.16)"/><path d="M19 15l15 9-15 9z" fill="#fff"/></svg><span>Otwórz film</span><small>${esc(h)}</small></a>`}
    else media='<span class="hmiss" style="display:block">Brak filmu</span>';
    return`<article class="card hcard"><div class="hmedia">${media}</div><div class="hbody">
      <div class="hmeta">${c.kind?`<span class="htag">${esc(c.kind)}</span>`:''}${m?`<span>${esc(mLabel(m))}</span>`:''}</div>
      <h3>${esc(c.title||'Film')}</h3>
      <div class="hmeta"><b>${c.player?esc(pShort(c.player)):'Cała drużyna'}</b>${c.src==='local'?'<span>· tylko na tym urządzeniu</span>':''}</div>
      <div class="hfoot"><span>Dodał(a): ${c.by==='trener'?'Trener':c.by?esc(pShort(c.by)):'—'} · ${d.getDate()} ${MON[d.getMonth()]}</span>${own?`<button class="x" data-act="hdel" data-id="${esc(c.id)}" data-confirm="Na pewno?">Usuń</button>`:''}</div></div></article>`};
  const L=$('#hlist');
  if(!L.firstElementChild)L.innerHTML='<div id="hfilt"></div><div class="cards hcards" id="hgrid"></div>';
  const top=!all.length?'<p class="mut">Kliknij <b>+</b> w prawym górnym rogu, żeby wgrać pierwszy film z meczu: as, blok, najlepsza akcja.</p>':who.length>1?`<div class="seg hfilt" role="group" aria-label="Filtruj po zawodniku">${chip('','Wszystkie',all.length)}${who.map(id=>id?chip(id,pShort(id),all.filter(c=>c.player===id).length):chip('_','Cała drużyna',all.filter(c=>!c.player).length)).join('')}</div>`:'';
  if(top!==hLast){hLast=top;$('#hfilt').innerHTML=top}
  /* karty z kluczem: niezmieniona karta (np. z grającym filmem) zostaje w miejscu */
  const g=$('#hgrid'),old=new Map([...g.children].map(e=>[e.dataset.key,e]));let prev=null;
  for(const c of cl){const h=card(c);let e=old.get(c.id);
    if(!e||force||HTM.get(e)!==h){const t=document.createElement('template');t.innerHTML=h;const n=t.content.firstElementChild;n.dataset.key=c.id;HTM.set(n,h);if(e)e.replaceWith(n);e=n}
    old.delete(c.id);const want=prev?prev.nextElementSibling:g.firstElementChild;if(want!==e)g.insertBefore(e,want);prev=e}
  old.forEach(e=>e.remove());hydrate()
}
const HTM=new WeakMap();
async function hydrate(){for(const v of document.querySelectorAll('#hlist video[data-lid]')){const id=v.dataset.lid;if(v.src)continue;
  if(!(id in objURL)){try{const b=await IDB.get(id);objURL[id]=b?URL.createObjectURL(b):''}catch(e){objURL[id]=''}}
  if(objURL[id])v.src=objURL[id];else v.parentElement.classList.add('miss')}}
async function upClip(f){if(HBUSY)return;
  const row={title:String(f.get('title')||'').trim().slice(0,80),player:f.get('player')||'',kind:f.get('kind')||'',match:f.get('match')||'',by:ME||'',at:Date.now()};
  if(HMODE==='link'){const u=String(f.get('link')||'').trim();if(!/^https:\/\/\S+$/i.test(u))return toast('Wklej link zaczynający się od https://');
    row.src='link';row.url=u.slice(0,500);row.title||='Film';NEWH=false;HF='';await put('clips',uid(),row);toast('Dodano link do Highlights.');rHigh(true);return}
  const file=$('#hfile')?.files?.[0];if(!file)return toast('Wybierz film z telefonu lub komputera.');
  const ty=vType(file);if(!ty.startsWith('video/'))return toast('To nie jest plik wideo.');
  setBusy(true);
  try{await assetsP;
    if(ASTATE==='none')return toast(NOTE.none);
    const lim=ASTATE==='cloud'?HLIM:HLOC;
    if(file.size>lim)return toast('Film ma '+mb(file.size)+' MB, a limit to '+Math.round(lim/1048576)+' MB. Skróć go w telefonie albo dodaj jako link.');
    if(ASTATE==='cloud'){const r=await AS.upload(file.type?file:new File([file],file.name,{type:ty}));row.src='asset';row.aid=String(r.id);if(typeof r.url==='string')row.url=r.url}
    else{const id=uid();await IDB.put(id,file);row.src='local';row.lid=id}
    row.size=file.size;row.title||=String(file.name).replace(/\.[^.]+$/,'').slice(0,80)||'Film';
    NEWH=false;HF='';await put('clips',uid(),row);toast('Film dodany do Highlights.');rHigh(true)}
  catch(e){toast(e&&e.code==='unsupported_type'?String(e.message||'Ten typ pliku nie jest obsługiwany.'):e&&e.code==='quota_exceeded'?'Brak miejsca na filmy. Usuńcie starsze nagrania.':'Nie udało się wgrać filmu. Spróbuj ponownie.')}
  finally{setBusy(false)}}
async function delClip(id){const c=getDoc('clips',id);if(!c)return;
  if(c.src==='asset'&&c.aid){await assetsP;if(AS){try{await AS.delete(c.aid)}catch(e){if(!(e&&e.code==='not_found'))return toast('Nie udało się usunąć filmu. Może go usunąć tylko osoba, która go wgrała, albo właściciel strony.')}}}
  if(c.src==='local'&&c.lid){try{await IDB.del(c.lid)}catch(e){}if(objURL[c.lid])URL.revokeObjectURL(objURL[c.lid]);delete objURL[c.lid]}
  del('clips',id);toast('Usunięto film.')}

/* ---------- skład ---------- */
const POS=['Rozgrywający','Atakujący','Przyjmujący','Środkowy','Libero','Uniwersalny'];
const posOf=p=>Array.isArray(p?.pos)?p.pos:(p?.pos?[p.pos]:[]);
const SLOTPOS={S:'Rozgrywający',OPP:'Atakujący',OH1:'Przyjmujący',OH2:'Przyjmujący',MB1:'Środkowy',MB2:'Środkowy',L:'Libero'};
function autoFill(players){const lu=plain(S.cfg.lineup),used=new Set(SL.map(s=>lu[s]).filter(id=>id&&players.some(p=>p.id===id))),added=[];
  const pool=[...players].sort((a,b)=>posOf(a).length-posOf(b).length||sortP(a,b));
  for(const s of SL){if(lu[s]&&players.some(p=>p.id===lu[s]))continue;
    const c=pool.find(p=>!used.has(p.id)&&posOf(p).includes(SLOTPOS[s]));if(c){lu[s]=c.id;used.add(c.id);added.push([s,c])}}
  if(added.length){put('cfg','lineup',lu);toast('Dodano do pierwszego składu: '+added.map(([s,c])=>(String(c.num??'').trim()?'#'+String(c.num).trim()+' ':'')+c.name+' ('+RN[s]+')').join(', '))}}
const posChecks=(name,sel,extra)=>`<span class="pchks">${POS.map(x=>`<label class="pchk"><input type="checkbox" name="${name}" value="${x}"${sel.includes(x)?' checked':''}${extra||''}><span>${x}</span></label>`).join('')}</span>`;
const sortP=(a,b)=>(parseInt(a.num)||999)-(parseInt(b.num)||999)||String(a.name).localeCompare(String(b.name),'pl');
function rSquad(){
  const pp=[...S.players].sort(sortP),lu=S.cfg.lineup||{};
  const o1=(p,v)=>`<option value="${esc(p.id)}"${p.id===v?' selected':''}>${esc((p.num?'#'+p.num+' ':'')+p.name)}${posOf(p).length?' · '+esc(posOf(p).join(', ')):''}</option>`;
  const popt=(v,s)=>{const m=pp.filter(p=>posOf(p).includes(SLOTPOS[s])),o=pp.filter(p=>!posOf(p).includes(SLOTPOS[s]));
    return'<option value="">— rola —</option>'+(m.length?`<optgroup label="${esc(SLOTPOS[s])}">${m.map(p=>o1(p,v)).join('')}</optgroup>`:'')+(o.length?`<optgroup label="${m.length?'Pozostali':'Zawodnicy'}">${o.map(p=>o1(p,v)).join('')}</optgroup>`:'')};
  $('#kbody').innerHTML=`<label style="max-width:420px;margin-top:12px">Nazwa drużyny<input data-col="cfg" data-id="team" data-f="name" value="${esc(S.cfg.team?.name)}" placeholder="np. SP 12 Warszawa"></label>
   <div class="g2"><div><div class="vhead"><h3>Ustawienie wyjściowe (R1)</h3><button class="pencil" data-act="editl" aria-pressed="${EDITL}" aria-label="${EDITL?'Zatwierdź ustawienie wyjściowe':'Edytuj ustawienie wyjściowe'}" title="${EDITL?'Zatwierdź zmiany':'Edytuj ustawienie wyjściowe'}">${EDITL?'<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>':'<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>'}</button></div>
     ${EDITL?SL.map(s=>`<label style="margin-top:8px">${RN[s]}<select data-lineup="${s}">${popt(lu[s],s)}</select></label>`).join(''):`<ul class="list">${SL.map(s=>{const p=pl(lu[s]);return`<li class="lread"><span class="mut">${RN[s]}</span>${p?`<b>${esc(pName(p.id))}</b>`:'<span class="mut">nie przypisano</span>'}</li>`}).join('')}</ul>`}</div>
   <div><div class="vhead"><h3>Zawodnicy (${pp.length})</h3><button class="plus sm" id="plusp" data-act="newp" aria-expanded="${NEWP}" aria-label="${NEWP?'Zamknij dodawanie zawodnika':'Dodaj zawodnika'}" title="${NEWP?'Zamknij':'Dodaj zawodnika'}">+</button></div>
     ${NEWP?`<form class="form" id="pf"><label>Nr<input name="num" inputmode="numeric"></label><label>Imię i nazwisko<input name="name" required></label><div class="pform"><span class="plab">Pozycje</span>${posChecks('pos',[])}</div><button>Dodaj zawodnika</button><button type="button" class="x" data-act="newp">Zamknij</button></form>`:''}
     <ul class="list">${pp.map(p=>EDITID===p.id?`<li class="prow"><input class="pnum" data-col="players" data-id="${esc(p.id)}" data-f="num" value="${esc(p.num)}" aria-label="Numer"><input data-col="players" data-id="${esc(p.id)}" data-f="name" class="pnm" value="${esc(p.name)}" aria-label="Imię i nazwisko">
     <span class="ppos" role="group" aria-label="Pozycje">${posChecks('pos-'+esc(p.id),posOf(p),` data-posid="${esc(p.id)}"`)}</span><button class="x pdel" data-act="del" data-col="players" data-id="${esc(p.id)}">Usuń</button><button class="pencil pok" data-act="editone" data-id="${esc(p.id)}" aria-pressed="true" aria-label="Zatwierdź zmiany: ${esc(pName(p.id))}" title="Zatwierdź zmiany"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button></li>`:`<li class="pread"><span class="pnr">${esc(String(p.num??'').trim()||'–')}</span><span class="pnm2"><b>${esc(p.name)}</b><span class="mut">${esc(posOf(p).join(' · '))}</span></span><button class="pencil" data-act="editone" data-id="${esc(p.id)}" aria-pressed="false" aria-label="Edytuj: ${esc(pName(p.id))}" title="Edytuj zawodnika"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg></button></li>`).join('')||'<li class="mut">Jeszcze nikogo. Kliknij <b>+</b> obok nagłówka, żeby dodać zawodników.</li>'}</ul></div></div>
   <div class="backup"><h3>Kopia zapasowa i przenoszenie danych</h3>
     <p class="mut">Pobierz plik z całą drużyną (skład, kalendarz, mecze, rywale, lista filmów bez samych nagrań) i wyślij go innym, np. na grupie. Po wczytaniu pliku ich strona będzie miała te same dane. Wpisy o tych samych nazwach zostaną nadpisane.</p>
     <div class="seg"><button data-act="export">Pobierz kopię (.json)</button><button data-act="copyjson">Kopiuj dane</button><label class="filebtn">Wczytaj kopię<input type="file" accept=".json,application/json" id="impfile"></label></div></div>`;
}

/* ---------- nagłówek, nawigacja, render ---------- */
function rHeader(){
  $('#teamName').textContent=S.cfg.team?.name||'Nasza drużyna';
  const up=S.events.filter(e=>e.date&&e.date>=today()).sort(byDate),nx=up.find(e=>e.type==='womy'||e.type==='mecz')||up[0];
  if(nx){const d=dd(nx.date),dt=pd(nx.date),ty=TYPE[nx.type]||'',ti=String(nx.title||''),lab=ti.toLowerCase().startsWith(ty.toLowerCase())?ti:ty+': '+ti;
    $('#next').innerHTML=`<span class="big">${d===0?'Dziś':d===1?'Jutro':'Za '+d+' dni'}</span><span>${esc(lab)}</span><span class="nd">${dt.getDate()} ${MON[dt.getMonth()]}${nx.time?' · '+esc(nx.time):''}</span>`}
  else $('#next').innerHTML='<span class="nd">Dodaj mecze w kalendarzu, a tu pojawi się odliczanie.</span>';
  const ms=$('#me');if(document.activeElement!==ms){ms.innerHTML='<option value="">— wybierz —</option>'+[...S.players].sort(sortP).map(p=>`<option value="${esc(p.id)}">${esc((p.num?'#'+p.num+' ':'')+p.name)}</option>`).join('')+'<option value="trener">Trener</option>';ms.value=ME;if(ms.value!==ME)ms.value=''}
}
const VIEWS={ustawienia:rCourt,mecz:rMatch,statystyki:rStats,highlights:rHigh,kalendarz:rCal,rywale:rRivals,sklad:rSquad};
let view='ustawienia',pend=false;
const render=()=>VIEWS[view]();
function go(){const h=location.hash.slice(1);view=VIEWS[h]?h:'ustawienia';
  document.querySelectorAll('.view').forEach(v=>v.hidden=v.id!=='v-'+view);
  document.querySelectorAll('#tabs a').forEach(a=>{const on=a.getAttribute('href')==='#'+view;a.setAttribute('aria-current',on?'page':'false');if(on)try{a.scrollIntoView({block:'nearest',inline:'center'})}catch(e){}});
  const ty=$('#tabs').offsetTop;if(scrollY>ty)scrollTo(0,ty);render()}
const typing=()=>{const a=document.activeElement;return a&&a.matches('input,textarea,select')&&$('#v-'+view).contains(a)};
const held=()=>typing()||view==='sklad'&&EDITID!==null;
function changed(){rHeader();if(held()){pend=true;return}render()}
let pdown=false;addEventListener('pointerdown',()=>{pdown=true},true);addEventListener('pointerup',()=>setTimeout(()=>{pdown=false},0),true);addEventListener('pointercancel',()=>{pdown=false},true);
document.addEventListener('focusout',()=>{if(pend)setTimeout(function f(){if(pdown)return setTimeout(f,50);if(held())return;pend=false;render()},0)});
addEventListener('hashchange',go);

function snapshot(){const data={};COLS.forEach(c=>{data[c]={};const v=S[c];(Array.isArray(v)?v:Object.values(v)).forEach(d=>{if(d&&d.id)data[c][d.id]=plain(d)})});
  return{app:'druzyna-siatkowka',version:1,exported:new Date().toISOString(),data}}
const ID=/^[A-Za-z0-9_-]{1,40}$/;
async function importData(o){if(!o||o.app!=='druzyna-siatkowka'||!o.data||typeof o.data!=='object')return toast('To nie jest plik kopii tej strony.');
  let n=0;for(const c of COLS){const g=o.data[c];if(!g||typeof g!=='object')continue;
    for(const [id,d] of Object.entries(g)){if(ID.test(id)&&d&&typeof d==='object'&&!Array.isArray(d)){await put(c,id,plain(d));n++}}}
  toast('Wczytano '+n+' wpisów.')}
const main=$('#main');
const ACT={
  rot:b=>{stopPlay();CR.r=+b.dataset.r;rCourt()},
  mode:b=>{stopPlay();CR.mode=b.dataset.m;rCourt()},
  rotnext:()=>{stopPlay();CR.r=nextRot(CR.r);rCourt()},
  play:()=>{stopPlay();const c=$('#court'),ph=$('#phase');
    const step=(m,txt,slow)=>{c.classList.toggle('slow',slow);CR.mode=m;rCourt();ph.textContent=txt;ph.classList.add('on')};
    step('przyjecie','1. Przyjęcie zagrywki',false);
    PLAYT=[setTimeout(()=>step('rozegranie','2. Rozgrywający wbiega do siatki',true),1800),
      setTimeout(()=>step('atak','3. Atakujący nabiegają do ataku',true),1800+2000+600),
      setTimeout(()=>step('gra','4. Powrót na swoje pozycje',true),1800+2000+600+2000+1400),
      setTimeout(stopPlay,1800+2000+600+2000+1400+2000+1200)]},
  lock:()=>{const v=!locked();S.cfg.courtlock={locked:v,id:'courtlock'};drawCourt();rCourt();put('cfg','courtlock',{locked:v})},
  rreset:()=>{const c=plain(S.cfg.receive);delete c['R'+CR.r];put('cfg','receive',c)},
  showrot:b=>{CR.r=+b.dataset.r;CR.mode='przyjecie'},
  q:b=>{Q=Q===b.dataset.q?'':b.dataset.q;rMatch()},
  point:b=>{const m=curMatch();if(!m)return;const M=plain(m);M.id=m.id;const st=M.sets[M.sets.length-1];st.ra=st.ra||[];const t=setState(st);
    st.ra.push({r:t.rot,s:t.srv?1:0,q:t.srv?'':Q,w:b.dataset.w==='1'?1:0,y:'',n:nextN(st)});Q='';QREC='';PEND=null;saveMatch(M)},
  qa:b=>{const k=b.dataset.k,v=b.dataset.v,au=AUTO[k+':'+v];if(k==='rec'){Q=RECQ[v]||'';QREC=b.dataset.s+':'+v}
    record({p:b.dataset.p,k,v,w:au?au[0]:null,y:au?au[1]:''})},
  qm:b=>{const d=b.dataset,w=d.w===''?null:+d.w;if(!d.k){record({w,y:d.y});return}
    PEND=PEND&&PEND.y===d.y?null:{w,k:d.k,v:d.v,y:d.y};rMatch()},
  qp:b=>{if(!PEND)return;const P=PEND;record({p:b.dataset.p,k:b.dataset.p?P.k:'',v:P.v,w:P.w,y:P.w===null?'':P.y})},
  qcancel:()=>{PEND=null;rMatch()},
  newm:()=>{NEWM=!NEWM;rMatch()},
  subt:()=>{SUB=SUB?null:{};rMatch()},
  subout:b=>{SUB={slot:b.dataset.s||''};if(!SUB.slot)SUB={};rMatch()},
  subin:b=>{const m=curMatch();if(!m||!SUB?.slot)return;const M=plain(m);M.id=m.id;M.lu=M.lu||plain(S.cfg.lineup);const st=M.sets[M.sets.length-1];st.sb=st.sb||[];
    const slot=SUB.slot,out=M.lu[slot]||'',inn=b.dataset.p;M.lu[slot]=inn;st.sb.push({n:nextN(st),slot,out,in:inn});SUB=null;SELP='';PEND=null;
    toast('Zmiana: '+pShort(inn)+' za '+(out?pShort(out):'—'));saveMatch(M)},
  editl:()=>{const a=document.activeElement;if(a&&a.blur)a.blur();EDITL=!EDITL;setTimeout(rSquad,0)},
  editone:b=>{const a=document.activeElement;if(a&&a.blur)a.blur();const id=b.dataset.id,was=EDITID;EDITID=EDITID===id?null:id;pend=false;setTimeout(()=>{rSquad();if(was)autoFill(S.players)},0)},
  newp:()=>{NEWP=!NEWP;rSquad();if(NEWP)$('#pf input[name=num]')?.focus()},
  newe:()=>{NEWE=!NEWE;rCal();if(NEWE)$('#evf input[name=title]')?.focus()},
  newr:()=>{NEWR=!NEWR;rRivals();if(NEWR)$('#rvf input[name=name]')?.focus()},
  newh:()=>{if(HBUSY)return;NEWH=!NEWH;rHigh()},
  hmode:b=>setHMode(b.dataset.m),
  hfil:b=>{HF=HF===b.dataset.p?'':b.dataset.p;rHigh()},
  hdel:b=>delClip(b.dataset.id),
  selp:b=>{SELP=SELP===b.dataset.p?'':b.dataset.p;rMatch()},
  ps:b=>{const m=curMatch();if(!m)return;const M=plain(m);M.id=m.id;const st=M.sets[M.sets.length-1];st.ra=st.ra||[];st.ps=st.ps||[];
    const n=nextN(st),k=b.dataset.k,v=b.dataset.v;st.ps.push({p:b.dataset.p,k,v,n});
    const t=setState(st);if(k==='rec'&&!t.srv)Q=RECQ[v]||'';
    const au=AUTO[k+':'+v];if(au){st.ra.push({r:t.rot,s:t.srv?1:0,q:t.srv?'':Q,w:au[0],y:au[1],n});Q='';toast((au[0]?'Punkt dla nas':'Punkt dla rywala')+': '+au[1])}
    else toast(pName(b.dataset.p)+': '+psLabel({k,v}));saveMatch(M)},
  why:b=>{const m=curMatch();if(!m)return;const M=plain(m);M.id=m.id;const l=M.sets.at(-1).ra.at(-1);if(!l)return;l.y=l.y===b.dataset.y?'':b.dataset.y;saveMatch(M)},
  undo:()=>{const m=curMatch();if(!m)return;const M=plain(m);M.id=m.id;const st=M.sets.at(-1),ra=st.ra||(st.ra=[]),ps=st.ps||(st.ps=[]),sb=st.sb||(st.sb=[]);
    const ln=Math.max(ra.length?ra.at(-1).n||0:-1,ps.length?ps.at(-1).n||0:-1,sb.length?sb.at(-1).n||0:-1);if(ln<0)return;
    if(sb.length&&(sb.at(-1).n||0)===ln){const x=sb.pop();M.lu=M.lu||plain(S.cfg.lineup);M.lu[x.slot]=x.out;toast('Cofnięto zmianę');saveMatch(M);return}
    if(ra.length&&(ra.at(-1).n||0)===ln)ra.pop();while(ps.length&&(ps.at(-1).n||0)===ln)ps.pop();saveMatch(M)},
  cancelm:()=>{const m=curMatch();if(!m)return;AM=null;LS.set('am',null);Q='';QREC='';PEND=null;SUB=null;SELP='';del('matches',m.id);rMatch();toast('Mecz anulowany. Nic z niego nie zostało zapisane.')},
  endm:()=>{const m=curMatch();if(!m)return;const M=plain(m);M.id=m.id;M.done=true;saveMatch(M);AM=null;LS.set('am',null);STSEL=m.id;location.hash='statystyki'},
  resume:b=>{AM=b.dataset.id;LS.set('am',AM);rMatch()},
  stview:b=>{STSEL=b.dataset.id;location.hash='statystyki'},
  att:b=>{if(!ME)return toast('Najpierw wybierz u góry, kim jesteś.');upd('events',b.dataset.id,{att:{[ME]:b.dataset.v}})},
  export:async()=>{const txt=JSON.stringify(snapshot(),null,1),fn='druzyna-'+today()+'.json';
    if(window.claude&&claude.use){let dl=null;try{dl=await claude.use('downloads')}catch(e){}
      if(dl){try{await dl.save({filename:fn,data:txt});toast('Kopia zapisana.')}catch(e){toast(e&&e.code==='declined'?'Anulowano zapis.':'Nie udało się zapisać pliku. Użyj przycisku Kopiuj dane.')}return}}
    try{const blob=new Blob([txt],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=fn;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000)}catch(e){toast('Pobieranie zablokowane. Użyj przycisku Kopiuj dane.')}},
  copyjson:async()=>{try{await navigator.clipboard.writeText(JSON.stringify(snapshot()));toast('Skopiowano dane do schowka.')}catch(e){toast('Nie udało się skopiować.')}},
  del:b=>{if(b.dataset.col==='players'&&EDITID===b.dataset.id){EDITID=null;pend=false;setTimeout(rSquad,0)}if(b.dataset.col==='players'&&ME===b.dataset.id){ME='';LS.set('me','')}del(b.dataset.col,b.dataset.id)}
};
main.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(!b)return;
  if((b.dataset.act==='del'||b.dataset.confirm)&&!b.dataset.armed){e.preventDefault();b.dataset.armed=1;const o=b.textContent;b.textContent=b.dataset.confirm||'Na pewno?';setTimeout(()=>{if(b.isConnected){delete b.dataset.armed;b.textContent=o}},3000);return}
  ACT[b.dataset.act]?.(b,e)});
const FORMS={
  mf:f=>{NEWM=false;SUB=null;const id=uid(),M={lu:plain(S.cfg.lineup),opp:f.get('opp').trim(),date:f.get('date')||today(),at:Date.now(),done:false,sets:[{r0:+f.get('r0'),s0:+f.get('s0'),ra:[]}]};AM=id;LS.set('am',id);put('matches',id,M)},
  nsf:f=>{const m=curMatch();if(!m)return;const M=plain(m);M.id=m.id;M.sets.push({r0:+f.get('r0'),s0:+f.get('s0'),ra:[]});Q='';saveMatch(M)},
  evf:f=>{NEWE=false;put('events',uid(),{type:f.get('type'),title:f.get('title').trim(),date:f.get('date'),time:f.get('time')||'',place:f.get('place').trim(),note:f.get('note').trim(),att:{}})},
  hf:f=>{upClip(f)},
  rvf:f=>{NEWR=false;put('rivals',uid(),{name:f.get('name').trim(),serve:'',recv:'',att:'',plan:''})},
  pf:f=>{setTimeout(()=>$('#pf input[name=num]')?.focus(),60);const np={id:uid(),num:f.get('num').trim(),name:f.get('name').trim(),pos:f.getAll('pos')};put('players',np.id,{num:np.num,name:np.name,pos:np.pos});autoFill([...S.players,np])}
};
main.addEventListener('toggle',e=>{if(e.target.id==='moreps')MOREPS=e.target.open},true);
main.addEventListener('submit',e=>{e.preventDefault();const fn=FORMS[e.target.id];if(fn){fn(new FormData(e.target));document.activeElement?.blur?.()}});
main.addEventListener('change',e=>{const t=e.target;
  if(t.id==='stsel'){STSEL=t.value;rStats();return}
  if(t.id==='hfile'){const f=t.files&&t.files[0],n=$('#hfn');if(n)n.textContent=f?f.name+' · '+mb(f.size)+' MB'+(ASTATE==='cloud'&&f.size>HLIM?' (za duży, limit 32 MB)':''):'Nie wybrano pliku';return}
  if(t.id==='impfile'){const f=t.files&&t.files[0];if(!f)return;if(f.size>5e6)return toast('Plik jest za duży.');f.text().then(x=>{let o;try{o=JSON.parse(x)}catch(e){return toast('Nie da się odczytać pliku.')}importData(o)});t.value='';return}
  if(t.dataset.posid){const id=t.dataset.posid,cur=getDoc('players',id);if(!cur)return;const pos=[...main.querySelectorAll(`input[data-posid="${CSS.escape(id)}"]:checked`)].map(x=>x.value);
    const c=plain(cur);c.pos=pos;put('players',id,c);autoFill(S.players.map(p=>p.id===id?{...p,pos}:p));return}
  if(t.dataset.lineup){const c=plain(S.cfg.lineup);c[t.dataset.lineup]=t.value;put('cfg','lineup',c);return}
  if(t.dataset.f&&t.dataset.col){const c=plain(getDoc(t.dataset.col,t.dataset.id));c[t.dataset.f]=t.value;put(t.dataset.col,t.dataset.id,c)}});
$('#me').addEventListener('change',e=>{ME=e.target.value;LS.set('me',ME);render()});
rHeader();go();
}
