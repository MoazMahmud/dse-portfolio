/* DSE Portfolio — reads your own Google Sheets in the browser with Google sign-in.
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
  return values.slice(1).map(r=>({d:dayNum(g(r,'record date')),t:String(g(r,'stock')??'').trim(),type:String(g(r,'type')??'').trim(),
    qty:num(g(r,'quantity')),price:num(g(r,'price')),amt:num(g(r,'net amount')),gain:num(g(r,'gain'))}))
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

/* ---------------- app state ---------------- */
const CFG=window.DSE_CONFIG||{};
const SCOPE='https://www.googleapis.com/auth/spreadsheets.readonly';
const RANGES={pf:['Portfolio','A1:AZ80'],st:['Statistics','A1:B60'],roi:['ROI_History','A1:J6000'],tx:['Stock_Transaction','A1:P40']};
const REQ=['Portfolio','Statistics'],OPT=['ROI_History','Stock_Transaction'];
const COLORS=[['Blue','#4A8BC9'],['Amber','#E3A24A'],['Teal','#2E8C82'],['Plum','#8A5AA8']];
const ROLEC={Core:'var(--core)',Growth:'var(--grow)',Tactical:'var(--tac)'};
const VIEWS=['overview','holdings','allocation','income','settings'];
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tk=(n,dp=0)=>n==null?'—':'৳'+Math.abs(n).toLocaleString('en-US',{minimumFractionDigits:dp,maximumFractionDigits:dp});
const stk=n=>n==null?'—':(n<0?'−':'+')+tk(n);
const pc=(n,dp=2)=>n==null?'—':(n<0?'−':n>0?'+':'')+Math.abs(n).toFixed(dp)+'%';
const cls=n=>n==null?'':n<0?'down':'up';
const dLabel=d=>new Date(d*864e5).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'2-digit',timeZone:'UTC'});
const when=t=>new Date(t).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
const store={get(k,f){try{const v=localStorage.getItem(k);return v==null?f:JSON.parse(v)}catch(e){return f}},
  set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}},del(k){try{localStorage.removeItem(k)}catch(e){}}};

const S={sheets:store.get('dse.sheets',[]),cur:store.get('dse.cur',null),view:'overview',range:store.get('dse.range','1Y'),
  filter:'All',sort:'mv',dir:-1,sel:null,divMode:'amt',data:{},menu:false,conn:null,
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
    case'tabs':return'This sheet has no Portfolio tab.';
    case'http':return e.status===403?'Your Google account can’t open this sheet, or the Google Sheets API isn’t turned on for your sign-in client.':e.status===404?'That sheet wasn’t found. Check the link.':'Google Sheets returned an error'+(e.msg?': '+e.msg:'.');
  }
  return'Something went wrong.';
}

/* ---------------- view model ---------------- */
function curSheets(){
  if(!S.sheets.length)return[];
  if(S.cur==='all'&&S.sheets.length>1)return S.sheets.filter(s=>s.combine!==false);
  return[S.sheets.find(x=>x.id===S.cur)||S.sheets[0]];
}
function parsed(s){
  const d=S.data[s.id];if(!d||!d.pf)return null;
  if(!d.parsed){const pf=parsePortfolio(d.pf);d.parsed=pf&&{pf,st:parseStats(d.st),roi:parseRoi(d.roi),tx:parseTx(d.tx),name:s.name,color:s.color}}
  return d.parsed;
}
function model(){
  const sheets=curSheets(),parts=[];
  for(const s of sheets){const p=parsed(s);if(p)parts.push(p)}
  return{sheets,parts,M:parts.length?merge(parts):null};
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
function renderShell(){
  const multi=S.cur==='all'&&S.sheets.length>1,s=multi?null:curSheets()[0];
  const name=multi?'All portfolios':s?s.name:'No sheet yet';
  const dot=multi?'conic-gradient('+S.sheets.map((x,i,a)=>x.color+' '+(i/a.length*100)+'% '+((i+1)/a.length*100)+'%').join(',')+')':s?s.color:'#888';
  for(const k of['D','M']){$('pickName'+k).textContent=name;$('pickDot'+k).style.background=dot}
  const items=S.sheets.map(x=>{const p=parsed(x),d=S.data[x.id]||{};return'<button data-pick="'+esc(x.id)+'" aria-pressed="'+(!multi&&s&&s.id===x.id)+'"><span class="dot" style="background:'+esc(x.color)+'"></span><span style="flex:1"><b>'+esc(x.name)+'</b><small>'+(p?p.pf.held.length+' stocks · '+tk(p.pf.T.mv):d.loading?'Loading…':'Not loaded yet')+'</small></span></button>'});
  if(S.sheets.length>1)items.push('<button data-pick="all" aria-pressed="'+multi+'"><span class="dot" style="background:var(--mute)"></span><span style="flex:1"><b>All portfolios</b><small>Combined view</small></span></button>');
  items.push('<a href="#settings"><span style="width:9px;text-align:center;font-weight:700">+</span><span><b>Connect another sheet</b><small>Same tabs as your current sheet</small></span></a>');
  items.push('<div class="mtheme"><span>Theme</span><div class="seg themeSeg" role="group" aria-label="Theme"></div></div>');
  $('menu').innerHTML=items.join('');
  $('menu').classList.toggle('open',S.menu);$('mshade').classList.toggle('open',S.menu);
  for(const nav of['navD','navM'])$(nav).querySelectorAll('a').forEach(a=>{if(a.dataset.v===S.view)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
  document.querySelectorAll('.view').forEach(v=>v.classList.toggle('on',v.id==='v-'+S.view));
  const at=Math.max(0,...curSheets().map(x=>(S.data[x.id]||{}).at||0));
  $('syncInfoD').textContent=syncing?'Syncing…':at?'Synced '+when(at):'Not synced yet';
  $('syncLbl').textContent=hasToken()?'Sync now':'Sign in with Google';$('syncD').title=syncing?'Syncing…':$('syncLbl').textContent+(at?' · last synced '+when(at):'');
  document.querySelector('.app').classList.toggle('mini',!!S.mini);
  const cb=$('collapse');cb.setAttribute('aria-expanded',String(!S.mini));cb.title=cb.ariaLabel=S.mini?'Expand sidebar':'Collapse sidebar';cb.setAttribute('aria-label',cb.title);
  applyTheme();
}

function renderOverview(M,parts){
  const T=M.T,st=M.st,multi=parts.length>1;
  const comps=[['dividends',T.div],['realized gains',T.rg],['paper gains',T.ug]].filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]);
  $('h-ov').textContent=(T.roip>=0?'Up ':'Down ')+Math.abs(T.roip||0).toFixed(2)+'% overall'+(comps.length&&T.roi>0?', mostly from '+comps[0][0]:'');
  $('ovKicker').textContent=(multi?parts.length+' portfolios combined':'DSE portfolio')+' · '+M.held.length+' stocks'+(st.since?' · since '+st.since:'');
  $('kMv').textContent=tk(T.mv,2);$('kMvSub').textContent='Cost basis '+tk(T.cost);
  $('kRoi').textContent=stk(T.roi);$('kRoi').className='num '+cls(T.roi);$('kRoiSub').textContent=pc(T.roip)+' on '+tk(T.base)+' bought';
  $('kX').textContent=T.xirr==null?'—':pc(T.xirr);$('kXSub').textContent=multi?'Shown per portfolio':(st.cagr!=null?'CAGR '+pc(st.cagr).replace('+','')+(st.years?' over '+st.years.toFixed(1)+' years':''):'');
  $('kInc').textContent=tk(T.div+T.rg);$('kIncSub').textContent='Dividends '+tk(T.div)+' · gains '+tk(T.rg);
  const mx=Math.max(Math.abs(T.div),Math.abs(T.rg),Math.abs(T.ug),1);
  $('brk').innerHTML=[['Dividends, net of tax',T.div],['Realized gains',T.rg],['Unrealized, on paper',T.ug]].map(([l,v])=>
    '<div class="brk"><div><span>'+l+'</span><b class="num '+cls(v)+'">'+stk(v)+'</b></div><div class="bar"><i style="width:'+(Math.abs(v)/mx*100).toFixed(1)+'%;background:'+(v<0?'var(--down)':'var(--up)')+'"></i></div></div>').join('')+
    '<div style="display:flex;justify-content:space-between;border-top:1px solid var(--line);padding-top:12px;font-weight:700"><span>Total return</span><span class="num">'+stk(T.roi)+'</span></div>';
  $('brkFoot').innerHTML='<span>Dividend tax paid '+tk(st.divTax)+'</span><span>Fees '+tk(st.fees)+'</span>';
  $('ranges').innerHTML=['1M','3M','6M','1Y','All'].map(r=>'<button data-range="'+r+'" aria-pressed="'+(S.range===r)+'">'+r+'</button>').join('');
  drawChart(M.series);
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

function renderHoldings(M){
  const roles=['All',...new Set(M.held.map(s=>s.role))];
  if(!roles.includes(S.filter))S.filter='All';
  $('roleChips').innerHTML=roles.map(r=>'<button data-filter="'+esc(r)+'" aria-pressed="'+(S.filter===r)+'">'+esc(r)+' · '+(r==='All'?M.held.length:M.held.filter(s=>s.role===r).length)+'</button>').join('');
  const sorts=[['mv','Value'],['roip','Return'],['drift','Off target'],['t','A–Z']];
  $('sortSeg').innerHTML=sorts.map(([k,l])=>'<button data-sort="'+k+'" aria-pressed="'+(S.sort===k)+'">'+l+(S.sort===k&&k!=='drift'?(S.dir<0?' ↓':' ↑'):'')+'</button>').join('');
  const key={mv:s=>s.mv,roip:s=>s.roip??-1e9,drift:s=>Math.abs((s.w||0)-(s.ideal||0)),t:s=>s.t}[S.sort];
  const list=M.held.filter(s=>S.filter==='All'||s.role===S.filter).sort((a,b)=>{const x=key(a),y=key(b);return(x<y?-1:x>y?1:0)*S.dir});
  $('hoKicker').textContent=list.length+' stocks · '+tk(list.reduce((a,s)=>a+s.mv,0))+' · tap a stock for details';
  const top=[...M.held].filter(s=>s.ideal!=null).sort((a,b)=>((b.w||0)-b.ideal)-((a.w||0)-a.ideal));
  $('h-ho').textContent=top.length>1?top[0].t+' and '+top[1].t+' sit furthest above their ideal weight':'Holdings';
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
      ['XIRR',s.xirr==null?'—':pc(s.xirr),cls(s.xirr)],['Yield on cost',s.divp==null?'—':s.divp.toFixed(2)+'%']].map(([k,v,c])=>'<div><span>'+k+'</span><b class="'+(c||'')+'">'+v+'</b></div>').join('')+'</div>';
  det.classList.toggle('open',!wide&&!!S.sel);$('shade').classList.toggle('open',!wide&&!!S.sel);
}

function renderAllocation(M){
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

function renderIncome(M,parts){
  const T=M.T,st=M.st;
  $('inKicker').textContent=st.since?'Since '+st.since:(parts.length>1?parts.length+' portfolios combined':'');
  $('iNet').textContent=tk(T.div+T.rg);$('iDiv').textContent=tk(T.div);$('iDivSub').textContent='Tax paid '+tk(st.divTax);
  $('iRg').textContent=stk(T.rg);$('iRg').className='num '+cls(T.rg);$('iFee').textContent=tk((st.fees||0)+(st.divTax||0));$('iFeeSub').textContent='Fees '+tk(st.fees)+' · dividend tax '+tk(st.divTax);
  $('divSeg').innerHTML=[['amt','Amount'],['yld','Yield']].map(([k,l])=>'<button data-div="'+k+'" aria-pressed="'+(S.divMode===k)+'">'+l+'</button>').join('');
  const y=S.divMode==='yld';
  const rows=[...M.held.map(s=>({...s,held:1})),...M.closed.map(s=>({...s,held:0}))].filter(s=>s.div>0).sort((a,b)=>y?(b.divp||0)-(a.divp||0):b.div-a.div);
  const mx=Math.max(...rows.map(s=>y?(s.divp||0):s.div),1e-9);
  $('divBox').innerHTML=rows.length?rows.map(s=>'<div class="dv num"><span class="tk" style="font-size:13px;'+(s.held?'':'color:var(--mute)')+'">'+esc(s.t)+'</span><div class="bar" style="height:10px"><i style="width:'+((y?(s.divp||0):s.div)/mx*100).toFixed(1)+'%;background:var(--up);'+(s.held?'':'opacity:.4')+'"></i></div><span style="text-align:right;font-weight:600">'+(y?(s.divp==null?'—':s.divp.toFixed(2)+'%'):tk(s.div))+'</span></div>').join(''):'<div class="empty">No dividends recorded yet.</div>';
  const tx=M.tx.slice(0,12),multi=parts.length>1;
  $('txBox').innerHTML=tx.length?tx.map(x=>{const sell=/sell/i.test(x.type);return'<div class="tx num"><span class="tag" style="background:var(--'+(sell?'sell':'buy')+'Bg);color:var(--'+(sell?'sell':'buy')+'Ink)">'+esc((x.type||'').toUpperCase())+'</span><span><span class="tk" style="font-size:14px">'+(multi?'<span class="dot" style="background:'+esc(x.color)+';margin-right:6px"></span>':'')+esc(x.t)+'</span><small class="mute" style="display:block;font-size:12px">'+dLabel(x.d)+' · '+(x.qty??'')+' @ '+tk(x.price,2)+'</small></span><span style="text-align:right"><b>'+tk(x.amt)+'</b>'+(x.gain!=null&&sell?'<small class="'+cls(x.gain)+'" style="display:block;font-size:12px;font-weight:600">'+stk(x.gain)+' gain</small>':'')+'</span></div>'}).join(''):'<div class="empty">No Stock_Transaction tab, or no trades yet.</div>';
}

function renderSettings(){
  $('connTitle').textContent=S.sheets.length?'Connect another sheet':'Connect your portfolio sheet';
  $('pfList').innerHTML=S.sheets.length?S.sheets.map(s=>{const d=S.data[s.id]||{},p=parsed(s);
    return'<div class="pf"><span class="dot" style="width:12px;height:12px;background:'+esc(s.color)+'"></span><span style="flex:1 1 160px"><b>'+esc(s.name)+'</b><small class="mute" style="display:block;font-size:12px">'+(p?p.pf.held.length+' stocks · '+tk(p.pf.T.mv)+(d.at?' · synced '+esc(when(d.at)):''):d.err?esc(errText(d.err)):d.loading?'Loading…':'Not loaded yet')+'</small></span>'+
    '<a class="btn sm" href="https://docs.google.com/spreadsheets/d/'+encodeURIComponent(s.id)+'" target="_blank" rel="noopener">Open ↗</a>'+
    '<button class="btn sm" data-remove="'+esc(s.id)+'">Remove</button></div>'}).join(''):'<p class="mute" style="margin:8px 0 0">No sheets yet. Paste your portfolio sheet’s link to connect it.</p>';
  const c=S.conn,o=$('connOut');
  if(!c)o.innerHTML='';
  else if(c.state==='checking')o.innerHTML='<p class="mute" style="margin:0">Checking the sheet…</p>';
  else if(c.state==='error')o.innerHTML=bannerHtml(esc(c.msg));
  else if(c.state==='done')o.innerHTML=bannerHtml('<b>'+esc(c.name)+'</b> is connected.','<a class="btn pri" href="#overview" data-pick="'+esc(c.id)+'">Open it</a>');
  else{
    const ok=REQ.every(t=>c.tabs.includes(t));
    o.innerHTML='<div class="checks">'+[...REQ,...OPT].map(t=>{const has=c.tabs.includes(t),req=REQ.includes(t);return'<div><span style="width:22px;text-align:center;font-weight:700" class="'+(has?'up':req?'down':'mute')+'">'+(has?'✓':req?'✕':'–')+'</span><span style="flex:1"><b>'+t+'</b> <span class="mute">'+(req?'required':'optional')+'</span></span><span class="mute" style="font-size:13px">'+(has?'found':'missing')+'</span></div>'}).join('')+'</div>'+
      (ok?'<label for="pf-name" style="font-size:13px;font-weight:600">Name shown in the app</label><input class="field" id="pf-name" value="'+esc(c.name)+'" autocomplete="off" maxlength="60">'+
        '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span style="font-size:13px;font-weight:600;margin-right:4px">Colour</span>'+COLORS.map(([n,h])=>'<button class="sw" type="button" data-color="'+h+'" aria-label="'+n+'" aria-pressed="'+(c.color===h)+'" style="background:'+h+'"></button>').join('')+'</div>'+
        '<label style="display:flex;align-items:center;gap:10px;font-size:14px;min-height:44px"><input type="checkbox" id="pf-combine" '+(c.combine?'checked':'')+' style="width:20px;height:20px">Include in the combined view</label>'+
        '<button class="btn pri" data-act="connect" style="align-self:flex-start">Connect sheet</button>'
       :bannerHtml('This sheet is missing a required tab, so it can’t be connected. Tab names need to match exactly.'));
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
  const {sheets,parts,M}=model();
  renderBanner(sheets,M);
  if(S.view==='settings'){renderSettings();return}
  const empty=!M;
  $('ovBody').style.display=empty?'none':'';
  if(empty){
    const loading=sheets.some(s=>(S.data[s.id]||{}).loading);
    $('h-ov').textContent=!S.sheets.length?'Your DSE portfolio, from your own sheet':loading?'Loading your sheet…':'Sign in to see your portfolio';
    $('ovKicker').textContent='DSE portfolio';
    if(S.view!=='overview'){location.hash='overview'}
    return;
  }
  if(S.view==='overview')renderOverview(M,parts);
  if(S.view==='holdings')renderHoldings(M);
  if(S.view==='allocation')renderAllocation(M);
  if(S.view==='income')renderIncome(M,parts);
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
    S.conn={state:'review',id,tabs:md.tabs,name:md.title||'My portfolio',color:(COLORS.find(([,h])=>!used.includes(h))||COLORS[0])[1],combine:true};
  }catch(e){S.conn={state:'error',msg:e.code==='http'&&(e.status===403||e.status===404)?'Couldn’t open that sheet. Check the link, and that it’s shared with the Google account you signed in with.':errText(e)}}
  render();
}
function connect(){
  const name=($('pf-name').value||'').trim().slice(0,60)||'My portfolio';
  const x={id:S.conn.id,name,color:S.conn.color,combine:$('pf-combine').checked,added:Date.now()};
  S.sheets=[...S.sheets,x];store.set('dse.sheets',S.sheets);
  if(S.sheets.length===1||!S.cur){S.cur=x.id;store.set('dse.cur',S.cur)}
  S.conn={state:'done',id:x.id,name};$('sheet-link').value='';
  loadSheet(x);
}
function removeSheet(id){
  S.sheets=S.sheets.filter(s=>s.id!==id);store.set('dse.sheets',S.sheets);store.del('dse.cache.'+id);delete S.data[id];
  if(S.cur===id||(S.cur==='all'&&S.sheets.length<2)){S.cur=S.sheets[0]?S.sheets[0].id:null;store.set('dse.cur',S.cur)}
  render();
}

/* ---------------- events ---------------- */
function route(){const h=location.hash.slice(1);S.view=VIEWS.includes(h)?h:'overview';S.menu=false;S.sel=null;render();window.scrollTo(0,0)}
addEventListener('hashchange',route);
document.addEventListener('click',e=>{
  const t=e.target.closest('button,a');if(!t)return;
  const d=t.dataset;
  if(t.id==='pickD'||t.id==='pickM'){S.menu=!S.menu;if(t.id==='pickD'){const r=t.getBoundingClientRect();$('menu').style.top=(r.bottom+8)+'px';$('menu').style.left=r.left+'px'}else{$('menu').style.left=$('menu').style.top=''}renderShell();return}
  if(t.id==='collapse'){S.mini=!S.mini;store.set('dse.mini',S.mini);S.menu=false;renderShell();return}
  if(t.id==='themeCycle'){S.theme={light:'dark',dark:'auto',auto:'light'}[S.theme]||'auto';store.set('dse.theme',S.theme);applyTheme();return}
  const href=t.tagName==='A'?(t.getAttribute('href')||''):'';
  if(href.startsWith('#')){e.preventDefault();if(d.pick){S.cur=d.pick;store.set('dse.cur',S.cur)}S.menu=false;S.sel=null;if(location.hash.slice(1)!==href.slice(1))location.hash=href.slice(1);else route();return}
  if(d.pick){S.cur=d.pick;store.set('dse.cur',S.cur);S.menu=false;S.sel=null;render();return}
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
  if(d.remove){const s=S.sheets.find(x=>x.id===d.remove);t.outerHTML='<span style="display:flex;gap:6px"><button class="btn sm" data-confirm="'+esc(d.remove)+'">Remove '+esc(s?s.name:'')+'?</button><button class="btn sm" data-cancel="1">Keep</button></span>';return}
  if(d.confirm){removeSheet(d.confirm);return}
  if(d.cancel){render();return}
  if(d.color&&S.conn){S.conn.color=d.color;const n=$('pf-name'),c=$('pf-combine');if(n)S.conn.name=n.value;if(c)S.conn.combine=c.checked;render();return}
  if(d.act==='connect'&&S.conn){connect();return}
});
document.addEventListener('submit',e=>{
  if(e.target.id==='connForm'){e.preventDefault();checkSheet($('sheet-link').value)}
  if(e.target.id==='cidForm'){e.preventDefault();const v=$('cid').value.trim();if(/\.apps\.googleusercontent\.com$/.test(v)){store.set('dse.clientId',v);tc=null;initGis();render()}else{S.authMsg='That doesn’t look like an OAuth client ID. It ends in .apps.googleusercontent.com.';render()}}
});
document.addEventListener('input',e=>{if(e.target.id==='pf-name'&&S.conn)S.conn.name=e.target.value;if(e.target.id==='pf-combine'&&S.conn)S.conn.combine=e.target.checked});
$('mshade').addEventListener('click',()=>{S.menu=false;renderShell()});
$('shade').addEventListener('click',()=>{S.sel=null;render()});
addEventListener('keydown',e=>{if(e.key==='Escape'&&(S.menu||S.sel)){S.menu=false;S.sel=null;render()}});
const ro=new ResizeObserver(()=>{if(S.view==='overview'){const {M}=model();if(M)drawChart(M.series)}});ro.observe($('chart'));

route();
initGis();
if(hasToken()&&S.sheets.length)syncAll();
})();
