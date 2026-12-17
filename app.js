/* Investment Portfolio — DSE stocks plus fixed income (sukuk, sanchayapatra), read from your own
   Google Sheets in the browser with Google sign-in.
   Nothing is sent anywhere else: the sheet list, theme and last-synced numbers stay in this browser. */
(() => {
'use strict';

/* ---------------- sheet parsing (columns found by header name) ---------------- */
function num(v){
  if(v==null)return null;
  let s=String(v).replace(/[৳,\s\u00a0]/g,'');
  if(s===''||s==='-'||s==='—')return null;
  let neg=false;
  if(/^\(.*\)$/.test(s)){neg=true;s=s.slice(1,-1)}
  s=s.replace('%','');
  const n=parseFloat(s);
  return isNaN(n)?null:(neg?-n:n);
}
function hmap(row){const m={};(row||[]).forEach((h,i)=>{const k=String(h??'').trim().toLowerCase();if(k&&!(k in m))m[k]=i});return m}
function dayNum(s){const m=String(s??'').match(/(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);return m?Math.round(Date.UTC(+m[1],m[2]-1,+m[3])/864e5):null}
function parsePortfolio(values){
  if(!values||values.length<2)return null;
  const h=hmap(values[0]);
  if(h.stock==null)return null;
  const g=(r,k)=>h[k]==null?undefined:r[h[k]];
  const str=(r,k)=>String(g(r,k)??'').trim();
  const stocks=[];let totals=null;
  for(const r of values.slice(1)){
    const t=str(r,'stock'),role=str(r,'role');
    if(!t)continue;
    if(/^\d+$/.test(t)&&!role){totals=r;break}
    stocks.push({t,role:role||'Other',company:str(r,'company'),sector:str(r,'sector')||'Other',
      qty:num(g(r,'quantity'))||0,cost:num(g(r,'cost'))||0,w:num(g(r,'%market')),ideal:num(g(r,'ideal')),
      avg:num(g(r,'avg cost')),price:num(g(r,'price')),mv:num(g(r,'market value'))||0,
      ug:num(g(r,'unrealized gain'))||0,rg:num(g(r,'realized gain'))||0,div:num(g(r,'dividend'))||0,divp:num(g(r,'dividend %')),
      adjCost:num(g(r,'adjusted cost')),adj:num(g(r,'adjusted rate')),roi:num(g(r,'roi'))||0,roip:num(g(r,'roi %')),xirr:num(g(r,'xirr'))});
  }
  const held=stocks.filter(s=>s.qty>0),closed=stocks.filter(s=>s.qty<=0);
  const sum=(a,k)=>a.reduce((x,s)=>x+(s[k]||0),0);
  const T={mv:sum(held,'mv'),cost:sum(held,'cost'),ug:sum(stocks,'ug'),rg:sum(stocks,'rg'),div:sum(stocks,'div'),roi:sum(stocks,'roi'),roip:null,xirr:null};
  if(totals){const v=k=>num(g(totals,k));
    T.mv=v('market value')??T.mv;T.cost=v('cost')??T.cost;T.ug=v('unrealized gain')??T.ug;T.rg=v('realized gain')??T.rg;
    T.div=v('dividend')??T.div;T.roi=v('roi')??T.roi;T.roip=v('roi %');T.xirr=v('xirr')}
  T.base=T.roip?T.roi/(T.roip/100):(T.cost||0);
  if(T.roip==null&&T.base)T.roip=T.roi/T.base*100;
  stocks.forEach(s=>{s.base=s.roip?s.roi/(s.roip/100):s.cost;if(s.divp==null&&s.base)s.divp=s.div/s.base*100});
  held.forEach(s=>{if(s.w==null)s.w=T.mv?s.mv/T.mv*100:0});
  return {held,closed,T};
}
function parseStats(values){
  const m={};(values||[]).forEach(r=>{if(r&&r[0])m[String(r[0]).trim().toLowerCase()]=r[1]});
  const f=re=>{for(const k in m)if(re.test(k))return m[k]};
  return {netDeposit:num(f(/^net deposit/)),divTax:num(f(/^tax on divid/)),fees:num(f(/^fees?$/)),
    cagr:num(f(/cagr/)),years:num(f(/^years?$/)),since:f(/^investment date/)||null};
}
function parseRoi(values){
  if(!values||values.length<2)return[];
  const h=hmap(values[0]),di=h.date,ri=h['roi %'];
  if(di==null||ri==null)return[];
  return values.slice(1).map(r=>({d:dayNum(r[di]),v:num(r[ri])})).filter(p=>p.d!=null&&p.v!=null).sort((a,b)=>a.d-b.d);
}
function parseTx(values){
  if(!values||values.length<2)return[];
  const h=hmap(values[0]),g=(r,k)=>h[k]==null?undefined:r[h[k]];
  return values.slice(1).map(r=>{const d=dayNum(g(r,'record date'));return{d,cd:dayNum(g(r,'cashflow date'))??d,t:String(g(r,'stock')??'').trim(),type:String(g(r,'type')??'').trim(),
    qty:num(g(r,'quantity')),price:num(g(r,'price')),amt:num(g(r,'net amount')),gain:num(g(r,'gain'))}})
    .filter(x=>x.t&&x.d!=null).sort((a,b)=>b.d-a.d);
}
function merge(parts){
  const one=parts.length===1;
  const T={mv:0,cost:0,ug:0,rg:0,div:0,roi:0,base:0,roip:null,xirr:one?parts[0].pf.T.xirr:null};
  const held=new Map(),closed=new Map();
  const add=(m,s0,extra)=>{const s={...s0,...extra},e=m.get(s.t);if(!e){m.set(s.t,s);return}
    for(const k of['qty','cost','mv','ug','rg','div','roi','base','idealAmt'])e[k]=(e[k]||0)+(s[k]||0);
    e.adjCost=(e.adjCost??0)+(s.adjCost??0);e.xirr=null;e.multi=true};
  for(const p of parts){const P=p.pf;
    for(const k of['mv','cost','ug','rg','div','roi','base'])T[k]+=P.T[k]||0;
    P.held.forEach(s=>add(held,s,{idealAmt:(s.ideal||0)/100*P.T.mv}));
    P.closed.forEach(s=>add(closed,s,{}));
  }
  T.roip=T.base?T.roi/T.base*100:null;
  const fix=s=>{if(s.multi){s.avg=s.qty?s.cost/s.qty:s.avg;s.adj=s.qty&&s.adjCost?s.adjCost/s.qty:s.adj;s.roip=s.base?s.roi/s.base*100:null;s.divp=s.base?s.div/s.base*100:null}return s};
  const H=[...held.values()].map(fix),C=[...closed.values()].map(fix);
  if(!one)H.forEach(s=>{s.w=T.mv?s.mv/T.mv*100:0;s.ideal=T.mv?s.idealAmt/T.mv*100:null});
  const st={netDeposit:0,divTax:0,fees:0,cagr:one?parts[0].st.cagr:null,years:Math.max(0,...parts.map(p=>p.st.years||0))||null,since:one?parts[0].st.since:null};
  parts.forEach(p=>{for(const k of['netDeposit','divTax','fees'])st[k]+=p.st[k]||0});
  const tx=parts.flatMap(p=>p.tx.map(x=>({...x,color:p.color}))).sort((a,b)=>b.d-a.d);
  return {held:H,closed:C,T,st,tx,series:parts.filter(p=>p.roi.length).map(p=>({name:p.name,color:p.color,pts:p.roi}))};
}

/* ---------------- fixed income: Holdings + Transactions tabs ----------------
   Read unformatted: numbers come raw, dates as serial days, percents as fractions. */
const todayNum=()=>Math.floor((Date.now()-new Date().getTimezoneOffset()*6e4)/864e5);
function fdate(v){if(typeof v==='number')return Math.round(v)-25569;return dayNum(v)}
function fnum(v){return typeof v==='number'?v:num(v)}
function frate(v){if(typeof v==='number')return v<1?v*100:v;return num(v)}
function fkind(t){t=String(t||'').toLowerCase();return/buy|purchase|invest|deposit|install/.test(t)?'buy':/coupon|profit|interest|income/.test(t)?'coupon':/matur|encash|redeem|redemption|sell/.test(t)?'back':null}
// One fixed-income sheet per person: its holdings belong to the sheet's owner (a Holder column, if present, wins)
function parseFI(hv,tv,owner){
  if(!hv||hv.length<2)return null;
  const h=hmap(hv[0]),g=(r,k)=>h[k]==null?undefined:r[h[k]],s=(r,k)=>String(g(r,k)??'').trim();
  if(h.id==null)return null;
  const H=[];
  for(const r of hv.slice(1)){
    const id=s(r,'id'),type=s(r,'type');
    if(!id||!type)continue; // blank rows and the totals row (it has no Type)
    H.push({id,holder:s(r,'holder')||owner||'',type,name:s(r,'name')||id,inst:s(r,'institution')||s(r,'issuer')||s(r,'bank'),ref:s(r,'reference no')||s(r,'reference')||s(r,'ref no'),
      buy:fdate(g(r,'purchase date')),mat:fdate(g(r,'maturity date')),rate:frate(g(r,'rate %')??g(r,'rate'))});
  }
  const t=hmap((tv||[])[0]),tg=(r,k)=>t[k]==null?undefined:r[t[k]];
  const T=(tv||[]).slice(1).map(r=>{const gross=fnum(tg(r,'gross')),tax=fnum(tg(r,'tax'))||0,net=fnum(tg(r,'net')),type=String(tg(r,'type')??'').trim();
      return{d:fdate(tg(r,'date')),id:String(tg(r,'id')??'').trim(),type,kind:fkind(type),tax,net:gross!=null?gross-tax:net,note:String(tg(r,'notes')??'').trim()}})
    .filter(x=>x.d!=null&&x.id&&x.kind&&x.net!=null);
  return{H,T};
}
// Annual rate (in %) that makes the dated cash flows net to zero; same 365-day basis as Google Sheets' XIRR.
function xirr(flows){
  if(flows.length<2||!flows.some(f=>f.v>0)||!flows.some(f=>f.v<0))return null;
  const d0=Math.min(...flows.map(f=>f.d)),npv=r=>flows.reduce((a,f)=>a+f.v/Math.pow(1+r,(f.d-d0)/365),0);
  let lo=-0.99,hi=1,flo=npv(lo),fhi=npv(hi);
  while(flo*fhi>0&&hi<1e4){hi*=4;fhi=npv(hi)}
  if(!(flo*fhi<=0))return null;
  for(let i=0;i<300&&hi-lo>1e-12;i++){const m=(lo+hi)/2,fm=npv(m);if(fm===0)return m*100;if(flo*fm<0){hi=m}else{lo=m;flo=fm}}
  return(lo+hi)/2*100;
}
// holders: a Set of lower-cased holder names, or null for everyone
function fiModel(parts,holders,colorOf){
  const today=todayNum(),rows=[],all=[];
  for(const p of parts){
    const byId=new Map();
    p.H.forEach(x=>{if(holders&&!holders.has(x.holder.toLowerCase()))return;
      const r={...x,key:p.id+':'+x.id,color:colorOf(x.holder)||p.color,inv:0,cpn:0,tax:0,back:0,tx:[]};byId.set(x.id,r);rows.push(r)});
    p.T.forEach(t=>{const r=byId.get(t.id);if(!r)return;r.tx.push(t);r.tax+=t.tax||0;if(t.kind==='buy')r.inv+=t.net;else if(t.kind==='coupon')r.cpn+=t.net;else r.back+=t.net});
  }
  if(!rows.length)return null;
  const T={out:0,inv:0,cpn:0,tax:0,back:0,ret:0,xirr:null,byType:{}};
  rows.forEach(r=>{
    // Any Maturity or Encash row closes the holding, even when less comes back (early-encashment penalty);
    // the shortfall, or any extra paid with the principal, counts towards its return.
    const shut=r.tx.some(t=>t.kind==='back');
    r.out=shut?0:Math.max(0,r.inv-r.back);r.ret=r.cpn+(shut?r.back-r.inv:0);
    r.active=!shut&&(r.out>0.005||(!r.tx.length&&(r.mat==null||r.mat>=today)));
    r.incp=r.inv?r.cpn/r.inv*100:null;
    const f=r.tx.map(t=>({d:t.d,v:t.kind==='buy'?-t.net:t.net}));
    if(r.out>0.005)f.push({d:today,v:r.out}); // still held: counted at face value today
    r.xirr=r.active&&r.cpn<0.005?null:xirr(f);all.push(...f); // nothing paid yet (DPS, FDR): no return to show until it pays
    const bk=r.tx.filter(t=>t.kind==='back').map(t=>t.d);r.ended=r.active?null:bk.length?Math.max(...bk):r.mat;
    for(const k of['out','inv','cpn','tax','back','ret'])T[k]+=r[k];
    if(r.out>0.005)T.byType[r.type]=(T.byType[r.type]||0)+r.out;
  });
  T.xirr=xirr(all);T.incp=T.inv?T.ret/T.inv*100:null;
  const active=rows.filter(r=>r.active).sort((a,b)=>b.out-a.out),closed=rows.filter(r=>!r.active).sort((a,b)=>(b.ended||0)-(a.ended||0));
  const tx=rows.flatMap(r=>r.tx.map(t=>({...t,name:r.name,holder:r.holder,color:r.color}))).sort((a,b)=>b.d-a.d);
  return{active,closed,T,tx,today,holders:[...new Set(rows.map(r=>r.holder))]};
}

/* ---------------- app state ---------------- */
const CFG=window.DSE_CONFIG||{};
const SCOPE='https://www.googleapis.com/auth/spreadsheets.readonly';
const RANGES={pf:['Portfolio','A1:AZ80'],st:['Statistics','A1:B60'],roi:['ROI_History','A1:J6000'],tx:['Stock_Transaction','A1:P6000']};
const REQ=['Portfolio','Statistics'],OPT=['ROI_History','Stock_Transaction'];
const FRANGES=[['Holdings','A1:Z300'],['Transactions','A1:L5000']],FREQ=['Holdings','Transactions'];
const COLORS=[['Blue','#4A8BC9'],['Amber','#E3A24A'],['Teal','#2E8C82'],['Plum','#8A5AA8']];
const ROLEC={Core:'var(--core)',Growth:'var(--grow)',Tactical:'var(--tac)'};
const ASSETC=['var(--core)','var(--tac)','var(--grow)','var(--teal)','var(--plum)'];
const VIEWS=['overview','holdings','fixed','allocation','income','settings'];
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tk=(n,dp=0)=>n==null?'—':'৳'+Math.abs(n).toLocaleString('en-US',{minimumFractionDigits:dp,maximumFractionDigits:dp});
const stk=n=>n==null?'—':(n<0?'−':'+')+tk(n);
const pc=(n,dp=2)=>n==null?'—':(n<0?'−':n>0?'+':'')+Math.abs(n).toFixed(dp)+'%';
const cls=n=>n==null?'':n<0?'down':'up';
const dLabel=d=>new Date(d*864e5).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'2-digit',timeZone:'UTC'});
const mLabel=d=>d==null?'—':new Date(d*864e5).toLocaleDateString('en-GB',{month:'short',year:'numeric',timeZone:'UTC'});
const left=(d,today)=>{if(d==null)return'';if(d<today)return'matured';const m=Math.round((d-today)/30.44),y=Math.floor(m/12),mo=m%12;return m<1?'this month':'in '+[y?y+'y':'',mo?mo+'m':''].filter(Boolean).join(' ')};
const rateTxt=r=>r==null?'—':(+r).toFixed(2)+'%';
const when=t=>new Date(t).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
const store={get(k,f){try{const v=localStorage.getItem(k);return v==null?f:JSON.parse(v)}catch(e){return f}},
  set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}},del(k){try{localStorage.removeItem(k)}catch(e){}}};

const S={sheets:store.get('dse.sheets',[]),pick:store.get('dse.pick',null),view:'overview',range:store.get('dse.range','1Y'),
  filter:'All',sort:'mv',dir:-1,sel:null,divMode:'amt',data:{},menu:false,conn:null,edit:null,
  token:store.get('dse.token',null),authMsg:null,theme:store.get('dse.theme','auto'),mini:store.get('dse.mini',false)};
S.sheets.forEach(s=>{const c=store.get('dse.cache.'+s.id,null);if(c)S.data[s.id]={...c}});

/* ---------------- theme ---------------- */
const darkMq=matchMedia('(prefers-color-scheme: dark)');
function applyTheme(){
  const m=S.theme,root=document.documentElement;
  if(m==='light'||m==='dark')root.dataset.theme=m;else root.removeAttribute('data-theme');
  const dark=m==='dark'||(m==='auto'&&darkMq.matches);
  document.querySelector('meta[name=theme-color]').content=dark?'#0F1115':'#F4F3EF';
  const tc=$('themeCycle'),ico={light:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',dark:'<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',auto:'<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>'};
  if(tc){tc.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">'+ico[m]+'</svg>';tc.title='Theme: '+m[0].toUpperCase()+m.slice(1)+' (click to change)';tc.setAttribute('aria-label',tc.title)}
  document.querySelectorAll('.themeSeg').forEach(el=>{el.innerHTML=[['light','Light'],['dark','Dark'],['auto','Auto']].map(([k,l])=>'<button type="button" data-theme="'+k+'" aria-pressed="'+(S.theme===k)+'">'+l+'</button>').join('')});
}
darkMq.addEventListener?.('change',applyTheme);

/* ---------------- Google sign-in (token only lives in this browser) ---------------- */
let tc=null,after=null;
const clientId=()=>(CFG.googleClientId||'').trim()||store.get('dse.clientId','');
const gisReady=()=>!!(window.google&&google.accounts&&google.accounts.oauth2);
const hasToken=()=>!!(S.token&&S.token.exp>Date.now());
function initGis(){
  if(tc||!clientId()||!gisReady())return;
  tc=google.accounts.oauth2.initTokenClient({client_id:clientId(),scope:SCOPE,callback:onToken,
    error_callback:e=>{S.authMsg=e&&e.type==='popup_closed'?'Sign-in was closed before it finished.':'Google sign-in didn’t open. Allow pop-ups for this site and try again.';render()}});
}
window.dseGisLoaded=()=>{initGis();render()};
function signIn(next){
  if(!clientId()){location.hash='settings';return}
  initGis();
  if(!tc){S.authMsg='Google sign-in is still loading. Try again in a moment.';render();return}
  after=next||null;S.authMsg=null;
  tc.requestAccessToken({prompt:''});
}
function onToken(r){
  if(!r||r.error){S.authMsg='Google sign-in failed: '+((r&&(r.error_description||r.error))||'unknown error');render();return}
  if(!google.accounts.oauth2.hasGrantedAllScopes(r,SCOPE)){S.authMsg='Allow read access to your Google Sheets so the app can load your portfolio.';render();return}
  S.token={t:r.access_token,exp:Date.now()+((+r.expires_in||3600)-120)*1000};store.set('dse.token',S.token);
  const f=after;after=null;if(f)f();else syncAll();
}
function signOut(){
  if(S.token&&gisReady()){try{google.accounts.oauth2.revoke(S.token.t,()=>{})}catch(e){}}
  S.token=null;store.del('dse.token');
  S.sheets.forEach(s=>store.del('dse.cache.'+s.id));S.data={};render();
}

/* ---------------- Google Sheets API ---------------- */
async function gapi(path){
  if(!hasToken())throw{code:'auth'};
  let r;try{r=await fetch('https://sheets.googleapis.com/v4/'+path,{headers:{Authorization:'Bearer '+S.token.t}})}catch(e){throw{code:'net'}}
  if(r.status===401){S.token=null;store.del('dse.token');throw{code:'auth'}}
  let j={};try{j=await r.json()}catch(e){}
  if(!r.ok)throw{code:'http',status:r.status,msg:j.error&&j.error.message};
  return j;
}
async function meta(id){
  const j=await gapi('spreadsheets/'+encodeURIComponent(id)+'?fields=properties.title,sheets.properties.title');
  return{title:(j.properties&&j.properties.title)||'',tabs:(j.sheets||[]).map(x=>x.properties&&x.properties.title).filter(Boolean)};
}
async function loadSheet(s){
  const d=S.data[s.id]=S.data[s.id]||{};d.loading=true;d.err=null;render();
  if(kindOf(s)==='fi')return loadFI(s,d);
  try{
    const m=await meta(s.id),keys=Object.keys(RANGES).filter(k=>m.tabs.includes(RANGES[k][0]));
    if(!keys.includes('pf'))throw{code:'tabs'};
    const q=keys.map(k=>'ranges='+encodeURIComponent("'"+RANGES[k][0]+"'!"+RANGES[k][1])).join('&');
    const j=await gapi('spreadsheets/'+encodeURIComponent(s.id)+'/values:batchGet?'+q);
    const out={pf:null,st:null,roi:null,tx:null};
    keys.forEach((k,i)=>{const vr=(j.valueRanges||[])[i];out[k]=(vr&&vr.values)||[]});
    Object.assign(d,out,{at:Date.now(),parsed:null,loading:false,err:null});
    store.set('dse.cache.'+s.id,{pf:d.pf,st:d.st,roi:d.roi,tx:d.tx,at:d.at});
  }catch(e){d.loading=false;d.err=e}
  render();
}
async function loadFI(s,d){
  try{
    const m=await meta(s.id);
    if(!FREQ.every(t=>m.tabs.includes(t)))throw{code:'tabs',kind:'fi'};
    const q=FRANGES.map(([t,r])=>'ranges='+encodeURIComponent("'"+t+"'!"+r)).join('&')+'&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER';
    const j=await gapi('spreadsheets/'+encodeURIComponent(s.id)+'/values:batchGet?'+q),vr=j.valueRanges||[];
    Object.assign(d,{h:(vr[0]&&vr[0].values)||[],t:(vr[1]&&vr[1].values)||[],at:Date.now(),parsed:null,loading:false,err:null});
    store.set('dse.cache.'+s.id,{h:d.h,t:d.t,at:d.at});
  }catch(e){d.loading=false;d.err=e}
  render();
}
let syncing=false;
async function syncAll(){
  if(!S.sheets.length){location.hash='settings';return}
  if(!hasToken()){signIn();return}
  if(syncing)return;syncing=true;render();
  try{await Promise.all(S.sheets.map(loadSheet))}finally{syncing=false;render()}
}
function errText(e){
  if(!e)return'';
  switch(e.code){
    case'auth':return'Your Google sign-in has expired. Sign in again to refresh.';
    case'net':return'Couldn’t reach Google. Check your connection and try again.';
    case'tabs':return e.kind==='fi'?'This sheet needs Holdings and Transactions tabs.':'This sheet has no Portfolio tab.';
    case'http':return e.status===403?'Your Google account can’t open this sheet, or the Google Sheets API isn’t turned on for your sign-in client.':e.status===404?'That sheet wasn’t found. Check the link.':'Google Sheets returned an error'+(e.msg?': '+e.msg:'.');
  }
  return'Something went wrong.';
}

/* ---------------- view model ---------------- */
/* Every sheet (stocks or fixed income) has an owner. The view shows whichever sheets are picked:
   "All", one person's sheets, a single sheet, or any combination ticked in the picker. */
const kindOf=s=>s&&s.kind==='fi'?'fi':'stock';
function ownerOf(s){
  const o=String(s.owner||'').trim();if(o)return o;
  const words=String(s.name||'').trim().split(/\s+/);
  if(kindOf(s)!=='fi')return words[0]||'';
  const owners=S.sheets.filter(x=>kindOf(x)==='stock').map(x=>ownerOf(x).toLowerCase());
  return words.find(w=>owners.includes(w.toLowerCase()))||'';
}
const allIds=()=>S.sheets.filter(s=>s.combine!==false).map(s=>s.id);
const isAll=()=>S.sheets.length>1&&!Array.isArray(S.pick);
function pickIds(){
  if(!Array.isArray(S.pick))return S.sheets.length>1?allIds():S.sheets.map(s=>s.id);
  const p=S.pick.filter(id=>S.sheets.some(s=>s.id===id));
  return p.length?p:S.sheets.slice(0,1).map(s=>s.id);
}
function setPick(p){
  if(Array.isArray(p)){p=[...new Set(p)].filter(id=>S.sheets.some(s=>s.id===id));if(!p.length)return;const a=allIds();if(S.sheets.length>1&&a.length===p.length&&a.every(id=>p.includes(id)))p='all'}
  S.pick=p;store.set('dse.pick',p);S.sel=null;
}
function curSheets(){const ids=pickIds();return S.sheets.filter(s=>ids.includes(s.id))}
function owners(){const m=new Map();S.sheets.forEach(s=>{const o=ownerOf(s);if(o&&!m.has(o.toLowerCase()))m.set(o.toLowerCase(),o)});return[...m.values()]}
const ownerIds=o=>S.sheets.filter(s=>ownerOf(s).toLowerCase()===String(o).toLowerCase()).map(s=>s.id);
const sameSet=(a,b)=>a.length===b.length&&a.every(x=>b.includes(x));
function pickLabel(){
  if(isAll())return'All portfolios';
  const sh=curSheets();if(sh.length===1)return sh[0].name;
  const ids=sh.map(s=>s.id),o=owners().find(o=>sameSet(ownerIds(o),ids));
  return o||sh.length+' portfolios';
}
// Earlier versions remembered one sheet (shown with its owner's fixed income) or "all"
if(S.pick==null){const c=store.get('dse.cur',null),s0=S.sheets.find(x=>x.id===c);
  S.pick=!s0?'all':S.sheets.filter(x=>x.id===c||(kindOf(s0)==='stock'&&kindOf(x)==='fi'&&ownerOf(x).toLowerCase()===ownerOf(s0).toLowerCase())).map(x=>x.id)}
function parsed(s){
  const d=S.data[s.id];if(!d||!d.pf||kindOf(s)!=='stock')return null;
  if(!d.parsed){const pf=parsePortfolio(d.pf);d.parsed=pf&&{pf,st:parseStats(d.st),roi:parseRoi(d.roi),tx:parseTx(d.tx),name:s.name,color:s.color}}
  return d.parsed;
}
function parsedFI(s){
  const d=S.data[s.id];if(!d||!d.h||kindOf(s)!=='fi')return null;
  if(!d.parsed){const p=parseFI(d.h,d.t,ownerOf(s));d.parsed=p&&{...p,id:s.id,name:s.name,color:s.color}}
  return d.parsed;
}
function holderColor(name){const n=String(name).toLowerCase(),s=S.sheets.find(x=>kindOf(x)==='stock'&&ownerOf(x).toLowerCase()===n);return s?s.color:null}
function fiFor(sheets,holders){const fp=sheets.filter(x=>kindOf(x)==='fi').map(parsedFI).filter(Boolean);return fp.length?fiModel(fp,holders,holderColor):null}
function model(){
  const sheets=curSheets(),parts=[];
  for(const s of sheets){const p=parsed(s);if(p)parts.push(p)}
  const F=fiFor(sheets,null);
  return{sheets,parts,M:parts.length||F?merge(parts):null,F};
}
// Total value counts stocks at market value plus fixed income still held (at face value)
function grand(M,F){
  const fo=F?F.T.out:0,value=M.T.mv+fo,ret=M.T.roi+(F?F.T.ret:0),base=(M.T.base||0)+(F?F.T.inv:0);
  return{value,fo,ret,base,retp:base?ret/base*100:null,stocks:M.held.length+M.closed.length>0};
}

/* ---------------- rendering ---------------- */
function bannerHtml(msg,btn){return'<div class="note"><p>'+msg+'</p>'+(btn||'')+'</div>'}
function renderBanner(sheets,M){
  const out=[];
  if(!clientId())out.push(bannerHtml('Google sign-in isn’t set up yet. Add your OAuth client ID to finish setup.','<a class="btn pri" href="#settings">Set up</a>'));
  else if(!S.sheets.length){if(S.view!=='settings')out.push(bannerHtml('Connect your portfolio sheet to get started.','<a class="btn pri" href="#settings">Connect a sheet</a>'))}
  else if(!hasToken()){
    const at=Math.max(0,...sheets.map(s=>(S.data[s.id]||{}).at||0));
    out.push(bannerHtml(at?'Showing numbers from your last sync ('+esc(when(at))+'). Sign in with Google to refresh.':'Sign in with Google to load your portfolio.','<button class="btn pri" data-act="signin">Sign in with Google</button>'));
  }
  if(S.authMsg)out.push(bannerHtml(esc(S.authMsg)));
  sheets.forEach(s=>{const e=(S.data[s.id]||{}).err;if(e&&!(e.code==='auth'&&!hasToken()))out.push(bannerHtml('<b>'+esc(s.name)+':</b> '+esc(errText(e)),e.code==='auth'?'<button class="btn pri" data-act="signin">Sign in again</button>':'<button class="btn" data-act="sync">Try again</button>'))});
  $('banner').innerHTML=out.join('');
}
function pickSub(x){
  const d=S.data[x.id]||{};
  if(kindOf(x)==='fi'){const F=fiFor([x],null);return F?F.active.length+' fixed income held · '+tk(F.T.out):d.loading?'Loading…':'Not loaded yet'}
  const p=parsed(x);if(!p)return d.loading?'Loading…':'Not loaded yet';
  return p.pf.held.length+' stocks · '+tk(p.pf.T.mv);
}
function renderShell(){
  const all=isAll(),sel=pickIds(),cur=curSheets(),grad=a=>a.length>1?'conic-gradient('+a.map((x,i)=>x.color+' '+(i/a.length*100)+'% '+((i+1)/a.length*100)+'%').join(',')+')':a[0]?a[0].color:'#888';
  for(const k of['D','M']){$('pickName'+k).textContent=S.sheets.length?pickLabel():'No sheet yet';$('pickDot'+k).style.background=grad(cur)}
  const items=[];
  if(S.sheets.length>1){
    items.push('<button data-pickall="1" aria-pressed="'+all+'"><span class="dot" style="background:'+grad(S.sheets)+'"></span><span style="flex:1"><b>All portfolios</b><small>Everything combined</small></span></button>');
    const ppl=owners().filter(o=>ownerIds(o).length>1);
    if(ppl.length)items.push('<div class="mppl"><span>By person</span>'+ppl.map(o=>'<button data-owner="'+esc(o)+'" aria-pressed="'+(!all&&sameSet(ownerIds(o),sel))+'">'+esc(o)+'</button>').join('')+'</div>');
    items.push('<div class="mhd">Or tick any combination</div>');
  }
  S.sheets.forEach(x=>{const on=sel.includes(x.id),box=S.sheets.length>1;
    items.push('<div class="mrow"><button '+(box?'data-toggle="'+esc(x.id)+'" role="checkbox" aria-checked="'+on+'"':'data-only="'+esc(x.id)+'"')+'>'+(box?'<span class="ck2" aria-hidden="true">'+(on?'✓':'')+'</span>':'')+'<span class="dot" style="background:'+esc(x.color)+'"></span><span style="flex:1"><b>'+esc(x.name)+'</b><small>'+esc(pickSub(x))+'</small></span></button>'+
      (box?'<button class="monly" data-only="'+esc(x.id)+'" aria-label="Show only '+esc(x.name)+'">Only</button>':'')+'</div>')});
  items.push('<a href="#settings"><span style="width:20px;text-align:center;font-weight:700">+</span><span><b>Connect another sheet</b><small>Stocks or fixed income</small></span></a>');
  if(S.sheets.length>1)items.push('<button class="mdone" data-act="closeMenu">Done</button>');
  items.push('<div class="mtheme"><span>Theme</span><div class="seg themeSeg" role="group" aria-label="Theme"></div></div>');
  $('menu').innerHTML=items.join('');
  $('menu').classList.toggle('open',S.menu);$('mshade').classList.toggle('open',S.menu);
  const hasFI=S.sheets.some(x=>kindOf(x)==='fi');
  for(const nav of['navD','navM'])$(nav).querySelectorAll('a').forEach(a=>{if(a.dataset.v===S.view)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');if(a.dataset.v==='fixed')a.hidden=!hasFI});
  document.querySelectorAll('.view').forEach(v=>v.classList.toggle('on',v.id==='v-'+S.view));
  const at=Math.max(0,...curSheets().map(x=>(S.data[x.id]||{}).at||0));
  $('syncInfoD').textContent=syncing?'Syncing…':at?'Synced '+when(at):'Not synced yet';
  $('syncLbl').textContent=hasToken()?'Sync now':'Sign in with Google';$('syncD').title=syncing?'Syncing…':$('syncLbl').textContent+(at?' · last synced '+when(at):'');
  document.querySelector('.app').classList.toggle('mini',!!S.mini);
  const cb=$('collapse');cb.setAttribute('aria-expanded',String(!S.mini));cb.title=cb.ariaLabel=S.mini?'Expand sidebar':'Collapse sidebar';cb.setAttribute('aria-label',cb.title);
  applyTheme();
}

function renderOverview(M,parts,F){
  const T=M.T,st=M.st,multi=parts.length>1,G=grand(M,F),cpn=F?F.T.ret:0;
  const comps=[['dividends',T.div],['realized gains',T.rg],['paper gains',T.ug],['fixed-income coupons',cpn]].filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]);
  $('h-ov').textContent=(G.retp>=0?'Up ':'Down ')+Math.abs(G.retp||0).toFixed(2)+'% overall'+(comps.length&&G.ret>0?', mostly from '+comps[0][0]:'');
  $('ovKicker').textContent=[curSheets().length>1?pickLabel():'Investment portfolio',G.stocks?M.held.length+' stocks':'',F?F.active.length+' fixed income':'',st.since?'since '+st.since:''].filter(Boolean).join(' · ');
  $('kMvL').textContent=F?'Total value':'Market value';
  $('kMv').textContent=tk(G.value,F?0:2);$('kMvSub').textContent=F?(G.stocks?'Stocks '+tk(T.mv)+' · fixed income '+tk(F.T.out):'Fixed income still held'):'Cost basis '+tk(T.cost);
  $('kRoi').textContent=stk(G.ret);$('kRoi').className='num '+cls(G.ret);$('kRoiSub').textContent=pc(G.retp)+' on '+tk(G.base)+' invested';
  const sx=G.stocks?T.xirr:F&&F.T.xirr;
  $('kX').textContent=sx==null?'—':pc(sx);
  $('kXSub').textContent=[G.stocks?(multi?'Stocks: shown per portfolio':'Stocks'+(st.cagr!=null?' · CAGR '+pc(st.cagr).replace('+',''):'')):'Fixed income',G.stocks&&F?'fixed income '+pc(F.T.xirr):''].filter(Boolean).join(' · ');
  $('kInc').textContent=tk(T.div+T.rg+cpn);$('kIncSub').textContent=[G.stocks?'Dividends '+tk(T.div):'',G.stocks?'gains '+tk(T.rg):'',F?'coupons '+tk(cpn):''].filter(Boolean).join(' · ');
  const rows=[...(G.stocks?[['Dividends, net of tax',T.div],['Realized gains',T.rg],['Unrealized, on paper',T.ug]]:[]),...(F?[['Coupons, net of tax',cpn]]:[])];
  const mx=Math.max(...rows.map(r=>Math.abs(r[1])),1);
  $('brk').innerHTML=rows.map(([l,v])=>
    '<div class="brk"><div><span>'+l+'</span><b class="num '+cls(v)+'">'+stk(v)+'</b></div><div class="bar"><i style="width:'+(Math.abs(v)/mx*100).toFixed(1)+'%;background:'+(v<0?'var(--down)':'var(--up)')+'"></i></div></div>').join('')+
    '<div style="display:flex;justify-content:space-between;border-top:1px solid var(--line);padding-top:12px;font-weight:700"><span>Total return</span><span class="num">'+stk(G.ret)+'</span></div>';
  $('brkFoot').innerHTML=(G.stocks?'<span>Dividend tax '+tk(st.divTax)+'</span><span>Fees '+tk(st.fees)+'</span>':'')+(F?'<span>Tax on coupons '+tk(F.T.tax)+'</span>':'');
  $('chTitle').textContent=F?'Stock return %':'Total return %';
  $('chCard').style.display=G.stocks?'flex':'none';
  $('ranges').innerHTML=['1M','3M','6M','1Y','All'].map(r=>'<button data-range="'+r+'" aria-pressed="'+(S.range===r)+'">'+r+'</button>').join('');
  if(G.stocks)drawChart(M.series);
}
const SPAN={'1M':30,'3M':91,'6M':182,'1Y':365,All:1e6};
function drawChart(series){
  const svg=$('chart'),W=svg.clientWidth||600,H=svg.clientHeight||240;
  svg.setAttribute('viewBox','0 0 '+W+' '+H);
  if(!series.length){svg.innerHTML='<text x="'+W/2+'" y="'+H/2+'" text-anchor="middle" fill="currentColor" opacity=".6" font-size="13">Return history isn’t available for this sheet</text>';$('chAxis').innerHTML='';$('chDelta').textContent='';$('chLegend').innerHTML='';return}
  const last=Math.max(...series.map(s=>s.pts[s.pts.length-1].d)),from=last-SPAN[S.range];
  const ser=series.map(s=>({...s,pts:s.pts.filter(p=>p.d>=from)})).filter(s=>s.pts.length);
  if(!ser.length){svg.innerHTML='';return}
  const x0=Math.min(...ser.map(s=>s.pts[0].d)),vals=ser.flatMap(s=>s.pts.map(p=>p.v));
  let lo=Math.min(0,...vals),hi=Math.max(0,...vals);const step=[.5,1,2,5,10,20].find(s=>(hi-lo)/s<=5)||50;
  lo=Math.floor(lo/step)*step;hi=Math.ceil(hi/step)*step||step;
  const L=44,R=10,top=10,bot=10,X=d=>L+(d-x0)/((last-x0)||1)*(W-L-R),Y=v=>top+(hi-v)/((hi-lo)||1)*(H-top-bot);
  let g='';
  for(let v=lo;v<=hi+1e-9;v+=step){const y=Y(v).toFixed(1);g+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y+'" y2="'+y+'" stroke="currentColor" stroke-opacity="'+(Math.abs(v)<1e-9?.45:.1)+'"/><text x="'+(L-8)+'" y="'+y+'" dy="4" text-anchor="end" font-size="11" fill="currentColor" fill-opacity=".6">'+(Math.abs(v)<1e-9?'0':(v>0?'+':'−')+Math.abs(v))+'%</text>'}
  ser.forEach(s=>{const d=s.pts.map((p,j)=>(j?'L':'M')+X(p.d).toFixed(1)+' '+Y(p.v).toFixed(1)).join(' ');const c=ser.length>1?esc(s.color):'var(--core)';
    if(ser.length===1)g+='<path d="'+d+' L'+X(s.pts[s.pts.length-1].d).toFixed(1)+' '+Y(0).toFixed(1)+' L'+X(s.pts[0].d).toFixed(1)+' '+Y(0).toFixed(1)+' Z" style="fill:'+c+'" fill-opacity=".09"/>';
    g+='<path d="'+d+'" fill="none" style="stroke:'+c+'" stroke-width="2" stroke-linejoin="round"/>'});
  svg.innerHTML=g;
  $('chAxis').innerHTML='<span style="padding-left:'+L+'px">'+dLabel(x0)+'</span><span>'+dLabel(Math.round((x0+last)/2))+'</span><span>'+dLabel(last)+'</span>';
  if(ser.length===1){const p=ser[0].pts,dl=p[p.length-1].v-p[0].v;$('chDelta').textContent=(dl>=0?'+':'−')+Math.abs(dl).toFixed(2)+' pts over '+(S.range==='All'?'all time':S.range)+' · now '+pc(p[p.length-1].v);$('chDelta').className='num '+cls(dl);$('chLegend').innerHTML=''}
  else{$('chDelta').textContent='One line per portfolio';$('chDelta').className='num mute';$('chLegend').innerHTML=ser.map(s=>'<span style="display:flex;align-items:center;gap:6px"><span class="dot" style="background:'+esc(s.color)+'"></span>'+esc(s.name)+' · '+pc(s.pts[s.pts.length-1].v)+'</span>').join('')}
}

// The selected stock's own trades and dividends, newest first
function stockActivity(M,s){
  const tx=M.tx.filter(x=>x.t===s.t),multi=new Set(M.tx.map(x=>x.color)).size>1;
  if(!tx.length)return'';
  return'<div><h3 style="font-size:15px;margin:2px 0 2px">Recent activity</h3>'+tx.slice(0,8).map(x=>{const sell=/sell/i.test(x.type),div=/dividend/i.test(x.type),c=div?['upbg','up']:sell?['sellBg','sellInk']:['buyBg','buyInk'];
    return'<div class="tx num" style="font-size:13px;padding:9px 0"><span class="tag" style="background:var(--'+c[0]+');color:var(--'+c[1]+')">'+(div?'DIVIDEND':esc((x.type||'').toUpperCase()))+'</span><span class="mute">'+(multi?'<span class="dot" style="background:'+esc(x.color)+';margin-right:6px"></span>':'')+dLabel(x.d)+(div?'':' · '+(x.qty??'')+' @ '+tk(x.price,2))+'</span><span style="text-align:right"><b class="'+(div?'up':'')+'">'+(div?'+':'')+tk(x.amt)+'</b>'+(sell&&x.gain!=null?'<small class="'+cls(x.gain)+'" style="display:block;font-size:11px;font-weight:600">'+stk(x.gain)+'</small>':'')+'</span></div>'}).join('')+
    (tx.length>8?'<p class="mute" style="margin:8px 0 0;font-size:12px">'+(tx.length-8)+' older entries in your sheet</p>':'')+'</div>';
}
function renderHoldings(M){
  const roles=['All',...new Set(M.held.map(s=>s.role))];
  if(!roles.includes(S.filter))S.filter='All';
  $('roleChips').innerHTML=roles.map(r=>'<button data-filter="'+esc(r)+'" aria-pressed="'+(S.filter===r)+'">'+esc(r)+' · '+(r==='All'?M.held.length:M.held.filter(s=>s.role===r).length)+'</button>').join('');
  const sorts=[['mv','Value'],['roip','Return'],['drift','Off target'],['t','A–Z']];
  $('sortSeg').innerHTML=sorts.map(([k,l])=>'<button data-sort="'+k+'" aria-pressed="'+(S.sort===k)+'">'+l+(S.sort===k&&k!=='drift'?(S.dir<0?' ↓':' ↑'):'')+'</button>').join('');
  const key={mv:s=>s.mv,roip:s=>s.roip??-1e9,drift:s=>Math.abs((s.w||0)-(s.ideal||0)),t:s=>s.t}[S.sort];
  const list=M.held.filter(s=>S.filter==='All'||s.role===S.filter).sort((a,b)=>{const x=key(a),y=key(b);return(x<y?-1:x>y?1:0)*S.dir});
  $('hoKicker').textContent=M.held.length?list.length+' stocks · '+tk(list.reduce((a,s)=>a+s.mv,0))+' · tap a stock for details':'No stock sheet in this view';
  const top=[...M.held].filter(s=>s.ideal!=null).sort((a,b)=>((b.w||0)-b.ideal)-((a.w||0)-a.ideal));
  $('h-ho').textContent=top.length>1?top[0].t+' and '+top[1].t+' sit furthest above their ideal weight':'Stocks';
  $('hHead').innerHTML='<span>Stock</span><span class="hx">Role</span><span class="r">Shares</span><span class="r hx">Avg cost</span><span class="r">Price</span><span class="r">Market value</span><span class="r">Weight</span><span class="r">Total return</span>';
  const wide=matchMedia('(min-width:1281px)').matches,selT=S.sel||(wide&&list[0]?list[0].t:null);
  const rc=s=>ROLEC[s.role]||'var(--mute)';
  $('hRows').innerHTML=list.length?list.map(s=>{const chg=s.avg?(s.price-s.avg)/s.avg*100:null;return'<button class="hr num" data-sel="'+esc(s.t)+'" aria-pressed="'+(selT===s.t)+'">'+
    '<span><span class="tk">'+esc(s.t)+'</span><small>'+esc(s.sector)+'</small><small class="hm"><span class="dot" style="background:'+rc(s)+'"></span> '+esc(s.role)+' · '+(s.w??0).toFixed(1)+'% (ideal '+(s.ideal==null?'—':s.ideal.toFixed(1)+'%')+')</small></span>'+
    '<span class="hd hx"><span class="dot" style="background:'+rc(s)+'"></span> '+esc(s.role)+'</span>'+
    '<span class="r hd">'+s.qty.toLocaleString('en-US')+'</span><span class="r hd hx">'+tk(s.avg,2)+'</span>'+
    '<span class="r hd">'+tk(s.price,2)+'<small class="'+cls(chg)+'">'+pc(chg)+'</small></span>'+
    '<span class="r hd" style="font-weight:600">'+tk(s.mv)+'</span>'+
    '<span class="r hd">'+(s.w??0).toFixed(2)+'%<small>ideal '+(s.ideal==null?'—':s.ideal.toFixed(1)+'%')+'</small></span>'+
    '<span class="r hd '+cls(s.roi)+'">'+stk(s.roi)+'<small class="'+cls(s.roi)+'">'+pc(s.roip)+'</small></span>'+
    '<span class="r hm" style="font-weight:600">'+tk(s.mv)+'<small class="'+cls(s.roi)+'" style="font-weight:600">'+pc(s.roip)+' total</small></span></button>'}).join(''):'<div class="empty">No stocks in this group.</div>';
  const tot=list.reduce((a,s)=>({mv:a.mv+s.mv,w:a.w+(s.w||0),roi:a.roi+s.roi}),{mv:0,w:0,roi:0});
  $('hTot').innerHTML='<span>Total</span><span class="hd hx"></span><span class="hd"></span><span class="hd hx"></span><span class="hd"></span><span class="r hd">'+tk(tot.mv)+'</span><span class="r hd">'+tot.w.toFixed(2)+'%</span><span class="r hd '+cls(tot.roi)+'">'+stk(tot.roi)+'</span><span class="r hm">'+tk(tot.mv)+'</span>';
  $('closedCard').style.display=M.closed.length?'':'none';
  $('closed').innerHTML=M.closed.map(s=>'<div class="tx num" style="grid-template-columns:minmax(0,1fr) auto"><span><span class="tk">'+esc(s.t)+'</span><small class="mute" style="display:block;font-size:12px">'+esc(s.role)+' · gains '+stk(s.rg)+' · dividends '+tk(s.div)+'</small></span><b class="'+cls(s.roi)+'">'+stk(s.roi)+' · '+pc(s.roip)+'</b></div>').join('');
  const s=M.held.find(x=>x.t===selT),det=$('det');
  if(!s){det.innerHTML='';det.classList.remove('open');$('shade').classList.remove('open');return}
  const chg=s.avg?(s.price-s.avg)/s.avg*100:null;
  const be=s.adj==null?'':s.adj<=0?'Dividends and sales have already paid back your whole cost here; the shares you hold are effectively free.':'Counting dividends and realized gains, your break-even price is '+tk(s.adj,2)+'. The price is '+(s.price>=s.adj?'above':'below')+' it by '+Math.abs((s.price-s.adj)/s.adj*100).toFixed(1)+'%.';
  det.innerHTML='<div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><div><h2 style="font-size:22px">'+esc(s.t)+'</h2><span class="mute" style="font-size:13px">'+esc(s.company||s.sector)+' · '+esc(s.sector)+' · '+esc(s.role)+'</span></div>'+
    (wide?'':'<button class="icon" data-act="closeDet" aria-label="Close details"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg></button>')+'</div>'+
    '<div class="num" style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap"><b style="font:700 30px/1 var(--hd)">'+tk(s.price,2)+'</b><span class="'+cls(chg)+'" style="font-weight:600;font-size:13px">'+pc(chg)+' vs avg '+tk(s.avg,2)+'</span></div>'+
    (be?'<div style="background:var(--soft);border-radius:12px;padding:12px 14px;font-size:14px">'+be+'</div>':'')+
    '<div class="grid2 num">'+[['Shares',s.qty.toLocaleString('en-US')],['Market value',tk(s.mv)],['Cost',tk(s.cost)],['Weight · ideal',(s.w??0).toFixed(2)+'% · '+(s.ideal==null?'—':s.ideal.toFixed(1)+'%')],
      ['Unrealized',stk(s.ug),cls(s.ug)],['Realized',s.rg?stk(s.rg):'—',cls(s.rg)],['Dividends',stk(s.div),cls(s.div)],['Total return',stk(s.roi)+' · '+pc(s.roip),cls(s.roi)],
      ['XIRR',s.xirr==null?'—':pc(s.xirr),cls(s.xirr)],['Yield on cost',s.divp==null?'—':s.divp.toFixed(2)+'%']].map(([k,v,c])=>'<div><span>'+k+'</span><b class="'+(c||'')+'">'+v+'</b></div>').join('')+'</div>'+stockActivity(M,s);
  det.classList.toggle('open',!wide&&!!S.sel);$('shade').classList.toggle('open',!wide&&!!S.sel);
}

function fiEmptyMsg(){
  const fis=S.sheets.filter(x=>kindOf(x)==='fi');
  if(!fis.length)return bannerHtml('Connect a fixed-income sheet (Holdings and Transactions tabs) to see your sukuk and sanchayapatra here.','<a class="btn pri" href="#settings">Connect a sheet</a>');
  if(fis.some(x=>(S.data[x.id]||{}).loading))return bannerHtml('Loading your fixed-income sheet…');
  if(!fis.some(x=>parsedFI(x)))return bannerHtml('Your fixed-income sheet hasn’t loaded yet. Sign in or sync to load it.');
  return bannerHtml('There’s no fixed-income sheet in <b>'+esc(pickLabel())+'</b>. Choose one from the portfolio menu, or pick a person or All.','<button class="btn" data-act="openMenu">Choose portfolios</button>');
}
const FTAG={buy:['buyBg','buyInk'],coupon:['upbg','up'],back:['sellBg','sellInk']};
function renderFixed(F){
  $('fiBody').style.display=F?'flex':'none';$('fiEmpty').innerHTML=F?'':fiEmptyMsg();
  if(!F){$('h-fi').textContent='Fixed income';$('fiKicker').textContent='Sukuk and sanchayapatra';return}
  const T=F.T,many=F.holders.length>1,today=F.today;
  $('h-fi').textContent=T.xirr==null?'Fixed income':'Fixed income is returning '+T.xirr.toFixed(2)+'% a year';
  $('fiKicker').textContent=[F.active.length+' held',F.closed.length?F.closed.length+' closed':'',many?F.holders.join(' & '):F.holders[0]].filter(Boolean).join(' · ');
  $('fOut').textContent=tk(T.out);$('fOutSub').textContent=Object.entries(T.byType).sort((a,b)=>b[1]-a[1]).map(([k,v])=>k+' '+tk(v)).join(' · ')||'Nothing held right now';
  $('fCpn').textContent=tk(T.ret);$('fCpnSub').textContent='After '+tk(T.tax)+' tax · '+(T.incp==null?'—':T.incp.toFixed(1)+'% of invested');
  $('fX').textContent=T.xirr==null?'—':pc(T.xirr);
  $('fInv').textContent=tk(T.inv);$('fInvSub').textContent=T.back?tk(T.back)+' principal paid back':'No principal paid back yet';
  $('fTable').classList.remove('one');
  $('fHead').innerHTML='<span>Holding</span><span class="fhd">Institution</span><span class="hx">Type</span><span class="r">Rate</span><span class="r">Matures</span><span class="r">Still held</span><span class="r">Coupons</span><span class="r">XIRR</span>';
  $('fRows').innerHTML=F.active.length?F.active.map(r=>{const lf=left(r.mat,today);return'<div class="hr num">'+
    '<span><span class="fn">'+esc(r.name)+'</span><small>'+(many?'<span class="dot" style="background:'+esc(r.color)+';margin-right:5px"></span>'+esc(r.holder)+' · ':'')+esc(r.id)+(r.ref?' · '+esc(r.ref):'')+'</small><small class="hm">'+(r.inst?esc(r.inst)+' · ':'')+esc(r.type)+' · '+rateTxt(r.rate)+' · matures '+mLabel(r.mat)+(lf?' ('+lf+')':'')+'</small></span>'+
    '<span class="hd fhd">'+esc(r.inst||'—')+'</span>'+
    '<span class="hd hx">'+esc(r.type)+'</span><span class="r hd">'+rateTxt(r.rate)+'</span>'+
    '<span class="r hd">'+mLabel(r.mat)+'<small>'+esc(lf)+'</small></span>'+
    '<span class="r hd" style="font-weight:600">'+tk(r.out)+'</span>'+
    (r.cpn>0.005?'<span class="r hd up">'+tk(r.cpn)+'<small>'+r.incp.toFixed(1)+'% so far</small></span>':'<span class="r hd mute">—<small>none yet</small></span>')+
    '<span class="r hd">'+(r.xirr==null?'—':pc(r.xirr))+'</span>'+
    '<span class="r hm" style="font-weight:600">'+tk(r.out)+'<small class="up" style="font-weight:600">'+(r.xirr==null?'':'XIRR '+pc(r.xirr).replace('+',''))+'</small></span></div>'}).join(''):'<div class="empty">Nothing held right now.</div>';
  const ao=F.active.reduce((a,r)=>({out:a.out+r.out,cpn:a.cpn+r.cpn}),{out:0,cpn:0});
  $('fTot').innerHTML='<span>Total held</span><span class="hd fhd"></span><span class="hd hx"></span><span class="hd"></span><span class="hd"></span><span class="r hd">'+tk(ao.out)+'</span><span class="r hd up">'+tk(ao.cpn)+'</span><span class="hd"></span><span class="r hm">'+tk(ao.out)+'</span>';
  $('fClosedCard').style.display=F.closed.length?'':'none';
  $('fClosed').innerHTML=F.closed.map(r=>'<div class="tx num" style="grid-template-columns:minmax(0,1fr) auto"><span><span class="fn">'+esc(r.name)+'</span><small class="mute" style="display:block;font-size:12px">'+(many?esc(r.holder)+' · ':'')+esc(r.id)+(r.inst?' · '+esc(r.inst):'')+' · '+tk(r.inv)+' in, '+tk(r.back)+' back'+(r.ended?' · closed '+dLabel(r.ended):'')+'</small></span><b class="'+cls(r.ret)+'" style="text-align:right">'+stk(r.ret)+'<small style="display:block;font-size:12px;font-weight:600">'+(r.xirr==null?'':'XIRR '+pc(r.xirr).replace('+',''))+'</small></b></div>').join('');
  const tx=F.tx.slice(0,10);
  $('fTx').innerHTML=tx.length?tx.map(x=>{const c=FTAG[x.kind],out=x.kind==='buy';return'<div class="tx num"><span class="tag" style="background:var(--'+c[0]+');color:var(--'+c[1]+')">'+esc((x.type||x.kind).toUpperCase())+'</span><span><span class="fn">'+(many?'<span class="dot" style="background:'+esc(x.color)+';margin-right:6px"></span>':'')+esc(x.name)+'</span><small class="mute" style="display:block;font-size:12px">'+dLabel(x.d)+(x.tax?' · tax '+tk(x.tax):'')+(x.note?' · '+esc(x.note):'')+'</small></span><b style="text-align:right" class="'+(x.kind==='coupon'?'up':'')+'">'+(out?'−':'+')+tk(x.net)+'</b></div>'}).join(''):'<div class="empty">No transactions yet.</div>';
}

function renderAllocation(M,F){
  const G=grand(M,F);
  $('alKicker').textContent=F?'What you hold, by value':'Actual weight vs the Ideal column';
  $('assetCard').style.display=F?'flex':'none';$('alStock').style.display=G.stocks?'':'none';$('roleH').textContent=F?'Stocks by role':'By role';
  if(F){
    const parts=[...(G.stocks?[['Stocks',M.T.mv]]:[]),...Object.entries(F.T.byType).sort((a,b)=>b[1]-a[1])].filter(x=>x[1]>0),tot=G.value||1;
    $('assetBar').innerHTML=parts.map(([k,v],i)=>'<i style="width:'+(v/tot*100).toFixed(2)+'%;background:'+ASSETC[i%ASSETC.length]+'" title="'+esc(k)+'"></i>').join('');
    $('assetRows').innerHTML=parts.map(([k,v],i)=>'<div class="arow num"><span><span class="dot" style="background:'+ASSETC[i%ASSETC.length]+'"></span> '+esc(k)+'</span><span>'+tk(v)+'</span><b>'+(v/tot*100).toFixed(1)+'%</b></div>').join('')+
      '<div class="arow num" style="font-weight:700;border-top:1px solid var(--line);padding-top:10px"><span>Total value</span><span>'+tk(G.value)+'</span><b>100%</b></div>';
  }
  if(!G.stocks)return;
  const mv=M.T.mv||1,roles={};
  M.held.forEach(s=>{const r=roles[s.role]||(roles[s.role]={w:0,ideal:0});r.w+=s.mv/mv*100;r.ideal+=s.ideal||0});
  const ents=Object.entries(roles).sort((a,b)=>b[1].w-a[1].w),C=2*Math.PI*70;let acc=0;
  const arcs=ents.map(([r,v])=>{const len=v.w/100*C;const a='<circle cx="100" cy="100" r="70" fill="none" style="stroke:'+(ROLEC[r]||'var(--mute)')+'" stroke-width="28" stroke-dasharray="'+Math.max(0,len-3).toFixed(2)+' '+C.toFixed(2)+'" stroke-dashoffset="'+(-acc).toFixed(2)+'"/>';acc+=len;return a}).join('');
  $('roleBox').innerHTML='<svg width="170" height="170" viewBox="0 0 200 200" role="img" aria-label="Donut chart of weight by role" style="color:var(--ink)"><g transform="rotate(-90 100 100)">'+arcs+'</g><text x="100" y="98" text-anchor="middle" font-family="Space Grotesk, Inter, sans-serif" font-weight="700" font-size="20" fill="currentColor">'+esc(tk(M.T.mv))+'</text><text x="100" y="120" text-anchor="middle" font-size="12" fill="currentColor" fill-opacity=".6">'+M.held.length+' stocks</text></svg>'+
    '<div class="lg num">'+ents.map(([r,v])=>{const d=v.w-v.ideal,c=ROLEC[r]||'var(--mute)';return'<div style="display:flex;flex-direction:column;gap:5px"><div style="display:flex;justify-content:space-between;gap:8px;font-size:14px"><span style="display:flex;align-items:center;gap:8px;font-weight:600"><span class="dot" style="background:'+c+'"></span>'+esc(r)+'</span><span><b>'+v.w.toFixed(1)+'%</b> <span class="mute">/ ideal '+v.ideal.toFixed(0)+'%</span></span></div><div class="bar"><i style="width:'+v.w.toFixed(1)+'%;background:'+c+'"></i><i style="left:'+Math.min(99.5,v.ideal).toFixed(1)+'%;width:2px;top:-3px;bottom:-3px;background:var(--ink)"></i></div><span class="mute" style="font-size:12px">'+(d>=0?'+':'−')+Math.abs(d).toFixed(1)+' pts '+(d>=0?'above':'below')+' ideal · '+stk(d/100*mv)+'</span></div>'}).join('')+'</div>';
  const dr=M.held.filter(s=>s.ideal!=null).map(s=>({t:s.t,d:(s.w||0)-s.ideal})).sort((a,b)=>b.d-a.d),dm=Math.max(4,...dr.map(x=>Math.abs(x.d)));
  $('driftBox').innerHTML=dr.length?dr.map(x=>{const h=Math.abs(x.d)/dm*50;return'<div class="drift num"><span class="tk" style="font-size:13px">'+esc(x.t)+'</span><div class="dbar"><i style="left:'+(x.d>=0?50:50-h).toFixed(1)+'%;width:'+h.toFixed(1)+'%;background:'+(x.d>=0?'var(--core)':'var(--tac)')+'"></i></div><span style="text-align:right;font-weight:600">'+(x.d>=0?'+':'−')+Math.abs(x.d).toFixed(2)+'</span></div>'}).join(''):'<div class="empty">No Ideal column in this sheet.</div>';
  const sec={};M.held.forEach(s=>{const e=sec[s.sector]||(sec[s.sector]={w:0,t:[]});e.w+=s.mv/mv*100;e.t.push(s.t)});
  const se=Object.entries(sec).sort((a,b)=>b[1].w-a[1].w),sm=se.length?se[0][1].w:1;
  $('secBox').innerHTML=se.map(([n,v])=>'<div style="display:flex;flex-direction:column;gap:4px"><div class="num" style="display:flex;justify-content:space-between;gap:8px;font-size:13px"><span>'+esc(n)+' <span class="mute">· '+esc(v.t.join(', '))+'</span></span><b>'+v.w.toFixed(1)+'%</b></div><div class="bar" style="height:6px"><i style="width:'+(v.w/sm*100).toFixed(1)+'%;background:var(--core)"></i></div></div>').join('');
}

// Income by calendar year: dividends by cash-flow date, realized gains by sale date, coupons by payment date
function yearly(M,F){
  const Y={},yr=d=>new Date(d*864e5).getUTCFullYear(),get=y=>Y[y]||(Y[y]={y,div:0,rg:0,cpn:0});
  M.tx.forEach(x=>{if(/dividend/i.test(x.type))get(yr(x.cd)).div+=x.amt||0;else if(/sell/i.test(x.type))get(yr(x.cd)).rg+=x.gain||0});
  if(F)F.tx.forEach(x=>{if(x.kind==='coupon')get(yr(x.d)).cpn+=x.net});
  if(F)F.closed.forEach(r=>{const x=r.ret-r.cpn;if(Math.abs(x)>0.005&&r.ended!=null)get(yr(r.ended)).cpn+=x}); // profit paid with principal, or an encashment penalty
  return Object.values(Y).map(r=>({...r,tot:r.div+r.rg+r.cpn})).sort((a,b)=>b.y-a.y);
}
function renderTrades(M){
  const tx=M.tx.slice(0,12),multi=new Set(M.tx.map(x=>x.color)).size>1;
  $('tradesCard').style.display=M.held.length+M.closed.length?'':'none';
  $('txBox').innerHTML=tx.length?tx.map(x=>{const sell=/sell/i.test(x.type),div=/dividend/i.test(x.type),c=div?['upbg','up']:sell?['sellBg','sellInk']:['buyBg','buyInk'];
    return'<div class="tx num"><span class="tag" style="background:var(--'+c[0]+');color:var(--'+c[1]+')">'+esc((div?'Dividend':x.type||'').toUpperCase())+'</span><span><span class="tk" style="font-size:14px">'+(multi?'<span class="dot" style="background:'+esc(x.color)+';margin-right:6px"></span>':'')+esc(x.t)+'</span><small class="mute" style="display:block;font-size:12px">'+dLabel(x.d)+(div?' · '+(x.qty??'')+' shares':' · '+(x.qty??'')+' @ '+tk(x.price,2))+'</small></span><span style="text-align:right"><b class="'+(div?'up':'')+'">'+(div?'+':'')+tk(x.amt)+'</b>'+(x.gain!=null&&sell?'<small class="'+cls(x.gain)+'" style="display:block;font-size:12px;font-weight:600">'+stk(x.gain)+' gain</small>':'')+'</span></div>'}).join(''):'<div class="empty">No Stock_Transaction tab, or no trades yet.</div>';
}
// Summary at the top of Income: the yearly average, what it is made of, and one column per year
const INC={div:'var(--core)',rg:'var(--grow)',cpn:'var(--teal)'};
const short=v=>{const a=Math.abs(v);return(v<0?'−':'')+'৳'+(a>=1e6?(a/1e6).toFixed(a>=1e7?0:1)+'M':a>=1e3?(a/1e3).toFixed(a>=1e5?0:1).replace(/\.0$/,'')+'k':Math.round(a))};
function renderHero(Yr,cols){
  const card=$('iHero');card.style.display=Yr.length?'':'none';if(!Yr.length)return;
  const n=Yr.length,avg=k=>Yr.reduce((a,r)=>a+r[k],0)/n,A=avg('tot'),asc=[...Yr].sort((a,b)=>a.y-b.y),now=new Date().getFullYear();
  $('hAvg').textContent=tk(A);
  $('hAvgSub').textContent='About '+tk(A/12)+' a month · '+(n>1?'average of '+n+' years, '+asc[0].y+'–'+asc[n-1].y:'from '+asc[0].y+' only');
  const parts=cols.map(([k,l])=>[k,l,avg(k)]),pos=parts.reduce((a,p)=>a+Math.max(0,p[2]),0)||1;
  $('hBar').innerHTML=parts.map(([k,l,v])=>v>0?'<i style="width:'+(v/pos*100).toFixed(2)+'%;background:'+INC[k]+'" title="'+l+'"></i>':'').join('');
  $('hLeg').innerHTML=parts.map(([k,l,v])=>'<span><span class="dot" style="background:'+INC[k]+'"></span>'+l+'<b class="num">'+(v<0?'−':'')+tk(v)+'</b></span>').join('');
  const up=r=>cols.reduce((a,[k])=>a+Math.max(0,r[k]),0),mx=Math.max(...asc.map(up),A,1);
  $('hYears').innerHTML='<div class="hplot">'+asc.map(r=>'<div class="hstack" style="height:'+(up(r)/mx*100).toFixed(1)+'%" title="'+r.y+': '+tk(r.tot)+'">'+cols.map(([k])=>r[k]>0?'<i style="flex:'+r[k].toFixed(2)+';background:'+INC[k]+'"></i>':'').reverse().join('')+'</div>').join('')+
    '<i class="havg" style="bottom:'+(A/mx*100).toFixed(1)+'%"><span>avg</span></i></div>'+
    '<div class="hlab">'+asc.map(r=>'<span><b class="num">'+short(r.tot)+'</b>'+r.y+(r.y===now?' so far':'')+'</span>').join('')+'</div>';
}
function renderIncome(M,parts,F){
  const T=M.T,st=M.st,cpn=F?F.T.ret:0,ftax=F?F.T.tax:0;
  $('inKicker').textContent=st.since?'Since '+st.since:(parts.length>1?parts.length+' portfolios combined':'');
  $('iNet').textContent=tk(T.div+T.rg+cpn);$('iNetSub').textContent=F?'dividends + realized gains + coupons':'dividends + realized gains';
  $('iDiv').textContent=tk(T.div);$('iDivSub').textContent='Tax paid '+tk(st.divTax);
  $('iCpnCard').style.display=F?'':'none';$('iKpis').classList.toggle('k5',!!F);if(F){$('iCpn').textContent=tk(cpn);$('iCpnSub').textContent='Fixed income, after '+tk(ftax)+' tax'}
  $('iRg').textContent=stk(T.rg);$('iRg').className='num '+cls(T.rg);$('iFee').textContent=tk((st.fees||0)+(st.divTax||0)+ftax);$('iFeeSub').textContent='Fees '+tk(st.fees)+' · dividend tax '+tk(st.divTax)+(F?' · coupon tax '+tk(ftax):'');
  $('divSeg').innerHTML=[['amt','Amount'],['yld','Yield']].map(([k,l])=>'<button data-div="'+k+'" aria-pressed="'+(S.divMode===k)+'">'+l+'</button>').join('');
  const y=S.divMode==='yld';
  const rows=[...M.held.map(s=>({...s,held:1})),...M.closed.map(s=>({...s,held:0}))].filter(s=>s.div>0).sort((a,b)=>y?(b.divp||0)-(a.divp||0):b.div-a.div);
  const mx=Math.max(...rows.map(s=>y?(s.divp||0):s.div),1e-9);
  $('divBox').innerHTML=rows.length?rows.map(s=>'<div class="dv num"><span class="tk" style="font-size:13px;'+(s.held?'':'color:var(--mute)')+'">'+esc(s.t)+'</span><div class="bar" style="height:10px"><i style="width:'+((y?(s.divp||0):s.div)/mx*100).toFixed(1)+'%;background:var(--up);'+(s.held?'':'opacity:.4')+'"></i></div><span style="text-align:right;font-weight:600">'+(y?(s.divp==null?'—':s.divp.toFixed(2)+'%'):tk(s.div))+'</span></div>').join(''):'<div class="empty">No dividends recorded yet.</div>';
  const Yr=yearly(M,F),cols=[...(M.held.length+M.closed.length?[['div','Dividends'],['rg','Gains']]:[]),...(F?[['cpn','Coupons']]:[])],now=new Date().getFullYear();
  const cell=(v,c)=>'<span class="r '+(c||'')+'">'+(v<0?'−':'')+tk(v)+'</span>';
  $('yrBox').style.setProperty('--yc',cols.length);
  renderHero(Yr,cols);
  if(!Yr.length){$('yrBox').innerHTML='<div class="empty">No income recorded yet.</div>';return}
  const sum=k=>Yr.reduce((a,r)=>a+r[k],0),n=Yr.length,ymx=Math.max(...Yr.map(r=>r.tot),1e-9);
  $('yrBox').innerHTML='<div class="yr yh"><span>Year</span>'+cols.map(c=>'<span class="r">'+c[1]+'</span>').join('')+'<span class="r">Total</span></div>'+
    Yr.map(r=>'<div class="yr num"><span><b>'+r.y+'</b>'+(r.y===now?'<small>so far</small>':'')+'</span>'+cols.map(c=>cell(r[c[0]],r[c[0]]<0?'down':'')).join('')+'<span class="r"><b>'+(r.tot<0?'−':'')+tk(r.tot)+'</b><i class="ybar" style="width:'+Math.max(0,r.tot/ymx*100).toFixed(1)+'%"></i></span></div>').join('')+
    '<div class="yr num yavg"><span><b>Average</b><small>per year, '+n+' year'+(n>1?'s':'')+'</small></span>'+cols.map(c=>cell(sum(c[0])/n)).join('')+'<span class="r"><b>'+tk(sum('tot')/n)+'</b></span></div>';
}

function renderSettings(){
  $('connTitle').textContent=S.sheets.length?'Connect another sheet':'Connect your portfolio sheet';
  const ownerHelp='<span class="mute" style="font-weight:400"> · stock and fixed-income sheets with the same owner show together</span>';
  $('pfList').innerHTML=S.sheets.length?S.sheets.map(s=>{const d=S.data[s.id]||{},fi=kindOf(s)==='fi';
    if(S.edit===s.id)return'<div class="pf edit"><label for="ed-name">Name shown in the app</label><input class="field" id="ed-name" value="'+esc(s.name)+'" autocomplete="off" maxlength="60">'+
      '<label for="ed-owner">Owner'+ownerHelp+'</label><input class="field" id="ed-owner" value="'+esc(ownerOf(s))+'" autocomplete="off" maxlength="40">'+
      '<label class="ck"><input type="checkbox" id="ed-combine" '+(s.combine!==false?'checked':'')+'>Include in the combined view</label>'+
      '<span style="display:flex;gap:8px"><button class="btn pri sm" data-act="saveEdit">Save</button><button class="btn sm" data-act="cancelEdit">Cancel</button></span></div>';
    let info=null;
    if(fi){const F=fiFor([s],null);if(F)info=F.active.length+' held · '+tk(F.T.out)}
    else{const p=parsed(s);if(p)info=p.pf.held.length+' stocks · '+tk(p.pf.T.mv)}
    return'<div class="pf"><span class="dot" style="width:12px;height:12px;background:'+esc(s.color)+'"></span><span style="flex:1 1 160px"><b>'+esc(s.name)+'</b><small class="mute" style="display:block;font-size:12px">'+(fi?'Fixed income':'Stocks')+' · owner '+(ownerOf(s)?esc(ownerOf(s)):'not set')+'</small><small class="mute" style="display:block;font-size:12px">'+(info?esc(info)+(d.at?' · synced '+esc(when(d.at)):''):d.err?esc(errText(d.err)):d.loading?'Loading…':'Not loaded yet')+'</small></span>'+
    '<button class="btn sm" data-edit="'+esc(s.id)+'">Edit</button>'+
    '<a class="btn sm" href="https://docs.google.com/spreadsheets/d/'+encodeURIComponent(s.id)+'" target="_blank" rel="noopener">Open ↗</a>'+
    '<button class="btn sm" data-remove="'+esc(s.id)+'">Remove</button></div>'}).join(''):'<p class="mute" style="margin:8px 0 0">No sheets yet. Paste a sheet’s link to connect it.</p>';
  const c=S.conn,o=$('connOut');
  if(!c)o.innerHTML='';
  else if(c.state==='checking')o.innerHTML='<p class="mute" style="margin:0">Checking the sheet…</p>';
  else if(c.state==='error')o.innerHTML=bannerHtml(esc(c.msg));
  else if(c.state==='done')o.innerHTML=bannerHtml('<b>'+esc(c.name)+'</b> is connected.','<a class="btn pri" href="#'+(c.kind==='fi'?'fixed':'overview')+'" data-pick="'+esc(ownerIds(ownerOf(S.sheets.find(x=>x.id===c.id)||{})).length>1?'owner:'+ownerOf(S.sheets.find(x=>x.id===c.id)):c.id)+'">Open it</a>');
  else{
    const stockOk=REQ.every(t=>c.tabs.includes(t)),fiOk=FREQ.every(t=>c.tabs.includes(t));
    c.kind=stockOk?'stock':fiOk?'fi':null;
    const group=(title,req,opt)=>'<div class="checks">'+(title?'<div style="border:0;font-weight:600">'+title+'</div>':'')+[...req,...opt].map(t=>{const has=c.tabs.includes(t),r=req.includes(t);return'<div><span style="width:22px;text-align:center;font-weight:700" class="'+(has?'up':r?'down':'mute')+'">'+(has?'✓':r?'✕':'–')+'</span><span style="flex:1"><b>'+t+'</b> <span class="mute">'+(r?'required':'optional')+'</span></span><span class="mute" style="font-size:13px">'+(has?'found':'missing')+'</span></div>'}).join('')+'</div>';
    o.innerHTML=(c.kind==='stock'?'<p style="margin:0">This is a <b>stock</b> sheet.</p>'+group('',REQ,OPT):c.kind==='fi'?'<p style="margin:0">This is a <b>fixed-income</b> sheet.</p>'+group('',FREQ,[]):group('Stock sheet',REQ,OPT)+group('Fixed-income sheet',FREQ,[]))+
      (c.kind?'<label for="pf-name" style="font-size:13px;font-weight:600">Name shown in the app</label><input class="field" id="pf-name" value="'+esc(c.name)+'" autocomplete="off" maxlength="60">'+
        '<label for="pf-owner" style="font-size:13px;font-weight:600">Owner'+ownerHelp+'</label><input class="field" id="pf-owner" value="'+esc(c.owner)+'" autocomplete="off" maxlength="40">'+
        '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span style="font-size:13px;font-weight:600;margin-right:4px">Colour</span>'+COLORS.map(([n,h])=>'<button class="sw" type="button" data-color="'+h+'" aria-label="'+n+'" aria-pressed="'+(c.color===h)+'" style="background:'+h+'"></button>').join('')+'</div>'+
        '<label style="display:flex;align-items:center;gap:10px;font-size:14px;min-height:44px"><input type="checkbox" id="pf-combine" '+(c.combine?'checked':'')+' style="width:20px;height:20px">Include in the combined view</label>'+
        '<button class="btn pri" data-act="connect" style="align-self:flex-start">Connect sheet</button>'
       :bannerHtml('This sheet doesn’t match either format, so it can’t be connected. Tab names need to match exactly.'));
  }
  const cid=clientId(),fromCfg=!!(CFG.googleClientId||'').trim();
  $('acctCard').innerHTML='<h2>Google account</h2>'+
    (cid?(hasToken()?'<p style="margin:0">Signed in. Access lasts about an hour, then the app asks you to sign in again.</p><div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn" data-act="sync">Sync now</button><button class="btn" data-act="signout">Sign out and clear cached numbers</button></div>'
      :'<p style="margin:0">Not signed in. The app only asks for read-only access to your Google Sheets.</p><button class="btn pri" data-act="signin" style="align-self:flex-start">Sign in with Google</button>')+
      (fromCfg?'':'<p class="mute" style="margin:0;font-size:13px">Using the client ID saved in this browser. <button class="btn sm" data-act="clearcid">Change it</button></p>')
    :'<p style="margin:0">To read your sheets, this site needs a Google OAuth client ID (one-time setup, about 10 minutes):</p>'+
      '<ol class="steps"><li>Open <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener">Google Cloud console</a> and create a project.</li><li>Enable the <a href="https://console.cloud.google.com/apis/library/sheets.googleapis.com" target="_blank" rel="noopener">Google Sheets API</a>.</li><li>In Google Auth Platform, set up the consent screen as External, keep it in Testing, and add your Gmail as a test user.</li><li>Create an OAuth client of type <b>Web application</b> with authorised JavaScript origin <code>'+esc(location.origin)+'</code>.</li><li>Paste the client ID below.</li></ol>'+
      '<form id="cidForm" style="display:flex;gap:10px;flex-wrap:wrap"><label for="cid" class="mute" style="width:100%;font-size:13px">OAuth client ID</label><input class="field" id="cid" style="flex:1 1 260px" placeholder="1234-abc.apps.googleusercontent.com" autocomplete="off"><button class="btn pri" type="submit">Save</button></form>');
}

function render(){
  renderShell();
  const {sheets,parts,M,F}=model();
  renderBanner(sheets,M);
  if(S.view==='settings'){renderSettings();return}
  const empty=!M;
  $('ovBody').style.display=empty?'none':'';
  if(empty){
    const loading=sheets.some(s=>(S.data[s.id]||{}).loading);
    $('h-ov').textContent=!S.sheets.length?'Your investments, from your own sheets':loading?'Loading your sheets…':'Sign in to see your portfolio';
    $('ovKicker').textContent='Investment portfolio';
    if(S.view!=='overview'){location.hash='overview'}
    return;
  }
  if(S.view==='overview')renderOverview(M,parts,F);
  if(S.view==='holdings'){renderHoldings(M);renderTrades(M)}
  if(S.view==='fixed')renderFixed(F);
  if(S.view==='allocation')renderAllocation(M,F);
  if(S.view==='income')renderIncome(M,parts,F);
}

/* ---------------- connect a sheet ---------------- */
async function checkSheet(link){
  const m=String(link).match(/\/d\/([A-Za-z0-9_-]{20,})/)||String(link).trim().match(/^([A-Za-z0-9_-]{20,})$/);
  if(!m){S.conn={state:'error',msg:'That doesn’t look like a Google Sheets link. Copy it from the address bar of the open sheet.'};render();return}
  const id=m[1];
  if(S.sheets.some(s=>s.id===id)){S.conn={state:'error',msg:'That sheet is already connected.'};render();return}
  if(!clientId()){S.conn={state:'error',msg:'Set up Google sign-in first (below).'};render();return}
  if(!hasToken()){signIn(()=>checkSheet(link));return}
  S.conn={state:'checking'};render();
  try{
    const md=await meta(id),used=S.sheets.map(s=>s.color);
    const title=md.title||'My portfolio';
    const owners=S.sheets.filter(x=>kindOf(x)==='stock').map(ownerOf),words=title.trim().split(/\s+/),isFi=FREQ.every(t=>md.tabs.includes(t))&&!md.tabs.includes('Portfolio');
    const owner=words.find(w=>owners.some(o=>o.toLowerCase()===w.toLowerCase()))||(isFi&&owners[0])||words[0];
    S.conn={state:'review',id,tabs:md.tabs,name:title,owner,color:(COLORS.find(([,h])=>!used.includes(h))||COLORS[0])[1],combine:true};
  }catch(e){S.conn={state:'error',msg:e.code==='http'&&(e.status===403||e.status===404)?'Couldn’t open that sheet. Check the link, and that it’s shared with the Google account you signed in with.':errText(e)}}
  render();
}
function connect(){
  if(!S.conn.kind)return;
  const name=($('pf-name').value||'').trim().slice(0,60)||'My portfolio',fi=S.conn.kind==='fi';
  const x={id:S.conn.id,name,color:S.conn.color,combine:$('pf-combine').checked,added:Date.now()};
  if(fi)x.kind='fi';const ow=(($('pf-owner')||{}).value||'').trim().slice(0,40);if(ow)x.owner=ow;
  S.sheets=[...S.sheets,x];store.set('dse.sheets',S.sheets);clearParsed();
  if(S.sheets.length===1)setPick([x.id]);
  S.conn={state:'done',id:x.id,name,kind:S.conn.kind};$('sheet-link').value='';
  loadSheet(x);
}
function pickFrom(v){if(v==='all')setPick('all');else if(String(v).startsWith('owner:'))setPick(ownerIds(String(v).slice(6)));else setPick([v])}
function clearParsed(){Object.values(S.data).forEach(d=>{d.parsed=null})}
function saveEdit(){
  const s=S.sheets.find(x=>x.id===S.edit);if(!s){S.edit=null;render();return}
  s.name=($('ed-name').value||'').trim().slice(0,60)||s.name;
  const ow=$('ed-owner');if(ow){const v=ow.value.trim().slice(0,40);if(v)s.owner=v;else delete s.owner}
  s.combine=$('ed-combine').checked;
  store.set('dse.sheets',S.sheets);S.edit=null;clearParsed();render();
}
function removeSheet(id){
  S.sheets=S.sheets.filter(s=>s.id!==id);store.set('dse.sheets',S.sheets);store.del('dse.cache.'+id);delete S.data[id];
  if(Array.isArray(S.pick))setPick(S.pick.filter(x=>x!==id).length?S.pick.filter(x=>x!==id):'all');
  render();
}

/* ---------------- events ---------------- */
function route(){const h=location.hash.slice(1);S.view=VIEWS.includes(h)?h:'overview';S.menu=false;S.sel=null;S.edit=null;render();window.scrollTo(0,0)}
addEventListener('hashchange',route);
document.addEventListener('click',e=>{
  const t=e.target.closest('button,a');if(!t)return;
  const d=t.dataset;
  if(t.id==='pickD'||t.id==='pickM'){S.menu=!S.menu;if(t.id==='pickD'){const r=t.getBoundingClientRect();$('menu').style.top=(r.bottom+8)+'px';$('menu').style.left=r.left+'px'}else{$('menu').style.left=$('menu').style.top=''}renderShell();return}
  if(t.id==='collapse'){S.mini=!S.mini;store.set('dse.mini',S.mini);S.menu=false;renderShell();return}
  if(t.id==='themeCycle'){S.theme={light:'dark',dark:'auto',auto:'light'}[S.theme]||'auto';store.set('dse.theme',S.theme);applyTheme();return}
  const href=t.tagName==='A'?(t.getAttribute('href')||''):'';
  if(href.startsWith('#')){e.preventDefault();if(d.pick)pickFrom(d.pick);S.menu=false;S.sel=null;if(location.hash.slice(1)!==href.slice(1))location.hash=href.slice(1);else route();return}
  if(d.pickall){setPick('all');S.menu=false;render();return}
  if(d.owner){setPick(ownerIds(d.owner));S.menu=false;render();return}
  if(d.only){setPick([d.only]);S.menu=false;render();return}
  if(d.toggle){const cur=pickIds(),on=cur.includes(d.toggle);if(!(on&&cur.length===1))setPick(on?cur.filter(x=>x!==d.toggle):[...cur,d.toggle]);render();return}
  if(d.act==='closeMenu'){S.menu=false;renderShell();return}
  if(d.act==='openMenu'){const b=matchMedia('(max-width:899px)').matches?$('pickM'):$('pickD');b.click();return}
  if(d.theme){S.theme=d.theme;store.set('dse.theme',S.theme);applyTheme();return}
  if(t.id==='syncD'||t.id==='syncM'||d.act==='sync'){syncAll();return}
  if(d.act==='signin'){signIn();return}
  if(d.act==='signout'){signOut();return}
  if(d.act==='clearcid'){store.del('dse.clientId');tc=null;render();return}
  if(d.range){S.range=d.range;store.set('dse.range',S.range);render();return}
  if(d.filter){S.filter=d.filter;render();return}
  if(d.sort){if(S.sort===d.sort)S.dir=-S.dir;else{S.sort=d.sort;S.dir=d.sort==='t'?1:-1}render();return}
  if(d.sel){S.sel=d.sel;render();return}
  if(d.act==='closeDet'){S.sel=null;render();return}
  if(d.div){S.divMode=d.div;render();return}
  if(d.edit){S.edit=d.edit;render();const f=$('ed-name');if(f)f.focus();return}
  if(d.act==='saveEdit'){saveEdit();return}
  if(d.act==='cancelEdit'){S.edit=null;render();return}
  if(d.remove){const s=S.sheets.find(x=>x.id===d.remove);t.outerHTML='<span style="display:flex;gap:6px"><button class="btn sm" data-confirm="'+esc(d.remove)+'">Remove '+esc(s?s.name:'')+'?</button><button class="btn sm" data-cancel="1">Keep</button></span>';return}
  if(d.confirm){removeSheet(d.confirm);return}
  if(d.cancel){render();return}
  if(d.color&&S.conn){S.conn.color=d.color;const n=$('pf-name'),c=$('pf-combine'),o=$('pf-owner');if(n)S.conn.name=n.value;if(c)S.conn.combine=c.checked;if(o)S.conn.owner=o.value;render();return}
  if(d.act==='connect'&&S.conn){connect();return}
});
document.addEventListener('submit',e=>{
  if(e.target.id==='connForm'){e.preventDefault();checkSheet($('sheet-link').value)}
  if(e.target.id==='cidForm'){e.preventDefault();const v=$('cid').value.trim();if(/\.apps\.googleusercontent\.com$/.test(v)){store.set('dse.clientId',v);tc=null;initGis();render()}else{S.authMsg='That doesn’t look like an OAuth client ID. It ends in .apps.googleusercontent.com.';render()}}
});
document.addEventListener('input',e=>{if(e.target.id==='pf-name'&&S.conn)S.conn.name=e.target.value;if(e.target.id==='pf-owner'&&S.conn)S.conn.owner=e.target.value;if(e.target.id==='pf-combine'&&S.conn)S.conn.combine=e.target.checked});
$('mshade').addEventListener('click',()=>{S.menu=false;renderShell()});
$('shade').addEventListener('click',()=>{S.sel=null;render()});
addEventListener('keydown',e=>{if(e.key==='Escape'&&(S.menu||S.sel)){S.menu=false;S.sel=null;render()}});
const ro=new ResizeObserver(()=>{if(S.view==='overview'){const {M}=model();if(M)drawChart(M.series)}});ro.observe($('chart'));

route();
initGis();
if(hasToken()&&S.sheets.length)syncAll();
})();
