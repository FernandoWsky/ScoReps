firebase.initializeApp(firebaseConfig);
const auth=firebase.auth(),db=firebase.firestore();
db.enablePersistence({synchronizeTabs:true}).catch(()=>{});
const $=s=>document.querySelector(s),app=$('#app');
const APP_VERSION='25';
const setT=t=>{document.title=t?t+' · ScoReps':'ScoReps';};
let installEvt=null;
const syncInstall=()=>{const b=document.querySelector('#instalar');if(b)b.hidden=!installEvt;};
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const fmt=s=>{s=Math.max(0,Math.round(s));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
const fmtD=s=>Math.floor(s/60)+':'+(s%60).toFixed(1).padStart(4,'0');
let user=null,unsub=[];
let EV='',MIS=[],ORG='',ORGS=[],ORGSPUB=[],MISREQ=[],ORGREQ=[];
const evHash=p=>'#/e/'+encodeURIComponent(EV)+(p?'/'+p:'');
const mail=()=>((user&&user.email)||'').toLowerCase();
const isSuper=()=>!!user&&mail()===ADMIN_EMAIL.toLowerCase();
const isVerified=()=>!!user&&(user.emailVerified===true||isSuper());
const rankLink=id=>location.origin+location.pathname+'#/e/'+id+'/ranking';
const juezLink=id=>location.origin+location.pathname+'#/e/'+id+'/unirse';
const orgDe=e=>ORGS.find(o=>o.id===(e&&e.organizacionId))||{};
const isOrgAdmin=o=>!!o&&(isSuper()||(o.admins||[]).includes(mail()));
const isEventAdmin=e=>!!e&&(isSuper()||(e.admins||[]).includes(mail())||isOrgAdmin(orgDe(e)));
const pubEv=e=>{const o=orgDe(e),d={nombre:e.nombre||'',banner:e.banner||'',pagado:e.pagado!==false,juezLink:e.juezLink===true,actualizado:Date.now()};if(o.id){d.logo=o.logo||'';d.orgNombre=o.nombre||'';}return d;};
const evRole=()=>{if(!user)return'';if(isSuper())return'super';const e=MIS.find(x=>x.id===EV);return e?(isEventAdmin(e)?'admin':'juez'):'';};
const isEvAdmin=()=>evRole()==='super'||evRole()==='admin';
const evPagado=()=>{if(isSuper())return true;const e=MIS.find(x=>x.id===EV);return !!e&&e.pagado!==false;};
const mezclaEventos=docs=>{const m=new Map(MIS.map(e=>[e.id,e]));docs.forEach(d=>m.set(d.id,{id:d.id,...d.data()}));MIS=[...m.values()];};
const cargaMIS=async()=>{MIS=[];if(!user||!user.email)return;try{if(isSuper()){mezclaEventos((await db.collection('eventos').get()).docs);}
  else{const qs=await Promise.all([
    db.collection('eventos').where('miembros','array-contains',mail()).get().catch(()=>null),
    db.collection('eventos').where('admins','array-contains',mail()).get().catch(()=>null)
  ]);mezclaEventos(qs.filter(Boolean).flatMap(s=>s.docs));}
  MIS.sort((a,b)=>(a.creado||0)-(b.creado||0));}catch(e){}};
const cargaORGS=async()=>{ORGS=[];if(!user||!user.email)return;const seen=new Set();
  try{const q=isSuper()?db.collection('organizaciones'):db.collection('organizaciones').where('miembros','array-contains',mail());const s=await q.get();s.docs.forEach(d=>{ORGS.push({id:d.id,...d.data()});seen.add(d.id);});}catch(e){}
  try{const ids=[...new Set(MIS.map(e=>e.organizacionId).filter(id=>id&&!seen.has(id)))];await Promise.all(ids.map(async id=>{try{const d=await db.collection('organizaciones').doc(id).get();if(d.exists){ORGS.push({id:d.id,...d.data()});seen.add(id);}}catch(e){}}));}catch(e){}
  ORGS.sort((a,b)=>(a.creado||0)-(b.creado||0)||String(a.nombre||'').localeCompare(String(b.nombre||'')));};
const cargaEventosOrgs=async()=>{if(!user)return;const orgs=ORGS.filter(o=>isSuper()||isOrgAdmin(o)||(o.miembros||[]).includes(mail()));
  await Promise.all(orgs.map(async o=>{try{const s=await db.collection('eventos').where('organizacionId','==',o.id).get();mezclaEventos(s.docs);}catch(e){}}));
  MIS.sort((a,b)=>(a.creado||0)-(b.creado||0));};
const sincronizaMiembrosOrg=async(orgId,{silencioso=true}={})=>{
  const o=ORGS.find(x=>x.id===orgId);if(!isOrgAdmin(o))return false;
  const miembros=[...new Set([...(o.miembros||[]),...(o.admins||[])].filter(Boolean))];if(!miembros.length)return false;
  try{
    const s=await db.collection('eventos').where('organizacionId','==',orgId).get(),pend=s.docs.filter(d=>{
      const m=d.data().miembros||[];return miembros.some(x=>!m.includes(x));
    });
    for(let i=0;i<pend.length;i+=400){const b=db.batch();pend.slice(i,i+400).forEach(d=>b.update(d.ref,{miembros:firebase.firestore.FieldValue.arrayUnion(...miembros)}));await b.commit();}
    if(pend.length&&!silencioso)toast('Acceso actualizado en '+pend.length+' competencia(s).');
    return pend.length>0;
  }catch(e){if(!silencioso)toast('No se pudo actualizar el acceso ('+(e.code||e.message)+').','err');return false;}
};
const orgPub=o=>({nombre:o.nombre||'',ubicacion:o.ubicacion||'',deporte:o.deporte||'',logo:o.logo||'',actualizado:Date.now()});
const espejaOrg=async o=>{if(!o||!o.id)return false;try{await db.collection('organizaciones_publicas').doc(o.id).set(orgPub(o),{merge:true});return true;}catch(e){return false;}};
const cargaORGSPUB=async()=>{ORGSPUB=[];try{const s=await db.collection('organizaciones_publicas').get();ORGSPUB=s.docs.map(d=>({id:d.id,...d.data()}));}catch(e){}ORGSPUB.sort((a,b)=>String(a.nombre||'').localeCompare(String(b.nombre||'')));};
const cargaSolicitudes=async()=>{MISREQ=[];ORGREQ=[];if(!user||!user.email)return;
  try{const s=await db.collection('solicitudes').where('uid','==',user.uid).get();MISREQ=s.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.creado||0)-(a.creado||0));}catch(e){}
  const admins=ORGS.filter(o=>(o.admins||[]).includes(mail()));
  try{const bloques=await Promise.all(admins.map(async o=>{try{const s=await db.collection('organizaciones').doc(o.id).collection('solicitudes').where('estado','==','pendiente').get();return s.docs.map(d=>({id:d.id,orgId:o.id,...d.data()}));}catch(e){return [];}}));ORGREQ=bloques.flat();}catch(e){}};
const cargaTodo=async()=>{await cargaMIS();await cargaORGS();await cargaEventosOrgs();await cargaORGSPUB();await cargaSolicitudes();};
const refrescaAuth=async()=>{if(!user)return false;try{await user.reload();}catch(e){}if(user.emailVerified)try{await user.getIdToken(true);}catch(e){}return !!user.emailVerified;};
const autoVerifica=async()=>{if(!user||user.emailVerified||isSuper()||document.hidden)return;if(await refrescaAuth()){await cargaTodo();toast('Correo verificado. Tus permisos ya están activos.');route();}};
const net=()=>document.body.classList.toggle('off',!navigator.onLine);
addEventListener('online',net);addEventListener('offline',net);net();

const TN={cap:'FOR TIME',amrap:'AMRAP',libre:'Sin tiempo'};
const bl=p=>p.bloques||[{tipo:'cap',cap:p.cap,rutina:p.rutina}];
const TT=b=>b.rutina.reduce((s,e)=>s+(e.reps||1),0);
const nulasRestan=p=>!!(p&&p.herramientas&&p.herramientas.nulasResta);
const repsNetas=(r,p)=>Math.max(0,(+r.reps||0)-(nulasRestan(p)?(+r.nulas||0):0));
const ptsR=(r,p)=>nulasRestan(p)?Math.round(repsNetas(r,p)/(r.total||TT(bl(p)[r.bloque||0]))*10000)/100:(r.pts??Math.round((+r.reps||0)/(r.total||TT(bl(p)[r.bloque||0]))*10000)/100);
const modo=p=>p.pun||'reps',uni=p=>modo(p)==='pct'?'pts':modo(p)==='maxtime'?'s':'reps';
const esMax=p=>modo(p)==='maxreps'||modo(p)==='maxtime';
const modoNombre=p=>modo(p)==='maxreps'?'Max Reps':modo(p)==='maxtime'?'Max Time':modo(p)==='pct'?'Porcentaje':'Repeticiones';
const val=(r,p)=>modo(p)==='pct'?ptsR(r,p):modo(p)==='maxtime'?Math.round(((+r.segundos||+r.reps||0)*100))/100:Math.round(repsNetas(r,p)*100)/100;
const tamEquipo=p=>Math.max(1,Math.floor(+((p||{}).tamEquipo)||1));
const nombreModalidad=n=>n===1?'Individual':n===2?'Parejas':n===3?'Tríos':n===4?'Cuartetos':'Equipo de '+n;
const claveEquipo=s=>String(s||'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').toLowerCase();
const idEquipo=(p,key)=>{let h=2166136261;for(const c of String(p.id)+'|'+key)h=Math.imul(h^c.charCodeAt(0),16777619);return 'equipo_'+(h>>>0).toString(36);};
const miembrosEntidad=a=>a&&Array.isArray(a.miembros)?a.miembros:(a?[a]:[]);
const fotoEntidad=(a,c='')=>{const ms=miembrosEntidad(a).filter(Boolean);if(ms.length<2)return av((ms[0]||a||{}).foto,c);const one=x=>x.foto?av(x.foto,c):`<span class="av avph ${c}">${esc(String(x.nombre||'?').trim().slice(0,1).toUpperCase())}</span>`;return `<span class="avatar-stack">${ms.slice(0,4).map(one).join('')}${ms.length>4?`<b>+${ms.length-4}</b>`:''}</span>`;};
const equiposCategoria=(D,p)=>{
  const size=tamEquipo(p),atletas=D.a||[];
  if(size===1)return{entidades:atletas.map(a=>({...a,miembros:[a],atletaIds:[a.id]})),incompletos:[]};
  const map=new Map(),incompletos=[];
  atletas.filter(a=>a.cat===p.nombre).forEach(a=>{const key=claveEquipo(a.equipoKey||a.equipo);if(!key){incompletos.push({nombre:a.nombre,cantidad:1,esperados:size});return;}const q=map.get(key)||{key,miembros:[]};q.miembros.push(a);map.set(key,q);});
  const entidades=[];for(const q of map.values()){
    if(q.miembros.length!==size){incompletos.push({nombre:q.miembros[0].equipoNombre||q.miembros[0].equipo||q.key,cantidad:q.miembros.length,esperados:size});continue;}
    const label=q.miembros[0].equipoNombre||q.miembros[0].equipo||q.key;
    entidades.push({id:idEquipo(p,q.key),grupo:true,equipoKey:q.key,equipoNombre:label,miembros:q.miembros,atletaIds:q.miembros.map(a=>a.id),nombre:q.miembros.map(a=>a.nombre).join(' + '),cat:p.nombre});
  }
  return{entidades,incompletos};
};
const fmtS=s=>s>=60&&s%60===0?s/60+'min':s+'s';
const fmtMs=ms=>Math.floor(ms/60000)+':'+String(Math.floor(ms%60000/1000)).padStart(2,'0')+'.'+String(Math.floor(ms%1000)).padStart(3,'0');
const fr=x=>Math.round(x*10)/10;
const U={s:1,sg:1,seg:1,segs:1,segundos:1,min:60,mins:60,minutos:60,m:60};
const pl=(l,noReps)=>{const s=l.trim(),lead=s.match(/^(\d+(?:[.,]\d+)?)\s+(.+)$/);if(lead)return{nombre:lead[2].trim(),reps:parseFloat(lead[1].replace(',','.'))};const m=s.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s*([a-zA-Z]+)?$/);if(!m)return noReps&&s?{nombre:s,reps:0}:null;const n=parseFloat(m[2].replace(',','.')),u=(m[3]||'').toLowerCase();if(u&&!U[u])return null;return u?{nombre:m[1].trim(),seg:n*U[u]}:{nombre:m[1].trim(),reps:n};};
const pr=(l,noReps)=>{const [a,b]=l.split(/[\/|]/),e=pl(a,noReps);if(!e)return null;if(b){const c=pl(b);if(!c)return null;e.castigo=c;}return e;};
const ser=e=>e.max?e.nombre:e.nombre+(e.reps?' '+e.reps:e.seg?' '+fmtS(e.seg):'')+(e.castigo?' / '+e.castigo.nombre+(e.castigo.reps?' '+e.castigo.reps:e.castigo.seg?' '+fmtS(e.castigo.seg):''):'');
const foto=f=>new Promise((ok,no)=>{const i=new Image();i.onload=()=>{const c=document.createElement('canvas'),s=Math.min(i.width,i.height),z=200;c.width=c.height=z;c.getContext('2d').drawImage(i,(i.width-s)/2,(i.height-s)/2,s,s,0,0,z,z);URL.revokeObjectURL(i.src);ok(c.toDataURL('image/jpeg',.7));};i.onerror=()=>no(new Error('imagen'));i.src=URL.createObjectURL(f);});
const bannerFoto=f=>new Promise((ok,no)=>{const i=new Image();i.onload=()=>{const z=Math.min(1,900/i.width,600/i.height),w=Math.round(i.width*z),h=Math.round(i.height*z);const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(i,0,0,w,h);URL.revokeObjectURL(i.src);ok(c.toDataURL('image/jpeg',.7));};i.onerror=()=>no(new Error('imagen'));i.src=URL.createObjectURL(f);});
const av=(x,c,at)=>x?`<img class="av ${c||''}" src="${x}" alt=""${at?' '+at:''}>`:'';
const cabecera=(ev,org)=>{const b=ev.banner?`<div class="bn"><img src="${esc(ev.banner)}" alt=""></div>`:'';const l=ev.logo?`<img class="evlogo" data-tint src="${esc(ev.logo)}" alt="">`:'';const vivo=ev.pagado!==false&&ev.juezLink===true?'<span class="badge live"><i></i>En vivo</span>':'';return `<div class="evhead${b?'':' nobn'}">${b}<div class="evid">${l}<div class="evtx"><div class="evt">${esc(ev.nombre||'')}</div><div class="evorgline">${org?`<div class="evorg">${esc(org)}</div>`:''}${vivo}</div></div></div></div>`;};
let pref={v:1,s:0,c:0};try{pref={...pref,...JSON.parse(localStorage.getItem('jc')||'{}')};}catch(e){}
const aplicaPref=()=>{try{localStorage.setItem('jc',JSON.stringify(pref));}catch(e){}document.body.classList.toggle('calm',!!pref.c);};
document.body.classList.toggle('calm',!!pref.c);
let ac;const beep=(f,d)=>{if(!pref.s)return;try{const A=window.AudioContext||window.webkitAudioContext;ac=ac||new A();ac.resume&&ac.resume();const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=f;g.gain.value=.07;o.connect(g);g.connect(ac.destination);o.start();o.stop(ac.currentTime+d);}catch(e){}};
const vib=p=>{if(pref.v&&navigator.vibrate)navigator.vibrate(p);};
const fpHTML=(mod)=>`<div class="fp${mod?' '+mod:''}"${mod==='banner'?' data-size="banner"':''}><img class="av lg" alt="" hidden><label class="file"><span>${mod==='banner'?'Elegir banner':'Elegir foto'}</span><input type="file" accept="image/*"></label><button type="button" class="sec qf" hidden>Quitar ${mod==='banner'?'banner':'foto'}</button></div>`;
const fpSet=(c,v)=>{const bn=c.dataset.size==='banner';c.dataset.v=v||'';const i=c.querySelector('img'),l=c.querySelector('label'),b=c.querySelector('.qf');i.hidden=!v;if(v)i.src=v;l.classList.toggle('ok',!!v);l.querySelector('span').textContent=v?(bn?'Banner listo · tocar para cambiar':'Foto lista · tocar para cambiar'):(bn?'Elegir banner':'Elegir foto');b.hidden=!v;if(!v)c.querySelector('input').value='';};
const domColor=src=>new Promise(ok=>{const i=new Image();i.onload=()=>{try{const c=document.createElement('canvas');c.width=c.height=32;const x=c.getContext('2d');x.drawImage(i,0,0,32,32);const d=x.getImageData(0,0,32,32).data,bk=new Map();let best=null,ar=0,ag=0,ab=0,an=0;for(let k=0;k<d.length;k+=4){const a=d[k+3];if(a<128)continue;const r=d[k],g=d[k+1],b=d[k+2],mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(r+g+b)/3;ar+=r;ag+=g;ab+=b;an++;if(l>246||l<12)continue;const key=(r>>5)+','+(g>>5)+','+(b>>5),w=1+(mx-mn)/20,cur=bk.get(key)||{r:0,g:0,b:0,w:0,n:0};cur.r+=r*w;cur.g+=g*w;cur.b+=b*w;cur.w+=w;cur.n++;bk.set(key,cur);}for(const v of bk.values()){const sc=v.w*(1+Math.min(1,v.n/48));if(!best||sc>best.s)best={s:sc,r:v.r/v.w,g:v.g/v.w,b:v.b/v.w};}if(!best&&an)best={r:ar/an,g:ag/an,b:ab/an};if(!best)return ok(null);ok([best.r,best.g,best.b]);}catch(e){ok(null);}};i.onerror=()=>ok(null);i.src=src;});
const rgb=c=>`rgb(${c.map(v=>Math.max(0,Math.min(255,Math.round(v)))).join(',')})`;
const mixC=(c,t,n=255)=>c.map(v=>Math.round(v*(1-t)+n*t));
const heroBg=async(el,src)=>{if(!el||!src)return;const c=await domColor(src);if(!c)return;const avg=(c[0]+c[1]+c[2])/3,base=(Math.max(...c)-Math.min(...c)<10&&(avg<36||avg>246))?[111,106,97]:c,lum=(.299*base[0]+.587*base[1]+.114*base[2])/255,f=lum>.03?Math.min(2.6,.34/lum):1,top=base.map(v=>Math.max(10,Math.min(210,Math.round(v*f)))),bot=top.map(v=>Math.round(v*.4));el.style.background=`linear-gradient(135deg,${rgb(top)} 0%,${rgb(bot)} 100%)`;};
const tintCache=new Map();
const pintaLogo=(root=document)=>{const scope=root&&root.querySelectorAll?root:document;scope.querySelectorAll('img[data-tint]').forEach(img=>{const src=img.getAttribute('src');if(!src||img.dataset.tintSrc===src)return;img.dataset.tintSrc=src;const go=c=>{if(!c)return;const avg=(c[0]+c[1]+c[2])/3,dark=Math.max(...c)-Math.min(...c)<12&&avg<55,base=dark?mixC(c,.65):mixC(c,.1);img.style.background=rgb(base);img.style.borderColor=rgb(mixC(base,.45));};if(tintCache.has(src)){go(tintCache.get(src));return;}domColor(src).then(c=>{tintCache.set(src,c);go(c);}).catch(()=>{});});};
const calc=(D,sel,cat,blk)=>{
  const A=id=>D.a.find(a=>a.id===id)||{},cc=r=>r.cat||A(r.atletaId).cat||'Sin categoría';
  const ps=sel==='total'?D.p:D.p.filter(p=>p.id===sel),m={},todo=blk==='all'||sel==='total';
  ps.forEach((p,pi)=>D.r.filter(r=>r.pruebaId===p.id&&(!cat||cc(r)===cat)&&(todo||(r.bloque||0)===+blk)).forEach(r=>{
    const ids=r.atletaIds||[r.atletaId],o=m[r.atletaId]=m[r.atletaId]||{id:r.atletaId,atletaIds:ids,miembros:ids.map(A),equipoNombre:r.equipoNombre||'',n:r.nombre||A(r.atletaId).nombre,s:0,t:0,nu:0,k:0,d:[],pt:[],pr:new Set()};
    const v=val(r,p);o.s+=v;o.t+=r.tiempo||0;o.nu+=r.nulas||0;if(r.done)o.k++;if(r.det)o.d.push(r.det);o.pt.push([pi*100+(r.bloque||0),v]);o.pr.add(p.id);}));
  const us=[...new Set(ps.map(uni))],u=us.length===1?us[0]:'pts';
  const rows=Object.values(m).map(o=>({...o,s:Math.round(o.s*100)/100,t:Math.round(o.t*10)/10,nb:todo?[...o.pr].reduce((x,id)=>x+bl(D.p.find(p=>p.id===id)).length,0):1})).sort((a,b)=>b.s-a.s||a.t-b.t);
  const pos=[];rows.forEach((o,i)=>pos.push(!i||o.s!==rows[i-1].s||o.t!==rows[i-1].t?i+1:pos[i-1]));
  return {rows,pos,u,A};
};
const exportar=async(D,pid)=>{
  if(!window.XLSX){try{await new Promise((ok,no)=>{const sc=document.createElement('script');sc.src='https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';sc.onload=ok;sc.onerror=no;document.head.appendChild(sc);});}catch(e){return toast('Para exportar necesitas internet.','err');}}
  const X=window.XLSX,wb=X.utils.book_new(),used=new Set(),A=id=>D.a.find(a=>a.id===id)||{};
  const nm=t=>{const b=t.replace(/[\\\/?*\[\]:]/g,' ').trim().slice(0,27);let n=b,i=2;while(used.has(n.toLowerCase()))n=b.slice(0,25)+' '+i++;used.add(n.toLowerCase());return n;};
  (pid?D.p.filter(p=>p.id===pid):D.p).forEach(p=>{
    const max=esMax(p),{rows,pos,u}=calc(D,p.id,'','all');
      X.utils.book_append_sheet(wb,X.utils.json_to_sheet(rows.map((o,i)=>{const ms=(o.atletaIds||[o.id]).map(A);return {Lugar:pos[i],Atleta:o.n,Equipo:o.equipoNombre||'',Integrantes:ms.map(a=>a.nombre).filter(Boolean).join(' + '),Club:[...new Set(ms.map(a=>a.club).filter(Boolean))].join(' / '),Origen:[...new Set(ms.map(a=>a.lugar).filter(Boolean))].join(' / '),Modalidad:modoNombre(p),[max?'Marca ('+u+')':'Puntaje ('+u+')']:o.s,'Tiempo total (s)':o.t,Nulas:o.nu,Etapas:o.k+'/'+o.nb,Desglose:o.pt.sort((x,y)=>x[0]-y[0]).map(x=>Math.round(x[1]*100)/100).join(' + ')};})),nm('Ranking '+p.nombre));
    const det=D.r.filter(r=>r.pruebaId===p.id).map(r=>{const b=bl(p)[r.bloque||0]||{};return {Atleta:r.nombre,Etapa:max?modoNombre(p):(r.bloque||0)+1,Tipo:max?modoNombre(p):(TN[b.tipo]||''),Modalidad:modoNombre(p),Marca:val(r,p),Unidad:uni(p),Repeticiones:r.reps||0,Segundos:r.segundos??'','Tiempo (s)':r.tiempo||0,Nulas:r.nulas||0,Rupturas:r.rompe||0,Estado:r.done?(r.completo?'Completa':'Terminada'):'En curso',Juez:r.juez||'',Fecha:r.fin?new Date(r.fin).toLocaleString('es-MX'):''};});
    X.utils.book_append_sheet(wb,X.utils.json_to_sheet(det),nm('Detalle '+p.nombre));
  });
  if(!wb.SheetNames.length)return toast('No hay categorías que exportar.','err');
  const pn=pid?(D.p.find(p=>p.id===pid)||{}).nombre:'';
  X.writeFile(wb,'resultados'+(pn?' '+pn:'')+'.xlsx');
};
const IC={trophy:'<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
timer:'<path d="M10 2h4M12 14l3-3"/><circle cx="12" cy="14" r="8"/>',
user:'<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
sliders:'<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
out:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
in:'<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/>',
undo:'<path d="M3 7v6h6M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
skip:'<path d="M5 4l10 8-10 8V4zM19 5v14"/>',
stop:'<rect x="5" y="5" width="14" height="14" rx="2"/>',
ban:'<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
volume:'<path d="M11 5L6 9H2v6h4l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M19 5a9 9 0 0 1 0 14"/>',
phone:'<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M3 8v8M21 8v8"/>',
plus:'<path d="M12 5v14M5 12h14"/>',
chev:'<path d="M9 18l6-6-6-6"/>',
search:'<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
calendar:'<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
building:'<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M8 10h.01M16 10h.01M8 14h.01M16 14h.01"/>',
download:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
alert:'<path d="M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
link:'<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
qr:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM21 14v3M14 21h3M21 21h.01"/>',
menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
x:'<path d="M18 6L6 18M6 6l12 12"/>',
help:'<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2-3 4M12 17h.01"/>',
shield:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
check:'<path d="M20 6L9 17l-5-5"/>'};
const ic=(n,c)=>`<svg class="ic ${c||''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;
const emails=v=>[...new Set(String(v||'').split(/[\s,;]+/).map(x=>x.trim().toLowerCase()).filter(x=>x.includes('@')))];
const maskMail=e=>{e=String(e||'');const i=e.indexOf('@');return i<1?e:e.slice(0,1)+'***@'+e.slice(i+1);};
const accionCorreo=()=>({url:location.origin+location.pathname,handleCodeInApp:false});
const reenviarVerificacion=async()=>{if(!user)return;try{await user.sendEmailVerification(accionCorreo());toast('Correo reenviado a '+maskMail(mail()));}catch(x){toast('No se pudo reenviar ('+(x.code||x.message)+').','err');}};
const verifyBanner=()=>user&&!isVerified()?`<div class="desc vb"><b>Confirma tu correo</b><p>Te enviamos un enlace a ${esc(maskMail(mail()))}. En cuanto lo confirmes, tus permisos se activan solos: no necesitas volver a registrarte.</p><button class="sec" id="rever">Reenviar correo</button></div>`:'';
function verifica(){
  setT('Verifica tu correo');
  app.innerHTML=nav()+`<div class="wrap"><div class="verifybox"><h2>Confirma tu correo</h2>
    <p class="sub">Enviamos un enlace a <b>${esc(maskMail(mail()))}</b>. Ábrelo y confirma tu cuenta para entrar a atletas, categorías, organizaciones y jueceo.</p>
    <p class="sub">La app detecta la confirmación automáticamente. Si el correo se abrió en otro dispositivo, vuelve a esta pestaña o abre la app otra vez.</p>
    <button class="sec" id="rever">Reenviar correo</button>
    <p class="sub"><a href="#/competencias">Ver competencias públicas</a> · <a href="#" id="vout">Cerrar sesión</a></p></div></div>`;
  const r=$('#rever');if(r)r.onclick=reenviarVerificacion;
  const o=$('#vout');if(o)o.onclick=e=>{e.preventDefault();auth.signOut();};
}
const pplHTML=(key,title,list)=>`<div class="lab">${title}</div><div class="pplwrap" data-ppl="${key}"><div class="pplchips">${(list||[]).filter(Boolean).map(m=>`<span class="pp" data-mail="${esc(m)}">${esc(maskMail(m))}<button type="button" class="ppx" aria-label="Quitar">✕</button></span>`).join('')}</div><div class="padd"><input class="ppin" type="email" placeholder="Correo para agregar" autocomplete="off"><button type="button" class="sec ppbtn">Agregar</button></div></div>`;
const setupPpl=scope=>{scope.querySelectorAll('[data-ppl]').forEach(w=>{const chips=w.querySelector('.pplchips'),inp=w.querySelector('.ppin');const add=()=>{const v=inp.value.trim().toLowerCase();if(!emails(v).length)return toast('Escribe un correo válido','err');if([...chips.querySelectorAll('[data-mail]')].some(x=>x.dataset.mail===v)){inp.value='';return;}chips.insertAdjacentHTML('beforeend',`<span class="pp" data-mail="${esc(v)}">${esc(maskMail(v))}<button type="button" class="ppx" aria-label="Quitar">✕</button></span>`);inp.value='';};w.querySelector('.ppbtn').onclick=add;inp.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();add();}});w.addEventListener('click',e=>{const x=e.target.closest('.ppx');if(x)x.closest('.pp').remove();});});};
const pplList=(scope,key)=>[...scope.querySelectorAll('[data-ppl="'+key+'"] [data-mail]')].map(x=>x.dataset.mail);

// ---------- Avisos y confirmaciones propios ----------
let toastTimer=null;
const toast=(msg,kind)=>{
  let t=document.getElementById('toast');
  if(!t){t=document.createElement('div');t.id='toast';t.setAttribute('role','status');document.body.appendChild(t);}
  t.className='toast show'+(kind?' '+kind:'');
  t.innerHTML=(kind==='err'?'<b>!</b> ':'')+esc(msg).replace(/\n/g,'<br>');
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>{t.classList.remove('show');},String(msg).length>90?6500:4200);
};
const modalBox=(html,onClose)=>{
  const wrap=document.createElement('div');wrap.className='modal';
  wrap.innerHTML=`<div class="mbox" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(wrap);document.body.classList.add('modal-open');
  const close=()=>{document.removeEventListener('keydown',key);wrap.remove();if(!document.querySelector('.modal'))document.body.classList.remove('modal-open');if(onClose)onClose();};
  const key=e=>{if(e.key==='Escape'){e.preventDefault();close();}};
  wrap.addEventListener('click',e=>{if(e.target===wrap)close();});
  wrap.querySelectorAll('[data-close]').forEach(b=>b.onclick=close);
  document.addEventListener('keydown',key);
  setTimeout(()=>{const f=wrap.querySelector('input:not([type=hidden]),select,textarea');if(f)f.focus();},40);
  return {wrap,body:wrap.querySelector('.mbox'),close};
};
const ask=(msg,o={})=>new Promise(res=>{
  let done=false;
  const B=modalBox(`<h3>${esc(o.title||'Confirmar')}</h3><p class="msub">${esc(msg).replace(/\n/g,'<br>')}</p><div class="mrow"><button class="sec" data-no>${esc(o.cancel||'Cancelar')}</button><button class="${o.danger?'btn-danger':''}" data-yes>${esc(o.ok||'Aceptar')}</button></div>`,()=>{if(!done){done=true;res(false);}});
  const fin=v=>{if(done)return;done=true;document.removeEventListener('keydown',key);B.close();res(v);};
  const key=e=>{if(e.key==='Enter'){e.preventDefault();fin(true);}};
  B.body.querySelector('[data-no]').onclick=()=>fin(false);
  B.body.querySelector('[data-yes]').onclick=()=>fin(true);
  document.addEventListener('keydown',key);
  setTimeout(()=>B.body.querySelector('[data-yes]').focus(),60);
});
const showLink=(title,url,msg)=>{
  const B=modalBox(`<div class="mhead"><h3>${esc(title)}</h3><button class="x" data-close aria-label="Cerrar">✕</button></div><p class="msub">${esc(msg||'Copia el enlace:')}</p><input class="linkin" readonly value="${esc(url)}"><div class="mrow"><button class="sec" data-close>Cerrar</button><button data-copy>Copiar</button></div>`);
  const inp=B.body.querySelector('.linkin');
  B.body.querySelector('[data-copy]').onclick=()=>{inp.focus();inp.select();inp.setSelectionRange(0,99999);try{document.execCommand('copy');toast('Copiado');}catch(e){toast('Mantén presionado el texto para copiarlo','err');}};
  setTimeout(()=>{inp.focus();inp.select();},80);
};
const copyText=async(txt,msg,title)=>{
  try{await navigator.clipboard.writeText(txt);toast(msg||'Enlace copiado');return true;}
  catch(e){showLink(title||'Copiar enlace',txt,'El navegador no dejó copiar solo. Mantén presionado el texto y elige Copiar.');return false;}
};

// ---------- QR para compartir el ranking ----------
let qrLoad=null;
const cargarQR=()=>window.qrcode?Promise.resolve(window.qrcode):(qrLoad=qrLoad||new Promise((ok,no)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js';s.onload=()=>window.qrcode?ok(window.qrcode):no(new Error('qr'));s.onerror=()=>{qrLoad=null;no(new Error('qr'));};document.head.appendChild(s);}));
const compartir=(titulo,url,after)=>{
  let usado=false;
  const listo=()=>{if(!usado){usado=true;if(after)after();}};
  const B=modalBox(`<div class="mhead"><h3>Compartir</h3><button class="x" data-close aria-label="Cerrar">✕</button></div>
    <div class="share"><div class="qrh" id="qrh"><span class="sub">Generando QR…</span></div>
    <b class="shn">${esc(titulo)}</b><p class="sub shu">${esc(url)}</p>
    <div class="mrow"><button class="sec" data-copy>Copiar enlace</button><button data-open>Abrir ranking</button></div>
    ${navigator.share?'<button class="sec" data-share>Compartir…</button>':''}</div>`);
  const qh=B.body.querySelector('#qrh');
  cargarQR().then(Q=>{const q=Q(0,'M');q.addData(url);q.make();return q.createDataURL(6,2);}).then(src=>{if(!document.body.contains(qh))return;const img=new Image();img.src=src;img.alt='QR del ranking';qh.innerHTML='';qh.appendChild(img);}).catch(()=>{if(document.body.contains(qh))qh.innerHTML='<span class="sub">No se pudo crear el QR. Usa el enlace de abajo.</span>';});
  B.body.querySelector('[data-copy]').onclick=()=>{copyText(url);listo();};
  B.body.querySelector('[data-open]').onclick=()=>{window.open(url,'_blank');listo();};
  const sh=B.body.querySelector('[data-share]');
  if(sh)sh.onclick=()=>{navigator.share({title:titulo,url}).then(listo).catch(()=>{});};
};

// ---------- Menú de acciones por evento ----------
let menuAbierto=null;
const cerrarMenus=()=>{if(menuAbierto){menuAbierto.remove();menuAbierto=null;}};
const abrirMenu=(btn,items)=>{
  cerrarMenus();
  const m=document.createElement('div');m.className='emenu';m.setAttribute('role','menu');
  m.innerHTML=items.map(it=>it.sep?'<div class="esep"></div>':`<button role="menuitem" data-act="${it.k}" class="${it.danger?'danger':''}">${ic(it.ic||'chev')}<span>${esc(it.t)}</span></button>`).join('');
  document.body.appendChild(m);menuAbierto=m;
  const r=btn.getBoundingClientRect(),W=Math.min(264,window.innerWidth-16);
  m.style.width=W+'px';
  const h=m.offsetHeight;
  let top=r.bottom+6,left=Math.min(window.innerWidth-W-8,Math.max(8,r.right-W));
  if(top+h>window.innerHeight-8)top=Math.max(8,r.top-h-6);
  m.style.left=left+'px';m.style.top=top+'px';
  m.onclick=e=>{const b=e.target.closest('[data-act]');if(!b)return;const it=items.find(x=>x.k===b.dataset.act);cerrarMenus();if(it&&it.fn)it.fn();};
  requestAnimationFrame(()=>m.classList.add('on'));
};
document.addEventListener('click',e=>{if(menuAbierto&&!e.target.closest('.emenu')&&!e.target.closest('[data-menu],#orgMenu'))cerrarMenus();},true);
addEventListener('scroll',cerrarMenus,{passive:true});
addEventListener('resize',cerrarMenus);

// ---------- Estados y estados vacíos ----------
const estadoEv=e=>{
  if(e.pagado===false)return '<span class="badge warn">Pendiente</span>';
  return '<span class="badge ok">Pagado</span>'+(e.juezLink===true?'<span class="badge live"><i></i>En vivo</span>':'');
};
async function cambiarVivo(id,val){
  const ev=MIS.find(x=>x.id===id)||{},pub=pubEv({...ev,juezLink:val});
  try{const b=db.batch();b.update(db.collection('eventos').doc(id),{juezLink:val});b.set(db.collection('eventos_publicos').doc(id),pub,{merge:true});await b.commit();}
  catch(x){toast('No se pudo cambiar En vivo ('+(x.code||x.message)+').','err');return false;}
  await cargaTodo();toast(val?'En vivo activado':'En vivo apagado');return true;
}
async function borrarOrg(id){
  const o=ORGS.find(x=>x.id===id)||{},n=MIS.filter(e=>e.organizacionId===id).length;
  if(n){toast('Esta organización tiene '+n+' competencia(s). Bórralas primero desde Mis competencias.','err');return false;}
  if(!(await ask('¿Borrar la organización "'+(o.nombre||'')+'"? Esta acción no se puede deshacer.',{title:'Borrar organización',ok:'Borrar',danger:true})))return false;
  try{
    const ss=await db.collection('solicitudes').where('orgId','==',id).get().catch(()=>null);
    if(ss&&!ss.empty){
      for(let i=0;i<ss.docs.length;i+=400){const b=db.batch();ss.docs.slice(i,i+400).forEach(d=>b.delete(d.ref));await b.commit();}
    }
    const sub=await db.collection('organizaciones').doc(id).collection('solicitudes').get().catch(()=>null);
    if(sub&&!sub.empty){
      for(let i=0;i<sub.docs.length;i+=400){const b=db.batch();sub.docs.slice(i,i+400).forEach(d=>b.delete(d.ref));await b.commit();}
    }
    await db.collection('organizaciones').doc(id).delete();
    await db.collection('organizaciones_publicas').doc(id).delete().catch(()=>{});
  }
  catch(x){toast('No se pudo borrar ('+(x.code||x.message)+').','err');return false;}
  await cargaTodo();toast('Organización borrada');return true;
}
const empty=(icon,title,text,cta)=>`<div class="empty"><div class="eic">${ic(icon)}</div><b>${esc(title)}</b><p>${esc(text)}</p>${cta||''}</div>`;

// ---------- Acciones compartidas de eventos ----------
async function borrarEvento(id){
  const ev=MIS.find(x=>x.id===id)||{};
  if(!(await ask('¿Borrar la competencia "'+(ev.nombre||'')+'" y TODOS sus atletas, categorías y resultados? No se puede deshacer.',{title:'Borrar competencia',ok:'Borrar',danger:true})))return false;
  try{
    for(const c of ['atletas','pruebas','resultados']){const sn=await db.collection(c).where('evento','==',id).get();for(let i=0;i<sn.docs.length;i+=400){const b=db.batch();sn.docs.slice(i,i+400).forEach(d=>b.delete(d.ref));await b.commit();}}
    const b=db.batch();b.delete(db.collection('eventos_publicos').doc(id));b.delete(db.collection('eventos').doc(id));await b.commit();
  }catch(x){toast('No se pudo borrar ('+(x.code||x.message)+').','err');return false;}
  await cargaTodo();toast('Competencia eliminada');return true;
}
async function cambiarPago(id,val){
  const ev=MIS.find(x=>x.id===id)||{},pub=pubEv({...ev,pagado:val});
  try{const b=db.batch();b.set(db.collection('eventos').doc(id),{pagado:val,pago:{estado:val?'pagado':'pendiente',fecha:Date.now(),por:mail()}},{merge:true});b.set(db.collection('eventos_publicos').doc(id),pub,{merge:true});await b.commit();}
  catch(x){toast('No se pudo actualizar el pago ('+(x.code||x.message)+').','err');return false;}
  await cargaTodo();toast(val?'Competencia marcada como pagada':'Competencia marcada como pendiente');return true;
}

// ---------- Menú único de acciones por competencia ----------
const menuEvento=(e,refrescar=route)=>{
  const soyAdmin=isEventAdmin(e),pagado=e.pagado!==false,base='#/e/'+e.id;
  const L=[
    {k:'abrir',t:soyAdmin?'Administrar competencia':'Juzgar',ic:'chev',fn:()=>location.hash=base+(soyAdmin?'/categorias':'/juez')},
    {k:'rank',t:'Ver ranking',ic:'trophy',fn:()=>location.hash=base+'/ranking'},
    {k:'atl',t:'Ver atletas',ic:'users',fn:()=>location.hash=base+'/atletas'}
  ];
  if(soyAdmin&&pagado)L.push({k:'juzgar',t:'Juzgar',ic:'timer',fn:()=>location.hash=base+'/juez'});
  if(soyAdmin&&pagado)L.push({sep:1},
    {k:'cat',t:'Categorías',ic:'sliders',fn:()=>location.hash=base+'/categorias'},
    {k:'jue',t:'Jueces',ic:'users',fn:()=>location.hash=base+'/jueces'},
    {k:'res',t:'Resultados',ic:'trophy',fn:()=>location.hash=base+'/resultados'}
  );
  L.push({sep:1},
    {k:'qr',t:'Compartir ranking (QR)',ic:'qr',fn:()=>compartir(e.nombre||'Ranking',rankLink(e.id))},
    {k:'cp',t:'Copiar enlace del ranking',ic:'link',fn:()=>copyText(rankLink(e.id))}
  );
  if(soyAdmin&&e.juezLink)L.push({k:'uj',t:'Copiar enlace para jueces',ic:'users',fn:()=>copyText(juezLink(e.id),'Enlace para jueces copiado')});
  if(soyAdmin&&pagado)L.push({k:'live',t:e.juezLink?'Apagar En vivo':'Activar En vivo',ic:'timer',fn:async()=>{if(await cambiarVivo(e.id,e.juezLink!==true))refrescar();}});
  if(soyAdmin&&!pagado)L.push({k:'pg',t:'Activar / pagar competencia',ic:'alert',fn:()=>location.hash=base+'/pago'});
  if(isSuper()&&!pagado)L.push({k:'ok',t:'Marcar como pagada',ic:'trophy',fn:async()=>{if(await ask('¿Marcar esta competencia como pagada y desbloquear su administración?',{title:'Marcar pagada',ok:'Marcar pagada'})){await cambiarPago(e.id,true);refrescar();}}});
  if(soyAdmin)L.push({k:'ed',t:'Editar competencia',ic:'sliders',fn:()=>eventoModal({ev:e,onSaved:refrescar})});
  if(isSuper())L.push({sep:1},{k:'del',t:'Borrar competencia',ic:'ban',danger:true,fn:async()=>{if(await borrarEvento(e.id))refrescar();}});
  return L;
};

// ---------- Crear / editar evento en su propio cuadro ----------
function eventoModal({ev=null,orgId='',onSaved=null}={}){
  if(!isVerified())return verifica();
  const sup=isSuper(),esEdit=!!ev,orgsPermitidas=sup?ORGS:ORGS.filter(isOrgAdmin);
  if(esEdit&&!isEventAdmin(ev)){toast('Solo un administrador de la organización puede editar esta competencia.','err');return;}
  if(!esEdit&&!orgsPermitidas.length){toast('Solo un administrador puede crear competencias. Solicita el rol de administrador de una organización.','err');return;}
  if(orgId&&!sup&&!orgsPermitidas.some(o=>o.id===orgId)){toast('Solo un administrador de la organización puede crear eventos.','err');return;}
  if(!ORGS.length){toast('Primero crea una organización','err');location.hash='#/organizaciones';return;}
  const oid0=ev?(ev.organizacionId||''):(orgId||''),puedeOrg=sup||(!esEdit&&!orgId),orgsSelect=sup?ORGS:orgsPermitidas;
  const opc=orgsSelect.map(o=>`<option value="${o.id}"${o.id===oid0?' selected':''}>${esc(o.nombre)}</option>`).join('');
  const B=modalBox(`<div class="mhead"><h3>${esEdit?'Editar competencia':'Crear competencia'}</h3><button type="button" class="x" data-close aria-label="Cerrar">✕</button></div>
    <form id="fevm">
      ${puedeOrg?`<div class="lab">Organización</div><select name="o" required><option value="">— Elegir organización —</option>${opc}</select>`:`<p class="sub">Organización: <b>${esc((ORGS.find(o=>o.id===oid0)||{}).nombre||'')}</b></p><input type="hidden" name="o" value="${esc(oid0)}">`}
      <div class="lab">Nombre de la competencia</div><input name="n" placeholder="Ej. Copa de Primavera 2026" required value="${esc((ev&&ev.nombre)||'')}" autocomplete="off">
      ${sup?pplHTML('adm','Administradores (opcional)',(ev&&ev.admins)||[]):''}
      <div class="mrow"><button type="button" class="sec" data-close>Cancelar</button><button type="submit" id="fevok">${esEdit?'Guardar cambios':'Crear competencia'}</button></div>
    </form>`);
  const form=B.body.querySelector('#fevm');
  setupPpl(B.body);
  form.onsubmit=async e=>{
    e.preventDefault();
    const f=e.target,n=f.n.value.trim(),oid=f.o.value,btn=form.querySelector('#fevok');
    if(!n)return toast('Escribe el nombre de la competencia','err');
    btn.disabled=true;
    if(esEdit){
      const old=MIS.find(x=>x.id===ev.id)||ev,a=sup?[...new Set([mail(),...pplList(form,'adm')])]:(old.admins||[]);
      const dato={nombre:n,admins:a,miembros:[...new Set([...(old.miembros||[]),...a])]};
      if(sup){if(!oid){btn.disabled=false;return toast('Elige una organización','err');}dato.organizacionId=oid;}
      else if(old.organizacionId)dato.organizacionId=old.organizacionId;
      const pub=pubEv({...old,nombre:n,organizacionId:(sup&&oid)?oid:old.organizacionId});
      btn.textContent='Guardando…';
      try{const b=db.batch();b.set(db.collection('eventos').doc(ev.id),dato,{merge:true});b.set(db.collection('eventos_publicos').doc(ev.id),pub,{merge:true});await b.commit();}
      catch(x){btn.disabled=false;btn.textContent='Guardar cambios';return toast('No se pudo guardar la competencia ('+(x.code||x.message)+').','err');}
      B.close();await cargaTodo();toast('Competencia actualizada');if(onSaved)onSaved();else route();return;
    }
    if(!oid){btn.disabled=false;return toast('Elige una organización','err');}
    const a=sup?pplList(form,'adm'):[mail()],admins=[...new Set([mail(),...a])],org=ORGS.find(o=>o.id===oid),miembros=[...new Set([...(org&&org.miembros||[]),...(org&&org.admins||[]),...admins])];
    btn.textContent='Creando…';
    let ref;
    try{ref=await db.collection('eventos').add({nombre:n,organizacionId:oid,admins,miembros,creado:Date.now(),pagado:sup,pago:{estado:sup?'pagado':'pendiente',fecha:sup?Date.now():null}});
      await db.collection('eventos_publicos').doc(ref.id).set(pubEv({nombre:n,organizacionId:oid,banner:'',pagado:sup,juezLink:false}));}
    catch(x){if(ref)await db.collection('eventos').doc(ref.id).delete().catch(()=>{});btn.disabled=false;btn.textContent='Crear competencia';return toast('No se pudo crear la competencia ('+(x.code||x.message)+').'+(x.code==='permission-denied'?' Verifica tu correo.':''),'err');}
    B.close();await cargaTodo();
    if(sup){toast('Competencia creada');if(onSaved)onSaved();else route();return;}
    location.hash='#/e/'+ref.id+'/pago';
  };
}
function orgModal({org=null,onSaved=null}={}){
  const esEdit=!!org;
  if(!esEdit&&!isVerified())return verifica();
  const sports=['Calistenia','Fitness funcional','CrossFit','Halterofilia','Powerlifting','Gimnasia','Atletismo','Hyrox / fitness race','Otro'],sportRaw=(org&&org.deporte)||'Calistenia',sport=sportRaw==='Cross training'?'CrossFit':sportRaw,sportKnown=sports.includes(sport);
  const B=modalBox(`<div class="mhead"><h3>${esEdit?'Editar organización':'Crear organización'}</h3><button type="button" class="x" data-close aria-label="Cerrar">✕</button></div>
    <form id="forgm">
      <div class="lab">Nombre</div><input name="n" placeholder="Ej. Box Central" required value="${esc((org&&org.nombre)||'')}" autocomplete="off">
      <div class="lab">Deporte o disciplina principal</div><select name="sport">${sports.map(s=>`<option value="${esc(s)}"${(sportKnown?s===sport:s==='Otro')?' selected':''}>${esc(s)}</option>`).join('')}</select><input name="sportOtro" placeholder="Especifica el deporte" value="${esc(sportKnown?'':sport)}"${sportKnown?' hidden':''}>
      <div class="lab">Ciudad / sede</div><input name="u" placeholder="Opcional" value="${esc((org&&org.ubicacion)||'')}">
      <div class="lab">Descripción</div><textarea name="d" rows="2" placeholder="Opcional">${esc((org&&org.descripcion)||'')}</textarea>
      <div class="lab">Logo</div>${fpHTML()}
      ${esEdit?pplHTML('orgadm','Administradores',(org&&org.admins)||[]):''}
      <div class="mrow"><button type="button" class="sec" data-close>Cancelar</button><button type="submit" id="forgok">${esEdit?'Guardar cambios':'Crear organización'}</button></div>
    </form>`);
  const form=B.body.querySelector('#forgm');
  fpSet(B.body.querySelector('.fp'),(org&&org.logo)||'');
  const sp=form.querySelector('[name="sport"]'),so=form.querySelector('[name="sportOtro"]');sp.onchange=()=>{so.hidden=sp.value!=='Otro';if(!so.hidden)so.focus();};
  setupPpl(B.body);
  form.onsubmit=async e=>{
    e.preventDefault();
    const f=e.target,n=f.n.value.trim(),sportVal=f.sport.value==='Otro'?f.sportOtro.value.trim():f.sport.value,btn=form.querySelector('#forgok'),lg=B.body.querySelector('.fp').dataset.v||'';
    if(!n)return toast('Escribe el nombre de la organización','err');
    if(!sportVal)return toast('Especifica el deporte principal de la organización.','err');
    btn.disabled=true;btn.textContent='Guardando…';
    if(esEdit){
      const adm=[...new Set([mail(),...pplList(form,'orgadm')])],mie=[...new Set([...(org.miembros||[]),...adm])];
      try{await db.collection('organizaciones').doc(org.id).update({nombre:n,deporte:sportVal,ubicacion:f.u.value.trim(),descripcion:f.d.value.trim(),logo:lg,admins:adm,miembros:mie});}
      catch(x){btn.disabled=false;btn.textContent='Guardar cambios';return toast('No se pudo guardar ('+(x.code||x.message)+').','err');}
      await espejaOrg({id:org.id,nombre:n,ubicacion:f.u.value.trim(),deporte:sportVal,logo:lg});
      for(const ev of MIS.filter(e=>e.organizacionId===org.id)){try{await db.collection('eventos_publicos').doc(ev.id).set({...pubEv(ev),logo:lg,orgNombre:n},{merge:true});}catch(x){}}
      B.close();await cargaTodo();toast('Organización actualizada');if(onSaved)onSaved();else route();return;
    }
    let ref;
    try{ref=await db.collection('organizaciones').add({nombre:n,deporte:sportVal,ubicacion:f.u.value.trim(),descripcion:f.d.value.trim(),logo:lg,admins:[mail()],miembros:[mail()],creado:Date.now(),createdAt:firebase.firestore.FieldValue.serverTimestamp()});}
    catch(x){btn.disabled=false;btn.textContent='Crear organización';return toast('No se pudo crear ('+(x.code||x.message)+').'+(x.code==='permission-denied'?' Verifica tu correo.':''),'err');}
    await espejaOrg({id:ref.id,nombre:n,ubicacion:f.u.value.trim(),deporte:sportVal,logo:lg});
    B.close();await cargaTodo();toast('Organización creada');location.hash='#/o/'+ref.id;
  };
}
const bloqueSum=(r,p)=>{
  const k=r.bloque||0,b=bl(p)[k];if(!b)return'';
  if(esMax(p)){const e=b.rutina[0]||{},marc=val(r,p),un=uni(p);
    return `<section class="bk"><div class="bh"><span class="tag">${modoNombre(p)}</span><b class="sc">${marc}<small>${un}</small></b></div>
    <p class="rt">${esc(e.nombre||'Movimiento')} · máximo ${un==='s'?'tiempo':'repeticiones'}</p>
    <div class="kp"><div><b>${marc}</b><span>${un==='s'?'segundos':'repeticiones'}</span></div><div><b>${r.nulas||0}</b><span>nulas</span></div><div><b>${fmtD(r.tiempo||0)}</b><span>tiempo</span></div></div>
    <p class="sub">${r.completo?'Marca registrada':(r.done?'Terminada':'En curso')} · Juez: ${esc(r.juez||'—')}</p></section>`;}
  const T_=TT(b),w=r.reps||0,amr=b.tipo==='amrap',sinMeta=b.rutina.some(e=>!e.reps&&!e.seg),vc=Math.floor(w/T_+1e-9),vi=Math.round((w/T_-vc)*100);
  let acc=0,prev=0;
  const filas=amr?'':b.rutina.map((e,i)=>{const u=e.reps||1,h=Math.max(0,Math.min(u,w-acc));acc+=u;const t=(r.splits||[])[i];const dt=t!=null?fmtD(t-prev):'—';if(t!=null)prev=t;
    return `<tr><td>${esc(e.nombre)}</td><td>${e.seg?fmtD(h*e.seg)+' / '+fmtS(e.seg):fr(h)+'/'+e.reps}</td><td>${dt}</td></tr>`;}).join('');
  return `<section class="bk"><div class="bh"><span class="tag">Etapa ${k+1} · ${TN[b.tipo]}${b.cap?' · '+fmt(b.cap):''}</span><b class="sc">${val(r,p)}<small>${uni(p)}</small></b></div>
  <p class="rt">${b.rutina.map(e=>esc(ser(e))).join(' · ')}</p>
  <div class="kp"><div><b>${sinMeta?fr(w):amr?vc+' + '+vi+'%':fr(w)+'/'+T_}</b><span>${sinMeta?'repeticiones':amr?'vueltas':'repeticiones'}</span></div><div><b>${r.nulas||0}</b><span>nulas</span></div><div><b>${fmtD(r.tiempo||0)}</b><span>tiempo</span></div><div><b>${r.rompe||0}</b><span>rupturas</span></div></div>
  ${nulasRestan(p)&&r.nulas?`<p class="sub">Puntaje neto: se descontaron ${r.nulas} nula(s) de ${fr(w)} repeticiones.</p>`:''}
  ${amr?'':`<div class="tw"><table><tr><th>Ejercicio</th><th>Logrado</th><th>Tiempo</th></tr>${filas}</table></div>`}
  <p class="sub">${r.completo?'Rutina completa':(r.done?'Terminada':'En curso')} · Juez: ${esc(r.juez||'—')}</p></section>`;
};
const drawerLink=(href,icn,txt,on,extra='')=>`<a href="${href}"${on?' class="on" aria-current="page"':''}>${ic(icn)}<span>${esc(txt)}</span>${extra}</a>`;
const drawer=()=>{
  const h=location.hash||'#/',groups=[],adminSec=(h.match(/[?&]sec=([^&]+)/)||[])[1]||'';
  const es=p=>h===evHash(p)||(p==='ranking'&&h===evHash())||(p==='atletas'&&h.startsWith(evHash('atleta/')))
    ||(h.startsWith(evHash('admin'))&&(p==='categorias'?(!adminSec||adminSec==='sp'):p==='atletas'?adminSec==='sa':p==='jueces'?(adminSec==='sj'||adminSec==='se'):p==='resultados'&&adminSec==='sr'));
  if(EV){
    const evNow=MIS.find(x=>x.id===EV)||{},adm=user&&isEvAdmin(),it=[];
    if(user&&evRole())it.push(drawerLink(evHash('juez'),'timer','Juzgar',es('juez')));
    it.push(
      drawerLink(evHash('ranking'),'trophy','Ranking',es('ranking')),
      drawerLink(evHash('atletas'),'users','Atletas',es('atletas'))
    );
    if(adm)it.push(
      drawerLink(evHash('categorias'),'sliders','Categorías',es('categorias')),
      drawerLink(evHash('jueces'),'users','Jueces',es('jueces')),
      drawerLink(evHash('resultados'),'trophy','Resultados',es('resultados'))
    );
    if(adm&&!evPagado())it.push(drawerLink(evHash('pago'),'alert','Activar y pagar',es('pago')));
    groups.push(`<div class="dgroup devctx"><h3><small>Competencia actual</small><span>${esc(evNow.nombre||'Competencia')}</span></h3>${it.join('')}</div>`);
  }
  const gen=[drawerLink('#/competencias','trophy','Competencias',h==='#/'||h==='#/competencias')];
  if(user)gen.push(
    drawerLink('#/eventos','calendar','Mis competencias',h==='#/eventos'),
    drawerLink('#/organizaciones','building','Organizaciones',h==='#/organizaciones'||h.startsWith('#/o/'),ORGREQ.length?`<i class="dbadge">${ORGREQ.length}</i>`:'')
  );
  else gen.push(drawerLink('#/login','in','Entrar',h==='#/login'),drawerLink('#/registro','plus','Crear cuenta',h==='#/registro'));
  groups.push(`<div class="dgroup"><h3>General</h3>${gen.join('')}</div>`);
  groups.push(`<div class="dgroup"><h3>Ayuda y legal</h3>${[
    drawerLink('#/soporte','help','Soporte',h==='#/soporte'),
    drawerLink('#/privacidad','shield','Privacidad',h==='#/privacidad'),
    drawerLink('#/terminos','info','Términos',h==='#/terminos')
  ].join('')}</div>`);
  const ub=user?`<a class="duser" href="#/perfil" aria-label="Mi perfil"><span class="dav">${user.photoURL?`<img src="${esc(user.photoURL)}" alt="">`:esc((user.displayName||mail()||'?').trim().slice(0,1).toUpperCase())}</span><span class="dutx"><b>${esc(user.displayName||'Mi cuenta')}</b><small>${esc(maskMail(mail()))}</small></span>${isVerified()?'<span class="badge ok">Verificado</span>':'<span class="badge warn">Sin verificar</span>'}<span class="dgo">${ic('chev')}</span></a>`:'';
  return `<div id="drawer" class="drawer" aria-hidden="true"><div class="dscrim" data-dclose></div><aside class="dpanel" role="dialog" aria-modal="true" aria-label="Menú principal" tabindex="-1"><div class="dtop"><img src="brand-wordmark-white.png?v=25" alt="ScoReps"><button type="button" class="dclose" data-dclose aria-label="Cerrar menú">${ic('x')}</button></div>${ub}<nav class="dnav" aria-label="Menú principal">${groups.join('')}</nav><div class="dfoot"><span>ScoReps v${APP_VERSION}</span>${user?'<button type="button" class="dout" data-out>Cerrar sesión</button>':'<a href="#/login">Entrar</a>'}</div></aside></div>`;
};
function fijaNombreEv(nombre){const el=document.querySelector('#drawer .devctx h3 span');if(el&&nombre)el.textContent=nombre;}
const nav=()=>{
  const juez=EV&&user&&evRole()?`<a class="hq" href="${evHash('juez')}" aria-label="Juzgar">${ic('timer')}<span>Juzgar</span></a>`:'';
  const ses=user?`<a class="hq" href="#/" id="out" aria-label="Salir">${ic('out')}<span>Salir</span></a>`:`<a class="hq" href="#/login" aria-label="Entrar">${ic('in')}<span>Entrar</span></a>`;
  return `<header><a href="${EV?evHash('ranking'):'#/'}" class="br" aria-label="ScoReps"><img src="brand-wordmark-white.png?v=25" alt="ScoReps"></a><div class="hquick">${juez}${ses}<button type="button" class="hq mbtn" id="mbtn" aria-label="Abrir menú" aria-controls="drawer" aria-expanded="false">${ic('menu')}<span>Menú</span></button></div></header>${drawer()}`;
};
let drawerFocus=null;
function abrirDrawer(){
  const d=$('#drawer');if(!d)return;
  drawerFocus=document.activeElement;
  d.classList.add('on');d.setAttribute('aria-hidden','false');
  document.body.classList.add('menu-open');
  const b=$('#mbtn');if(b)b.setAttribute('aria-expanded','true');
  const c=d.querySelector('.dclose');if(c)try{c.focus();}catch(e){}
}
function cerrarDrawer(restore=true){
  const d=$('#drawer');if(!d)return;
  d.classList.remove('on');d.setAttribute('aria-hidden','true');
  document.body.classList.remove('menu-open');
  const b=$('#mbtn');if(b)b.setAttribute('aria-expanded','false');
  if(restore&&drawerFocus&&drawerFocus.focus){try{drawerFocus.focus();}catch(e){}}
  drawerFocus=null;
}
const pie=()=>`<footer class="pie"><a href="#/privacidad">Privacidad</a><a href="#/terminos">Términos</a><a href="#/soporte">Soporte</a><span class="ver">ScoReps v${APP_VERSION}</span></footer>`;
const li=(t,s,c,id,ed)=>`<li><span>${esc(t)}<small>${esc(s)}</small></span><span>${ed?`<button class="del" style="color:var(--ink)" data-ed="${id}">Editar</button>`:''}<button class="del" data-c="${c}" data-id="${id}">Borrar</button></span></li>`;
document.addEventListener('change',e=>{const t=e.target;if(t.type!=='file')return;const c=t.closest('.fp'),f=t.files[0];if(!c||!f)return;(c.dataset.size==='banner'?bannerFoto:foto)(f).then(v=>fpSet(c,v)).catch(()=>toast('No pude leer la imagen','err'));});
document.addEventListener('click',async e=>{
  if(e.target.closest('#out')){e.preventDefault();auth.signOut();return;}
  if(e.target.closest('#mbtn')){e.preventDefault();abrirDrawer();return;}
  if(e.target.closest('[data-dclose]')){e.preventDefault();cerrarDrawer();return;}
  if(e.target.closest('[data-out]')){e.preventDefault();cerrarDrawer(false);auth.signOut();return;}
  if(e.target.closest('#drawer a[href]'))cerrarDrawer(false);
  const sok=e.target.closest('[data-sol-ok]'),sno=e.target.closest('[data-sol-no]');
  if(sok||sno){e.preventDefault();return resolverSolicitud(sok?sok.dataset.solOk:sno.dataset.solNo,!!sok);}
  const shide=e.target.closest('[data-sol-hide]');
  if(shide){e.preventDefault();return borrarSolicitud(shide.dataset.solHide);}
  const qf=e.target.closest('.qf');if(qf){fpSet(qf.closest('.fp'),'');return;}
  const d=e.target.dataset;
  if(d&&d.c&&await ask('¿Borrar este elemento?')){
    try{await db.collection(d.c).doc(d.id).delete();toast('Borrado');route();}
    catch(x){toast('No se pudo borrar ('+(x.code||x.message)+').','err');}
  }
});
addEventListener('keydown',e=>{
  const d=$('#drawer');if(!d||!d.classList.contains('on'))return;
  if(e.key==='Escape'){e.preventDefault();cerrarDrawer();return;}
  if(e.key!=='Tab')return;
  const f=[...d.querySelectorAll('.dpanel a[href],.dpanel button:not([disabled])')];if(!f.length)return;
  const first=f[0],last=f[f.length-1],a=document.activeElement;
  if(e.shiftKey&&(a===first||a===d.querySelector('.dpanel'))){e.preventDefault();last.focus();}
  else if(!e.shiftKey&&a===last){e.preventDefault();first.focus();}
});

function datos(cb,wantJudges){
  const D={p:[],a:[],r:[],j:[],ev:{},ok:{}};
  [['pruebas','p'],['atletas','a'],['resultados','r']].forEach(([c,k])=>unsub.push(db.collection(c).where('evento','==',EV).onSnapshot(s=>{
    D[k]=s.docs.map(d=>({id:d.id,...d.data()}));D.ok[k]=1;
    D.p.sort((x,y)=>x.creado-y.creado);D.a.sort((x,y)=>x.nombre.localeCompare(y.nombre));cb(D);
  })));
  if(user)unsub.push(db.collection('jueces').doc(user.uid).onSnapshot(s=>{
    D.j=s.exists?[{id:s.id,...s.data()}]:[];D.ok.j=1;cb(D);
  },()=>{D.ok.j=1;cb(D);}));
  else D.ok.j=1;
  // Solo datos públicos de la competencia: nombre, banner, pago y enlace de jueces.
  unsub.push(db.collection('eventos_publicos').doc(EV||'_').onSnapshot(s=>{D.ev=s.data()||{};D.ok.ev=1;if(D.ev.nombre)fijaNombreEv(D.ev.nombre);cb(D);}));
  return D;
}
const rank=rs=>rs.slice().sort((a,b)=>b.reps-a.reps||(a.tiempo??1e9)-(b.tiempo??1e9));

auth.onAuthStateChanged(async u=>{user=u;if(u){try{await u.reload();if(u.emailVerified)await u.getIdToken(true);}catch(e){}}await cargaTodo();const nx=u?(()=>{try{return sessionStorage.getItem('jcnext')||'';}catch(e){return'';}})():'';if(nx){try{sessionStorage.removeItem('jcnext');}catch(e){}if(location.hash!==nx){location.hash=nx;return;}}route();});
addEventListener('hashchange',route);
function rutaAdminEv(fn){
  if(!user)return login();
  if(!isVerified())return verifica();
  if(!isEvAdmin())return noAcceso();
  if(!evPagado())return pagoEvento();
  return fn();
}
function route(){
  unsub.forEach(f=>f());unsub=[];
  document.querySelectorAll('.modal').forEach(m=>m.remove());document.body.classList.remove('modal-open','menu-open');
  setT('');
  const h=location.hash||'#/',m=h.match(/^#\/e\/([^\/]+)(?:\/(.*))?$/),mo=h.match(/^#\/o\/([^\/]+)/);
  ORG='';
  if(m){EV=decodeURIComponent(m[1]);const r=m[2]||'ranking';
    if(r==='atletas'){if(!user){try{sessionStorage.setItem('jcnext',h);}catch(e){}return login();}if(!isVerified())return verifica();if(isEvAdmin()&&!evPagado())return pagoEvento();return atletas();}
    if(r.startsWith('atleta/'))return atleta(r.slice(7));
    if(r==='juez')return user?(isVerified()?(evRole()?(evPagado()?juez():bloqueado()):noAcceso()):verifica()):login();
    if(r==='categorias')return rutaAdminEv(categorias);
    if(r==='jueces')return rutaAdminEv(jueces);
    if(r==='resultados')return rutaAdminEv(resultados);
    if(r==='admin'||r.startsWith('admin?')){
      const sec=(r.match(/[?&]sec=([^&]+)/)||[])[1]||'';
      if(sec==='sa')return rutaAdminEv(atletas);
      if(sec==='sj'||sec==='se')return rutaAdminEv(jueces);
      if(sec==='sr')return rutaAdminEv(resultados);
      return rutaAdminEv(categorias);
    }
    if(r==='pago')return !user?login():!isVerified()?verifica():isEvAdmin()?pagoEvento():noAcceso();
    if(r==='unirse'){if(!user){try{sessionStorage.setItem('jcnext',h);}catch(e){}return login();}if(!isVerified())return verifica();return unirse();}
    return publico();}
  EV='';
  if(mo){ORG=decodeURIComponent(mo[1]);return !user?login():isVerified()?organizacion():verifica();}
  if(h==='#/organizaciones')return !user?login():isVerified()?organizaciones():verifica();
  if(h==='#/login')return user?eventos():login();
  if(h==='#/registro')return user?eventos():registro();
  if(h==='#/competencias')return landing();
  if(h==='#/privacidad')return legal('privacidad');
  if(h==='#/terminos')return legal('terminos');
  if(h==='#/soporte')return soporte();
  if(h==='#/perfil')return user?perfil():login();
  if(!user)return landing();
  return eventos();
}
function landing(){
  setT('Competencias');
  app.innerHTML=nav()+`<div class="wrap">
    <div class="hero brandhero"><img class="heroLogo" src="logo-ink.png?v=25" alt="ScoReps"><p class="brandline">Competencias · Ranking · Jueceo · Organización · Desempeño</p></div>
    <div class="search"><input id="q" type="search" placeholder="Buscar competencia u organización" autocomplete="off" aria-label="Buscar competencia"></div>
    <div id="pl" class="plist"><p class="sub">Cargando competencias…</p></div>
    ${user?'<p class="sub plfoot"><a href="#/eventos">← Volver a mis competencias</a></p>':'<p class="sub plfoot">¿Organizas una competencia? <a href="#/login"><b>Entra</b></a> o <a href="#/registro"><b>crea tu cuenta</b></a>.</p>'}
    ${pie()}
  </div>`;
  const box=$('#pl'),norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  let all=[];
  const draw=()=>{
    if(!box)return;
    const q=norm($('#q').value.trim());
    if(!all.length){box.innerHTML=empty('calendar','Aún no hay competencias activas','Cuando una organización publique una competencia, aparecerá aquí para todos.');return;}
    const list=all.filter(e=>!q||norm(e.nombre).includes(q)||norm(e.orgNombre).includes(q));
    if(!list.length){box.innerHTML=empty('trophy','Sin coincidencias','Prueba con otro nombre de competencia u organización.');return;}
    box.innerHTML=`<p class="sub plcount">${list.length} competencia${list.length===1?'':'s'}</p>`+list.map(e=>`<a class="plcard" href="#/e/${encodeURIComponent(e.id)}/ranking">
      <span class="plav">${e.logo?`<img class="av" data-tint src="${esc(e.logo)}" alt="">`:`<span class="plph">${ic('trophy')}</span>`}</span>
      <span class="pltx"><b>${esc(e.nombre||'Competencia')}</b><small>${esc(e.orgNombre||'Organización')}</small></span>
      <span class="plend">${e.juezLink===true?'<span class="badge live"><i></i>En vivo</span>':''}${ic('chev')}</span>
    </a>`).join('');
  };
  const cargar=()=>{
    if(box)box.innerHTML='<p class="sub">Cargando competencias…</p>';
    db.collection('eventos_publicos').get().then(s=>{
      all=s.docs.map(d=>({id:d.id,...d.data()})).filter(e=>e.pagado!==false&&e.nombre).sort((a,b)=>(b.actualizado||0)-(a.actualizado||0)||String(a.nombre||'').localeCompare(String(b.nombre||'')));
      draw();
    }).catch(()=>{
      if(!box)return;
      box.innerHTML=empty('alert','No se pudieron cargar las competencias','Revisa tu conexión e inténtalo de nuevo.')+`<button class="sec" id="retry">Reintentar</button>`;
      const r=$('#retry');if(r)r.onclick=cargar;
    });
  };
  $('#q').oninput=draw;
  cargar();
}
function noAcceso(){app.innerHTML=nav()+`<div class="wrap"><h2>Sin acceso</h2><p class="sub">Tu cuenta no tiene permiso para esta sección de la competencia.</p></div>`;}

// ---------- Páginas legales y soporte ----------
const LEGAL={
  privacidad:{t:'Política de Privacidad',b:`
    <p class="sub">Última actualización: 14 de diciembre de 2026.</p>
    <p>ScoReps es una aplicación para organizar competencias, registrar resultados y publicar rankings. Esta política explica qué datos usamos y cómo puedes solicitar su eliminación.</p>
    <h3>Datos que guardamos</h3>
    <ul>
      <li>Cuenta: nombre, correo y método de acceso (correo/contraseña o Google).</li>
      <li>Organización y competencias: nombre, deporte, sede, descripción, logo, banner y correos de administradores y miembros.</li>
      <li>Competencia: atletas, categorías, rutinas, resultados, tiempos, repeticiones, fotos y nombres de jueces.</li>
      <li>Solicitudes para unirse a una organización: nombre, correo, rol solicitado y mensaje opcional.</li>
      <li>Preferencias del dispositivo: vibración, sonido y animaciones, guardadas en tu navegador.</li>
    </ul>
    <p>No pedimos datos de tarjetas ni guardamos contraseñas en texto plano: la autenticación la maneja Firebase Authentication.</p>
    <h3>Para qué los usamos</h3>
    <ul>
      <li>Permitir el acceso a organizadores y jueces.</li>
      <li>Operar la competencia, calcular el ranking y mostrar resultados públicos.</li>
      <li>Responder dudas, recuperar accesos y proteger la cuenta.</li>
    </ul>
    <h3>Dónde se guardan</h3>
    <p>En Google Firebase (Authentication y Cloud Firestore), con acceso limitado por reglas de seguridad. No vendemos datos ni los usamos para publicidad.</p>
    <h3>Qué se publica</h3>
    <p>El ranking público muestra nombre de la competencia, organización, logo, banner, nombres de atletas y resultados. El directorio de organizaciones muestra únicamente nombre, deporte, sede, logo y fecha de actualización. No se publican correos, administradores ni datos de pago.</p>
    <p>Las solicitudes para unirse a una organización solo las ven el solicitante y los administradores de esa organización.</p>
    <h3>Conservación y eliminación</h3>
    <p>Puedes eliminar tu cuenta desde <b>Mi perfil → Eliminar mi cuenta</b>. Se retirarán tus accesos y datos de perfil; los resultados finalizados se conservarán para no alterar rankings, pero se anonimizará el nombre del juez. No se borrarán las competencias ni los datos deportivos de la organización. Si eres el único administrador, agrega a otra persona antes de eliminarte. También puedes escribir a <b>${ADMIN_EMAIL}</b> para solicitar ayuda.</p>
    <h3>Menores de edad</h3>
    <p>Los organizadores deben contar con autorización de padres o tutores para registrar datos o fotos de menores de edad.</p>
    <h3>Derechos y cambios</h3>
    <p>Puedes pedir acceso, corrección, eliminación u oposición escribiendo a <b>${ADMIN_EMAIL}</b>. Actualizaremos esta política cuando cambie el servicio y publicaremos la fecha.</p>
    <p class="sub">Este documento es una base operativa y no sustituye asesoría legal profesional.</p>
  `},
  terminos:{t:'Términos de uso',b:`
     <p class="sub">Última actualización: 14 de diciembre de 2026.</p>
    <p>Al usar ScoReps aceptas estos términos. Si no estás de acuerdo, no uses la aplicación.</p>
    <h3>Qué es ScoReps</h3>
    <p>Es una herramienta para organizar competencias, capturar repeticiones y tiempos, calcular rankings y compartir resultados. No organiza la competencia ni sustituye el criterio de los jueces.</p>
    <h3>Cuenta y seguridad</h3>
    <ul>
      <li>Debes dar datos correctos y mantener tu contraseña segura.</li>
      <li>No compartas tu cuenta; cada juez debe entrar con la suya.</li>
      <li>Puedes eliminar tu cuenta desde el perfil; los resultados finalizados se anonimizan y los datos deportivos de la organización se conservan.</li>
      <li>Puedes reportar accesos o cargos que no reconozcas.</li>
    </ul>
    <h3>Responsabilidad del organizador</h3>
    <ul>
      <li>El organizador responde por la información de su competencia y de sus atletas.</li>
      <li>Debe contar con autorización para usar nombres, fotos y datos de los participantes, especialmente de menores.</li>
      <li>No se permite publicar contenido ilegal, ofensivo o que infrinja derechos de terceros.</li>
    </ul>
    <h3>Pagos y activación</h3>
    <p>El pago de la competencia es manual. La competencia se activa cuando el administrador confirma el pago. El precio y los datos de transferencia se muestran en la pantalla de activación. Cualquier devolución o ajuste se acuerda directamente con el responsable del proyecto.</p>
    <h3>Disponibilidad</h3>
    <p>Buscamos que el servicio esté disponible, pero puede haber mantenimiento, fallos de internet o interrupciones de Firebase. Guarda respaldos de la información importante.</p>
    <h3>Uso aceptable</h3>
    <p>No intentes acceder a datos de otros, romper la seguridad, automatizar abusivamente el servicio ni usarlo para spam o actividades ilegales.</p>
    <h3>Contenido y propiedad</h3>
    <p>La aplicación y su diseño pertenecen a ScoReps. Los datos, fotos y resultados de cada competencia pertenecen a su organizador, que autoriza su publicación en el ranking cuando usa la app.</p>
    <h3>Límites de responsabilidad</h3>
    <p>ScoReps no responde por lesiones, decisiones deportivas, errores de captura de los jueces ni por la pérdida de información causada por fallos externos. El organizador debe verificar los resultados antes de premiar.</p>
    <h3>Cambios y contacto</h3>
    <p>Podemos actualizar estos términos; la fecha de arriba indica la última versión. Dudas o solicitudes: <b>${ADMIN_EMAIL}</b> o WhatsApp <b>${PAGO.whatsapp}</b>.</p>
    <p class="sub">Este documento es una base operativa y no sustituye asesoría legal profesional.</p>
  `}
};
function legal(k){
  EV='';const p=LEGAL[k]||LEGAL.privacidad;setT(p.t);
  app.innerHTML=nav()+`<div class="wrap legal"><h2>${p.t}</h2>${p.b}${pie()}</div>`;
}
function soporte(){
  EV='';setT('Soporte');
  const mail='mailto:'+ADMIN_EMAIL+'?subject='+encodeURIComponent('Soporte ScoReps')+'&body='+encodeURIComponent('Cuenta: \nCompetencia: \nDispositivo/navegador: \nQué pasó: \n');
  const wa='https://wa.me/'+PAGO.whatsapp+'?text='+encodeURIComponent('Hola, necesito soporte con ScoReps.\nCuenta: \nCompetencia: \nQué pasó: ');
  const del='mailto:'+ADMIN_EMAIL+'?subject='+encodeURIComponent('Eliminar mi cuenta de ScoReps')+'&body='+encodeURIComponent('Quiero eliminar mi cuenta y mis datos.\nCorreo de la cuenta: \nCompetencias u organizaciones que administro: \n');
  app.innerHTML=nav()+`<div class="wrap"><h2>Soporte</h2>
    <p class="sub">Escríbenos con el correo de tu cuenta, el nombre de la competencia y una captura si es posible. Así podemos ayudarte más rápido.</p>
    <div class="desc"><b>Contacto</b><p>Correo: <b>${ADMIN_EMAIL}</b><br>WhatsApp: <b>${PAGO.whatsapp}</b></p></div>
    <div class="soplinks"><a class="btnlink" href="${mail}">Escribir por correo</a><a class="btnlink sec" href="${wa}" target="_blank" rel="noopener">Abrir WhatsApp</a></div>
    <h3 class="gt">Instalar en el teléfono</h3>
    <p class="sub">Instalada se abre como una app, sin barra del navegador, y carga más rápido.</p>
    <div class="soplinks"><button id="instalar" class="sec" hidden>${ic('download')}Instalar ScoReps</button></div>
    <p class="sub" id="instmsg" hidden></p>
    <ul class="plainlist">
      <li><b>Android/Chrome:</b> menú ⋮ → Instalar aplicación (o Agregar a pantalla principal).</li>
      <li><b>iPhone/Safari:</b> Compartir → Agregar a pantalla de inicio.</li>
    </ul>
    <h3 class="gt">Antes de escribir</h3>
    <ul class="plainlist">
      <li>El correo con el que entras a ScoReps.</li>
      <li>El nombre exacto de la competencia.</li>
      <li>El teléfono o navegador que estás usando.</li>
      <li>Qué esperabas que pasara y qué pasó.</li>
    </ul>
    <h3 class="gt">Problemas comunes</h3>
    <div class="desc"><b>No veo mi competencia</b><p>Confirma que entraste con el correo correcto y que la competencia está activa. Si eres juez, pide al organizador el enlace actualizado.</p></div>
    <div class="desc"><b>No puedo unirme como juez</b><p>El organizador debe activar “En vivo” y compartir el enlace de invitación. Si el enlace ya se cerró, pídele uno nuevo.</p></div>
    <div class="desc"><b>El ranking no cambia</b><p>Revisa tu conexión. Los conteos se guardan en el teléfono y se envían al volver la señal; el ranking puede tardar unos segundos.</p></div>
    <div class="desc"><b>Pagos y activación</b><p>Los pagos son manuales. Envía tu comprobante por WhatsApp y la competencia se activa al confirmarlo.</p></div>
    <h3 class="gt">Eliminar mi cuenta</h3>
    <p class="sub">Puedes eliminar tu cuenta desde <b>Mi perfil</b>. Si la app no te deja porque eres el único administrador o tienes conteos abiertos, escribe a soporte para ayudarte a transferir o cerrar esos datos.</p>
    <a class="btnlink sec" href="${del}">Necesito ayuda con la eliminación</a>
    <p class="sub" style="margin-top:16px">También puedes leer la <a href="#/privacidad"><b>Política de Privacidad</b></a> y los <a href="#/terminos"><b>Términos de uso</b></a>.</p>
    ${pie()}</div>`;
  const ib=$('#instalar');
  if(ib){
    const instalada=!!(window.matchMedia&&window.matchMedia('(display-mode: standalone)').matches);
    ib.hidden=instalada||!installEvt;
    if(instalada){const m=$('#instmsg');m.hidden=false;m.textContent='ScoReps ya está instalada en este teléfono.';}
    ib.onclick=async()=>{if(!installEvt)return;try{installEvt.prompt();await installEvt.userChoice;}catch(e){}installEvt=null;ib.hidden=true;};
  }
}
const respaldar=async()=>{const o={fecha:new Date().toISOString()};
  try{for(const c of ['organizaciones','organizaciones_publicas','solicitudes','eventos','eventos_publicos','atletas','pruebas','resultados','jueces'])o[c]=(await db.collection(c).get()).docs.map(d=>({id:d.id,...d.data()}));}catch(e){return toast('No se pudo leer todo. Revisa tu conexión.','err');}
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(o)],{type:'application/json'}));a.download='respaldo-scoreps-'+o.fecha.slice(0,10)+'.json';document.body.appendChild(a);a.click();a.remove();toast('Respaldo descargado');};
const reparaPublicos=async()=>{
  if(!isSuper())return;
  if(!(await ask('Voy a preparar el ranking público de todas las competencias, publicar el directorio de organizaciones y quitar correos y listas antiguas de jueces. ¿Continuar?',{title:'Preparar datos públicos',ok:'Preparar'})))return;
  let n=0,no=0,nj=0;
  for(const e of MIS){
    try{await db.collection('eventos_publicos').doc(e.id).set(pubEv(e),{merge:true});n++;}catch(x){}
    if(e.jueces){
      try{await db.collection('eventos').doc(e.id).update({jueces:firebase.firestore.FieldValue.delete()});nj++;}catch(x){}
    }
  }
  for(const o of ORGS){if(await espejaOrg(o))no++;}
  try{
    const s=await db.collection('jueces').get(),ds=s.docs.filter(d=>d.data().email);
    for(let i=0;i<ds.length;i+=400){const b=db.batch();ds.slice(i,i+400).forEach(d=>b.update(d.ref,{email:firebase.firestore.FieldValue.delete()}));await b.commit();}
  }catch(x){}
  toast('Listo. '+n+' competencia(s) públicos, '+no+' organización(es) publicadas y '+nj+' lista(s) antigua(s) de jueces limpiadas; correos de jueces eliminados.');
};
function eventos(){
  EV='';ORG='';const sup=isSuper();
  const puedeCrear=sup||ORGS.some(isOrgAdmin),guia=!sup&&(puedeCrear||(!MIS.length&&!ORGS.length));
  app.innerHTML=nav()+`<div class="wrap">
    ${verifyBanner()}
    <div id="pc"></div>
    ${ORGREQ.length?`<div class="desc"><b>${ORGREQ.length} solicitud${ORGREQ.length===1?'':'es'} para unirse</b><p>Hay jueces o administradores esperando respuesta para tus organizaciones.</p><a class="btnlink sec" href="#/organizaciones">Revisar solicitudes</a></div>`:''}
    <div class="hrow"><h2>Mis competencias</h2>${puedeCrear?`<button class="mini" id="nev">${ic('plus')}Nueva competencia</button>`:''}</div>
    <div id="le"></div>
    ${!ORGS.length?`<div class="desc"><b>Falta tu organización</b><p>Toda competencia pertenece a una organización. Crea la tuya o solicita unirte a una existente como juez o administrador.</p><a class="btnlink" href="#/organizaciones">${ic('building')}Ver organizaciones</a></div>`:!puedeCrear?`<div class="desc"><b>Acceso de juez</b><p>Puedes participar en las competencias de tus organizaciones, pero solo sus administradores pueden crear o configurar competencias. Si necesitas gestionar competencias, solicita el rol de administrador.</p><a class="btnlink sec" href="#/organizaciones">Ver organizaciones</a></div>`:''}
    ${sup?`<details class="ad" id="toolsSec"><summary><h2>Superadministrador</h2></summary><div class="ab">
      <h3 class="gt">Respaldo</h3><button class="sec" id="resp">${ic('download')}Descargar respaldo completo</button>
      <h3 class="gt">Datos públicos</h3><p class="sub">Prepara el ranking público, publica el directorio de organizaciones y limpia correos y listas antiguas de jueces. Hazlo una vez después de actualizar.</p><button class="sec" id="rep">Preparar datos públicos</button>
      <h3 class="gt">Datos anteriores</h3><select id="mgs">${MIS.map(e=>`<option value="${e.id}">${esc(e.nombre)}</option>`).join('')}</select><button class="sec" id="mig">Asignar datos sin competencia a esta competencia</button>
    </div></details>`:''}
  </div>`;
  const pinta=()=>{
    const render=e=>{
      const soyAdmin=isEventAdmin(e),org=ORGS.find(o=>o.id===e.organizacionId);
      return `<li class="evcard"><a class="evl" href="#/e/${e.id}/${soyAdmin?'categorias':'juez'}"><span class="evnm"><b>${esc(e.nombre)}</b><small>${org?esc(org.nombre)+' · ':''}${soyAdmin?'Administrador':'Juez'}</small></span><span class="evbadges">${estadoEv(e)}</span></a><button class="dots" data-menu="${e.id}" aria-label="Acciones de ${esc(e.nombre)}">⋯</button></li>`;
    };
    const admin=MIS.filter(isEventAdmin),juez=MIS.filter(e=>!isEventAdmin(e));
    const section=(title,desc,events)=>events.length?`<section class="evgroup"><h3>${esc(title)}</h3><p class="sub">${esc(desc)}</p><ul>${events.map(render).join('')}</ul></section>`:'';
    const parts=section('Competencias que administro','Competencias de las organizaciones donde tienes permisos de administración.',admin)+section('Competencias de mis organizaciones','Competencias donde participas como juez.',juez);
    $('#le').innerHTML=parts||`<div class="plain">${empty('calendar','Aún no tienes competencias',puedeCrear?'Crea una competencia desde una organización que administras.':'Cuando el administrador te asigne a una competencia de tu organización, aparecerá aquí.',puedeCrear?`<button class="sec" data-new>${ic('plus')}Crear competencia</button>`:`<a class="btnlink sec" href="#/organizaciones">${ic('building')}Ver organizaciones</a>`)}</div>`;
  };
  const pintaCk=()=>{
    const box=$('#pc');if(!box)return;
    if(!guia){box.innerHTML='';return;}
    const hide=localStorage.getItem('jchide_'+mail())==='1',shared=localStorage.getItem('jcshare_'+mail())==='1';
    const paid=MIS.find(e=>e.pagado!==false);
    const pasos=[
      {t:'Crea tu organización',d:'Agrupa tus competencias bajo tu marca.',done:ORGS.length>0,cta:'Crear',fn:()=>location.hash='#/organizaciones'},
      {t:'Crea tu primera competencia',d:'Ponle nombre y elige su organización.',done:MIS.length>0,cta:'Crear',fn:()=>eventoModal({onSaved:pinta})},
      {t:'Activa la competencia',d:'Completa el pago para habilitar la administración y el ranking.',done:!!paid,cta:paid?'Administrar':'Activar',fn:()=>{const e=paid||MIS.find(x=>x.pagado===false);if(!e)return;location.hash='#/e/'+e.id+(paid?'/categorias':'/pago');}},
      {t:'Comparte el ranking',d:'Manda el enlace o el QR a tus atletas.',done:!!paid&&shared,cta:'Compartir',fn:()=>{const e=paid||MIS[0];if(!e)return toast('Primero crea una competencia','err');compartir(e.nombre||'Ranking',rankLink(e.id),()=>{localStorage.setItem('jcshare_'+mail(),'1');pintaCk();});}}
    ];
    const hechos=pasos.filter(p=>p.done).length;
    if(hechos===pasos.length){box.innerHTML='';return;}
    if(hide){box.innerHTML=`<p class="ckmore"><a href="#" id="ckShow">Mostrar primeros pasos (${hechos}/${pasos.length})</a></p>`;const s=$('#ckShow');if(s)s.onclick=ev=>{ev.preventDefault();localStorage.removeItem('jchide_'+mail());pintaCk();};return;}
    box.innerHTML=`<section class="ck"><div class="ckh"><div><b>Primeros pasos</b><small>${hechos} de ${pasos.length} completados</small></div><button class="del" id="ckHide">Ocultar</button></div><div class="ckbar"><i style="width:${Math.round(hechos/pasos.length*100)}%"></i></div><ol class="ckl">${pasos.map((p,i)=>`<li class="${p.done?'ok':''}"><span class="ckn">${p.done?'✓':i+1}</span><div><b>${esc(p.t)}</b><small>${esc(p.d)}</small></div>${p.done?'<span class="ckdone">Listo</span>':`<button class="sec ckbtn" data-ck="${i}">${esc(p.cta)}</button>`}</li>`).join('')}</ol></section>`;
    box.querySelectorAll('[data-ck]').forEach(b=>b.onclick=()=>pasos[+b.dataset.ck].fn());
    const h=$('#ckHide');if(h)h.onclick=()=>{localStorage.setItem('jchide_'+mail(),'1');pintaCk();};
  };
  pinta();pintaCk();
  const rever=$('#rever');if(rever)rever.onclick=reenviarVerificacion;
  const nev=$('#nev');if(nev)nev.onclick=()=>eventoModal({onSaved:pinta});
  $('#le').onclick=async e=>{
    const mb=e.target.closest('[data-menu]');
    if(mb){const ev=MIS.find(x=>x.id===mb.dataset.menu);if(ev)abrirMenu(mb,menuEvento(ev,pinta));return;}
    if(e.target.closest('[data-new]'))return eventoModal({onSaved:pinta});
  };
  if(sup){
    const resp=$('#resp');if(resp)resp.onclick=respaldar;
    const rep=$('#rep');if(rep)rep.onclick=reparaPublicos;
     const mig=$('#mig');if(mig)mig.onclick=async()=>{const sel=$('#mgs'),id=sel&&sel.value;if(!id)return toast('Crea primero una competencia.','err');if(!(await ask('¿Asignar todos los atletas, categorías y resultados que no tienen competencia a la competencia elegida?',{title:'Asignar datos anteriores',ok:'Asignar'})))return;let n=0;
      try{for(const c of ['atletas','pruebas','resultados']){const sn=await db.collection(c).get();const ds=sn.docs.filter(d=>!d.data().evento);for(let i=0;i<ds.length;i+=400){const b=db.batch();ds.slice(i,i+400).forEach(d=>b.update(d.ref,{evento:id}));await b.commit();n+=Math.min(400,ds.length-i);}}}catch(x){return toast('No se pudo asignar ('+(x.code||x.message)+').','err');}
      toast('Listo: '+n+' documentos asignados.');};
  }
}
const solicBadge=s=>s==='aprobada'?'<span class="badge ok">Aprobada</span>':s==='rechazada'?'<span class="badge warn">Rechazada</span>':'<span class="badge live"><i></i>Pendiente</span>';
const solicItem=(r,admin)=>`<li class="sreq"><span><b>${esc(r.nombre||r.email||'Solicitud')}</b><small>${esc(r.orgNombre||'')} · ${r.rol==='admin'?'Administrador':'Juez'}${r.mensaje?' · '+esc(r.mensaje):''}${!admin&&r.estado==='aprobada'?' · Ya tienes acceso a sus competencias':''}</small></span>${admin&&r.estado==='pendiente'?`<span class="sacts"><button class="del" data-sol-ok="${r.id}">Aprobar</button><button class="del" data-sol-no="${r.id}">Rechazar</button></span>`:`<span class="sacts">${solicBadge(r.estado)}${!admin&&r.estado!=='pendiente'?`<button class="del" data-sol-hide="${r.id}" aria-label="Quitar mensaje de ${esc(r.orgNombre||'la organización')}">Quitar</button>`:''}</span>`}</li>`;
async function borrarSolicitud(id){
  if(!(await ask('¿Quitar este mensaje de tus solicitudes?',{title:'Quitar mensaje',ok:'Quitar',danger:true})))return;
  try{await db.collection('solicitudes').doc(id).delete();}
  catch(x){return toast('No se pudo quitar el mensaje ('+(x.code||x.message)+').','err');}
  MISREQ=MISREQ.filter(r=>r.id!==id);
  toast('Mensaje eliminado');
  if(location.hash==='#/organizaciones')route();
}
async function resolverSolicitud(id,ok){
  const r=[...ORGREQ,...MISREQ].find(x=>x.id===id);if(!r)return;
  if(ok){
    const o=ORGS.find(x=>x.id===r.orgId);
    if(!o)return toast('No encuentro la organización.','err');
    const upd={miembros:firebase.firestore.FieldValue.arrayUnion(r.email)};
    if(r.rol==='admin')upd.admins=firebase.firestore.FieldValue.arrayUnion(r.email);
    try{await db.collection('organizaciones').doc(r.orgId).update(upd);}
    catch(x){return toast('No se pudo agregar el miembro ('+(x.code||x.message)+').','err');}
    await cargaORGS();
    await sincronizaMiembrosOrg(r.orgId,{silencioso:false});
  }
  const cambio={estado:ok?'aprobada':'rechazada',resuelto:Date.now(),resueltoPor:mail()};
  try{
    const b=db.batch();
    b.update(db.collection('solicitudes').doc(id),cambio);
    b.update(db.collection('organizaciones').doc(r.orgId).collection('solicitudes').doc(id),cambio);
    await b.commit();
  }
  catch(x){return toast('No se pudo actualizar la solicitud ('+(x.code||x.message)+').','err');}
  await cargaTodo();toast(ok?'Solicitud aprobada':'Solicitud rechazada');route();
}
function organizaciones(){
  EV='';ORG='';
  app.innerHTML=nav()+`<div class="wrap">
    <div class="hrow"><h2>Mis organizaciones</h2><button class="mini" id="orgNew">${ic('plus')}Nueva</button></div>
    <ul id="lo"></ul>
    <div id="reqs"></div>
    <div id="sreq"></div>
    <h2>Unirme a una organización</h2>
    <p class="sub">Busca una organización y envía una solicitud. Su administrador decidirá si entras como juez o administrador.</p>
    <div class="search"><input id="oq" type="search" placeholder="Buscar organización" autocomplete="off" aria-label="Buscar organización"></div>
    <div id="op" class="plist"><p class="sub">Cargando organizaciones…</p></div>
    <p class="sub"><a href="#/eventos">Ver mis competencias</a></p></div>`;
  const pinta=()=>{
    $('#lo').innerHTML=ORGS.map(o=>{
      const n=MIS.filter(e=>e.organizacionId===o.id).length;
      return `<li class="evcard"><a class="evl" href="#/o/${o.id}"><span class="orgnm">${av(o.logo,'','data-tint')}<span class="evnm"><b>${esc(o.nombre)}</b><small>${esc([o.deporte,o.ubicacion||'Sin sede'].filter(Boolean).join(' · '))} · ${n} competencia(s)</small></span></span>${ic('chev')}</a><button class="dots" data-omenu="${o.id}" aria-label="Acciones de ${esc(o.nombre)}">⋯</button></li>`;
    }).join('')||`<li class="plain">${empty('building','Aún no tienes organizaciones','Crea la tuya o busca una abajo para solicitar ingreso.',`<button class="sec" data-onew>${ic('plus')}Crear organización</button>`)}</li>`;
  };
  const items=o=>{
    const adm=isSuper()||(o.admins||[]).includes(mail()),L=[{k:'abrir',t:'Abrir organización',ic:'chev',fn:()=>location.hash='#/o/'+o.id}];
    if(adm)L.push({k:'ed',t:'Editar organización',ic:'sliders',fn:()=>orgModal({org:o,onSaved:pinta})});
    if(isSuper())L.push({sep:1},{k:'del',t:'Borrar organización',ic:'ban',danger:true,fn:async()=>{if(await borrarOrg(o.id))pinta();}});
    return L;
  };
  const pintaReq=()=>{
    const box=$('#reqs');if(!box)return;
    box.innerHTML=ORGREQ.length?`<h2>Solicitudes recibidas <span class="tag">${ORGREQ.length}</span></h2><ul>${ORGREQ.map(r=>solicItem(r,true)).join('')}</ul>`:'';
    const my=$('#sreq');if(my)my.innerHTML=MISREQ.length?`<h2>Mis solicitudes</h2><ul>${MISREQ.map(r=>solicItem(r,false)).join('')}</ul>`:'';
  };
  const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const drawP=()=>{
    const box=$('#op');if(!box)return;
    const q=norm(($('#oq')&&$('#oq').value)||''),mine=new Set(ORGS.map(o=>o.id));
    const list=ORGSPUB.filter(o=>!mine.has(o.id)&&(!q||norm(o.nombre).includes(q)||norm(o.ubicacion).includes(q)||norm(o.deporte).includes(q)));
    if(!list.length){
      box.innerHTML=ORGSPUB.length?empty('search','Sin coincidencias','Prueba con otro nombre o sede.'):`<div class="desc"><b>Aún no hay organizaciones para mostrar</b><p>Si eres administrador de una organización existente, abre su ficha y guarda los cambios para publicarla aquí.</p></div>`;
      return;
    }
    box.innerHTML=list.map(o=>`<div class="plcard"><span class="plav">${o.logo?`<img class="av" data-tint src="${esc(o.logo)}" alt="">`:`<span class="plph">${ic('building')}</span>`}</span><span class="pltx"><b>${esc(o.nombre||'Organización')}</b><small>${esc([o.deporte,o.ubicacion||'Sin sede'].filter(Boolean).join(' · '))}</small></span><button class="sec mini" data-join="${o.id}">Solicitar</button></div>`).join('');
  };
  pinta();pintaReq();drawP();
  Promise.all([cargaORGSPUB(),cargaSolicitudes()]).then(()=>{if(!$('#reqs'))return;pintaReq();drawP();}).catch(()=>{});
  const sync=async()=>{
    const faltan=ORGS.filter(o=>(o.admins||[]).includes(mail())&&!ORGSPUB.some(p=>p.id===o.id));
    if(faltan.length){await Promise.all(faltan.map(o=>espejaOrg(o)));await cargaORGSPUB();drawP();}
  };sync();
  $('#orgNew').onclick=()=>orgModal();
  $('#lo').onclick=e=>{
    const mb=e.target.closest('[data-omenu]');
    if(mb){const o=ORGS.find(x=>x.id===mb.dataset.omenu);if(o)abrirMenu(mb,items(o));return;}
    if(e.target.closest('[data-onew]'))return orgModal();
  };
  const oq=$('#oq');if(oq)oq.oninput=drawP;
  $('#op').onclick=e=>{const b=e.target.closest('[data-join]');if(!b)return;const o=ORGSPUB.find(x=>x.id===b.dataset.join);if(o)solicitudModal({org:o});};
}
function solicitudModal({org}={}){
  if(!org)return;
  if(!isVerified())return verifica();
  if(ORGS.some(o=>o.id===org.id))return toast('Ya perteneces a esta organización.','err');
  if(MISREQ.some(r=>r.orgId===org.id&&r.estado==='pendiente'))return toast('Ya tienes una solicitud pendiente para esta organización.','err');
  const B=modalBox(`<div class="mhead"><h3>Solicitar ingreso</h3><button type="button" class="x" data-close aria-label="Cerrar">✕</button></div>
    <p class="sub">Organización: <b>${esc(org.nombre||'')}</b></p>
    <form id="fsol">
      <div class="lab">Quiero entrar como</div>
      <select name="rol"><option value="juez">Juez</option><option value="admin">Administrador</option></select>
      <div class="lab">Mensaje para el administrador (opcional)</div>
      <textarea name="msg" rows="2" maxlength="300" placeholder="Ej. Soy juez de la región norte"></textarea>
      <div class="mrow"><button type="button" class="sec" data-close>Cancelar</button><button type="submit" id="fsolok">Enviar solicitud</button></div>
    </form>`);
  const form=B.body.querySelector('#fsol');
  form.onsubmit=async e=>{
    e.preventDefault();const btn=form.querySelector('#fsolok');btn.disabled=true;btn.textContent='Enviando…';
    try{
      const dato={orgId:org.id,orgNombre:org.nombre||'',email:mail(),uid:user.uid,nombre:user.displayName||'',rol:form.rol.value,mensaje:form.msg.value.trim().slice(0,300),estado:'pendiente',creado:Date.now()};
      const ref=db.collection('solicitudes').doc(),b=db.batch();
      b.set(ref,dato);
      b.set(db.collection('organizaciones').doc(org.id).collection('solicitudes').doc(ref.id),dato);
      await b.commit();
    }
    catch(x){btn.disabled=false;btn.textContent='Enviar solicitud';return toast('No se pudo enviar ('+(x.code||x.message)+').'+(x.code==='permission-denied'?' Confirma tu correo.':''),'err');}
    B.close();toast('Solicitud enviada. El administrador la verá en Organizaciones.');await cargaSolicitudes();route();
  };
}
function organizacion(){
  EV='';const sup=isSuper();
  const o=ORGS.find(x=>x.id===ORG);
  if(!o){app.innerHTML=nav()+`<div class="wrap"><h2>Organización</h2><p class="sub">No encuentro esta organización o no tienes acceso.</p><p class="sub"><a href="#/organizaciones">Volver a mis organizaciones</a></p></div>`;return;}
  const adm=isOrgAdmin(o);
  const evs0=MIS.filter(e=>e.organizacionId===ORG),porPagar=evs0.filter(e=>e.pagado===false).length;
  app.innerHTML=nav()+`<div class="wrap">
    <div class="hero">${av(o.logo,'lg','data-tint')}<div><h2>${esc(o.nombre)}</h2><div class="tags">${[o.deporte,o.ubicacion].filter(Boolean).map(x=>`<span class="tag lt">${esc(x)}</span>`).join('')}</div></div>${adm?`<button class="dots" id="orgMenu" aria-label="Acciones de la organización">⋯</button>`:''}</div>
    ${o.descripcion?`<p class="desc">${esc(o.descripcion)}</p>`:''}
    <div class="hrow"><h2>Competencias</h2>${adm?`<div class="row"><button class="sec mini" id="syncOrg">${ic('users')}Actualizar acceso de jueces</button><button class="mini" id="nev">${ic('plus')}Nueva</button></div>`:''}</div>
    <p class="sub">${evs0.length} competencia(s)${porPagar?' · <b style="color:var(--wine)">'+porPagar+' por pagar</b>':''}${adm?' · Los miembros de esta organización reciben acceso a sus competencias.':''}</p><ul id="le"></ul>
    <div id="osolic"></div>
    <p class="sub"><a href="#/organizaciones">← Mis organizaciones</a> · <a href="#/eventos">Mis competencias</a></p></div>`;
  const pinta=()=>{
    const evs=MIS.filter(e=>e.organizacionId===ORG);
    $('#le').innerHTML=evs.map(e=>{
      const soyAdmin=isEventAdmin(e);
      return `<li class="evcard"><a class="evl" href="#/e/${e.id}/${soyAdmin?'categorias':'juez'}"><span class="evnm"><b>${esc(e.nombre)}</b><small>${soyAdmin?'Administrador':'Juez'}</small></span><span class="evbadges">${estadoEv(e)}</span></a><button class="dots" data-menu="${e.id}" aria-label="Acciones de ${esc(e.nombre)}">⋯</button></li>`;
    }).join('')||`<li class="plain">${empty('calendar','Aún no hay competencias',adm?'Crea la primera y compártela con tus atletas.':'Si esta organización ya tiene competencias, pide a su administrador que actualice el acceso a ellas.',adm?`<button class="sec" data-new>${ic('plus')}Crear competencia</button>`:'')}</li>`;
  };
  pinta();
  if(adm)sincronizaMiembrosOrg(ORG).then(async changed=>{if(changed&&location.hash==='#/o/'+ORG){await cargaTodo();route();}});
  const os=$('#osolic');
  if(os&&adm){
    const rs=ORGREQ.filter(r=>r.orgId===ORG);
    os.innerHTML=rs.length?`<h2>Solicitudes pendientes <span class="tag">${rs.length}</span></h2><ul>${rs.map(r=>solicItem(r,true)).join('')}</ul>`:'';
  }
  const nev=$('#nev');if(nev)nev.onclick=()=>eventoModal({orgId:ORG,onSaved:()=>route()});
  const sync=$('#syncOrg');if(sync)sync.onclick=async()=>{sync.disabled=true;sync.textContent='Actualizando…';await sincronizaMiembrosOrg(ORG,{silencioso:false});await cargaTodo();route();};
  const om=$('#orgMenu');
  if(om)om.onclick=()=>{
    const it=[{k:'ed',t:'Editar organización',ic:'sliders',fn:()=>orgModal({org:o,onSaved:()=>route()})}];
    if(sup)it.push({sep:1},{k:'del',t:'Borrar organización',ic:'ban',danger:true,fn:async()=>{if(await borrarOrg(ORG))location.hash='#/organizaciones';}});
    abrirMenu(om,it);
  };
  $('#le').onclick=async e=>{
    const mb=e.target.closest('[data-menu]');
    if(mb){const ev=MIS.find(x=>x.id===mb.dataset.menu);if(ev)abrirMenu(mb,menuEvento(ev,pinta));return;}
    if(e.target.closest('[data-new]'))return eventoModal({orgId:ORG,onSaved:()=>route()});
  };
}
function unirse(){
  const ui=()=>$('#ui');
  app.innerHTML=nav()+`<div class="wrap" id="ui"><p class="sub">Cargando competencia…</p></div>`;
  db.collection('eventos_publicos').doc(EV).get().then(s=>{
    if(!s.exists){ui().innerHTML='<h2>Enlace no válido</h2><p class="sub">Este competencia no existe o fue borrado.</p>';return;}
    const e=s.data(),nombre=esc(e.nombre||'Competencia');fijaNombreEv(e.nombre||'');
    if(e.pagado===false){ui().innerHTML=`<h2>${nombre}</h2><p class="sub">El organizador todavía no ha activado esta competencia. Vuelve a abrir el enlace cuando esté activo.</p>`;return;}
    if(e.juezLink!==true){ui().innerHTML=`<h2>${nombre}</h2><p class="sub">El organizador aún no abrió el registro de jueces para esta competencia. Pídele el enlace bueno.</p>`;return;}
    const soy=MIS.some(x=>x.id===EV);
    ui().innerHTML=`<h2>${nombre}</h2>
      <div class="desc"><b>Invitación para jueces</b><p>Al unirte podrás capturar repeticiones y tiempos de los atletas. Entrarás con tu cuenta de ScoReps.</p></div>
      ${soy?'<p class="sub">Ya estás asignado a esta competencia.</p><button id="uj">Ir a juzgar</button>':'<button id="uj">Unirme como juez</button>'}
      <p class="sub"><a href="#/e/${EV}/ranking">Ver ranking público</a></p>`;
    const b=$('#uj');
    b.onclick=async()=>{
      if(soy){location.hash='#/e/'+EV+'/juez';return;}
      b.disabled=true;b.textContent='Uniéndome…';
      try{
        await db.collection('eventos').doc(EV).update({
          miembros:firebase.firestore.FieldValue.arrayUnion(mail())
        });
      }catch(x){b.disabled=false;b.textContent='Unirme como juez';return toast('No se pudo unir ('+(x.code||x.message)+'). Puede que el registro esté cerrado.','err');}
      await cargaTodo();location.hash='#/e/'+EV+'/juez';
    };
  }).catch(()=>{ui().innerHTML='<h2>Enlace no válido</h2><p class="sub">No se pudo leer la competencia. Revisa tu conexión.</p>';});
}
function bloqueado(){app.innerHTML=nav()+`<div class="wrap"><h2>Competencia pendiente</h2><p class="sub">Esta competencia todavía no está activa. El organizador debe completar el pago para desbloquearla.</p><p class="sub"><a href="#/eventos">Volver a mis competencias</a></p></div>`;}
function pagoEvento(){
  const e=MIS.find(x=>x.id===EV)||{},sup=isSuper(),pagado=e.pagado!==false,est=(e.pago&&e.pago.estado)||'pendiente',org=ORGS.find(x=>x.id===e.organizacionId);
  const PG=(typeof PAGO!=='undefined')?PAGO:{};
  const precio=PG.precio>0?'$'+PG.precio+' '+(PG.moneda||'MXN'):'Por definir';
  const datos=PG.clabe?`<div class="desc"><b>Transferencia</b><p>Banco: ${esc(PG.banco||'')}<br>CLABE: ${esc(PG.clabe)}<br>Titular: ${esc(PG.titular||'')}</p></div>`:'<p class="sub">Pide los datos de pago por WhatsApp.</p>';
  app.innerHTML=nav()+`<div class="wrap"><div class="evt">${esc(e.nombre||'')}</div>${org?`<p class="sub">Organización: <b>${esc(org.nombre)}</b></p>`:''}
    ${pagado?`<div class="hero"><div><h2>Competencia activa</h2><p class="sub">La administración y el ranking están desbloqueados.</p></div></div><button id="ir">Administrar competencia</button>`
    :`<h2>Activar competencia</h2><p class="sub">Para crear rutinas, atletas y jueces, activa esta competencia.</p>
      <div class="kp"><div class="big"><b>${precio}</b><span>por competencia</span></div></div>
      <div class="desc"><b>Incluye</b><p>Ranking público en vivo · contador de repeticiones y tiempos para jueces · cálculo automático del ranking · perfiles de atletas y jueces · exportación a Excel.</p></div>
      ${datos}${PG.clabe?`<button class="sec" id="cc">Copiar datos de pago</button>`:''}<p class="sub">${esc(PG.nota||'')}</p>
      ${PG.whatsapp?`<button id="wa">Enviar comprobante por WhatsApp</button>`:''}
      ${est==='revision'?'<p class="sub"><b>Comprobante en revisión.</b> La competencia se activará al confirmar el pago; vuelve a entrar en un rato.</p>':'<button id="av" class="sec">Ya transferí</button>'}
      ${sup?'<button id="ok">Marcar como pagada</button>':''}`}
    <p class="sub"><a href="#/e/${EV}/ranking">Ver ranking público</a>${org?` · <a href="#/o/${org.id}">Mi organización</a>`:''} · <a href="#/eventos">Mis competencias</a></p></div>`;
  const q=(s,f)=>{const x=$(s);if(x)x.onclick=f;};
  q('#ir',()=>location.hash='#/e/'+EV+'/categorias');
  q('#wa',()=>{const t=encodeURIComponent('Quiero pagar la competencia '+(e.nombre||'')+(org?' de '+org.nombre:'')+' ('+precio+'). Envío mi comprobante.');window.open('https://wa.me/'+PG.whatsapp+'?text='+t,'_blank');});
  q('#cc',()=>{const txt='Banco: '+(PG.banco||'')+'\nCLABE: '+(PG.clabe||'')+'\nTitular: '+(PG.titular||'')+'\nConcepto: '+(e.nombre||'competencia')+(org?' ('+org.nombre+')':'');copyText(txt,'Datos de pago copiados','Copiar datos de pago');});
  q('#av',async()=>{try{await db.collection('eventos').doc(EV).update({pago:{estado:'revision',fecha:Date.now(),por:mail()}});}catch(x){return toast('No se pudo avisar ('+(x.code||x.message)+').','err');}await cargaTodo();toast('Aviso enviado. La competencia se activará al confirmar el pago.');route();});
  q('#ok',async()=>{if(!(await ask('¿Marcar como pagada?',{title:'Marcar pagada',ok:'Marcar pagada'})))return;
    if(await cambiarPago(EV,true))route();});
}

const errAuth=e=>{const c=(e&&e.code)||'';if(c.includes('invalid-email'))return'El correo no es válido.';if(c.includes('user-not-found')||c.includes('wrong-password')||c.includes('invalid-credential'))return'Correo o contraseña incorrectos.';if(c.includes('email-already-in-use'))return'Ese correo ya tiene cuenta. Entra o recupera tu contraseña.';if(c.includes('weak-password'))return'La contraseña necesita al menos 6 caracteres.';if(c.includes('too-many-requests'))return'Demasiados intentos. Espera un momento.';if(c.includes('account-exists-with-different-credential'))return'Ese correo ya tiene una cuenta con contraseña. Entra con tu contraseña.';if(c.includes('unauthorized-domain'))return'Este dominio no está autorizado para Google. Avisa al administrador.';if(c.includes('operation-not-allowed'))return'El acceso con Google no está activado. Usa correo y contraseña.';if(c.includes('popup-blocked'))return'El navegador bloqueó la ventana de Google. Activa las ventanas emergentes.';if(c.includes('network'))return'Sin conexión. Revisa tu internet.';return'No se pudo completar ('+c+').';};
const googleEntrar=async erSel=>{
  const er=erSel?$(erSel):null,prov=()=>{const p=new firebase.auth.GoogleAuthProvider();p.setCustomParameters({prompt:'select_account'});return p;};
  try{await auth.signInWithPopup(prov());}
  catch(e){const c=e.code||'';
    if(c==='auth/popup-blocked'||c==='auth/operation-not-supported-in-this-environment'||c==='auth/cancelled-popup-request'){
      try{await auth.signInWithRedirect(prov());}catch(x){const m=errAuth(x);if(er)er.textContent=m;else toast(m,'err');}
      return;}
    if(c==='auth/popup-closed-by-user')return;
    const m=errAuth(e);if(er)er.textContent=m;else toast(m,'err');
  }
};
const GIC='<svg class="gicon" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/></svg>';
function login(){
  const pend=(()=>{try{return sessionStorage.getItem('jcnext')?'<p class="sub">Al entrar volverás a la invitación de la competencia.</p>':'';}catch(e){return'';}})();
  let rec='';try{rec=sessionStorage.getItem('jcerr')||'';sessionStorage.removeItem('jcerr');}catch(e){}
  app.innerHTML=nav()+`<div class="wrap"><img class="authlogo" src="logo-ink.png?v=25" alt="ScoReps"><h2>Entrar</h2>${pend}<input id="em" type="email" placeholder="Correo" autocomplete="username"><input id="pw" type="password" placeholder="Contraseña" autocomplete="current-password"><button id="go">Entrar</button><p class="sub"><a href="#" id="olv">Olvidé mi contraseña</a></p><p class="err" id="er">${esc(rec)}</p><div class="or"><span>o</span></div><button class="sec gbtn" id="gg">${GIC}Continuar con Google</button><p class="sub">¿No tienes cuenta? <a href="#/registro"><b>Crear cuenta</b></a></p></div>`;
  $('#gg').onclick=()=>googleEntrar('#er');
  $('#go').onclick=()=>auth.signInWithEmailAndPassword($('#em').value.trim().toLowerCase(),$('#pw').value).catch(e=>$('#er').textContent=errAuth(e));
  $('#olv').onclick=async e=>{e.preventDefault();const em=($('#em').value||'').trim().toLowerCase();if(!em)return $('#er').textContent='Escribe tu correo arriba y vuelve a tocar.';try{await auth.sendPasswordResetEmail(em);$('#er').textContent='Te envié un correo para cambiar tu contraseña.';}catch(x){$('#er').textContent=errAuth(x);}};
}
function registro(){
  const pend=(()=>{try{return sessionStorage.getItem('jcnext')?'<p class="sub">Al crear tu cuenta volverás a la invitación de la competencia.</p>':'';}catch(e){return'';}})();
  app.innerHTML=nav()+`<div class="wrap"><img class="authlogo" src="logo-ink.png?v=25" alt="ScoReps"><h2>Crear cuenta</h2><p class="sub">Para organizadores y jueces. Con Google entras ya verificado; con correo te enviaremos un enlace y la app se activará sola al confirmarlo.</p>${pend}<input id="rn" placeholder="Tu nombre" autocomplete="name"><input id="re" type="email" placeholder="Correo" autocomplete="email"><input id="rp" type="password" placeholder="Contraseña (mínimo 6)" autocomplete="new-password"><input id="rp2" type="password" placeholder="Repite la contraseña" autocomplete="new-password"><label class="chk"><input type="checkbox" id="rok"> Acepto los <a href="#/terminos" target="_blank" rel="noopener">Términos de uso</a> y la <a href="#/privacidad" target="_blank" rel="noopener">Política de Privacidad</a>.</label><button id="rg">Crear cuenta</button><p class="err" id="rer"></p><div class="or"><span>o</span></div><button class="sec gbtn" id="gg">${GIC}Crear cuenta con Google</button><p class="sub">¿Ya tienes cuenta? <a href="#/login"><b>Entrar</b></a></p></div>`;
  $('#gg').onclick=()=>{if(!$('#rok').checked)return $('#rer').textContent='Marca que aceptas los términos y la privacidad.';googleEntrar('#rer');};
  $('#rg').onclick=async()=>{
    const n=$('#rn').value.trim(),em=$('#re').value.trim().toLowerCase(),p=$('#rp').value,p2=$('#rp2').value,er=$('#rer');
    if(!n)return er.textContent='Escribe tu nombre.';
    if(!em)return er.textContent='Escribe tu correo.';
    if(p.length<6)return er.textContent='La contraseña necesita al menos 6 caracteres.';
    if(p!==p2)return er.textContent='Las contraseñas no coinciden.';
    if(!$('#rok').checked)return er.textContent='Marca que aceptas los términos y la privacidad.';
    er.textContent='Creando cuenta…';
    try{const c=await auth.createUserWithEmailAndPassword(em,p);await c.user.updateProfile({displayName:n});await c.user.sendEmailVerification(accionCorreo()).catch(()=>{});user=auth.currentUser;await cargaTodo();toast('Cuenta creada. Confirma el correo que te enviamos.');route();}
    catch(x){er.textContent=errAuth(x);}
  };
}

function categorias(){
  let DD=null;
  app.innerHTML=nav()+`<div class="wrap">
    <div id="hd"></div>
    <div class="hrow"><h2>Categorías</h2><button class="mini" id="pnew">${ic('plus')}Nueva categoría</button></div>
    <p class="sub">Estas son las categorías de la competencia. Toca “Editar” para cambiar su rutina, puntuación o modalidad.</p>
    <ul id="lp"><li class="plain"><p class="sub">Cargando categorías…</p></li></ul>
  </div>`;
  const pinta=D=>{
    DD=D;
    $('#hd').innerHTML=cabecera(D.ev||{},D.ev.orgNombre||'');
    $('#lp').innerHTML=(D.p||[]).map(p=>{
      const h=p.herramientas||{},max=esMax(p),mov=(((bl(p)||[])[0]||{}).rutina||[])[0]||{};
      const tools=max?'':[h.nulasResta?'Nulas descuentan 1 punto':'',h.isoMinSeg?'Isométricos válidos desde '+h.isoMinSeg+' s':'',h.penalizaIso&&h.castigoIso?'Castigo al romper: '+ser(h.castigoIso):''].filter(Boolean).join(' · ');
      const desc=max
        ?nombreModalidad(tamEquipo(p))+' · '+modoNombre(p)+' · '+(mov.nombre||'Movimiento')
        :nombreModalidad(tamEquipo(p))+' · '+modoNombre(p)+' · '+bl(p).map(b=>TN[b.tipo]+(b.cap?' '+fmt(b.cap):'')+': '+b.rutina.map(e=>ser(e)).join(', ')).join(' | ');
      return li(p.nombre,desc+(tools?' · '+tools:''),'pruebas',p.id,1);
    }).join('')||'<li>Aún no hay categorías</li>';
  };
  const abrir=id=>{
    if(!id)return categoriaModal({D:DD,onSaved:()=>{if(DD)pinta(DD);}});
    const p=DD&&(DD.p||[]).find(x=>x.id===id);
    if(p)categoriaModal({p,D:DD,onSaved:()=>{if(DD)pinta(DD);}});
  };
  const bnew=$('#pnew');if(bnew)bnew.onclick=()=>abrir('');
  const lp=$('#lp');
  if(lp)lp.onclick=e=>{const b=e.target.closest('[data-ed]');if(b)abrir(b.dataset.ed);};
  datos(D=>pinta(D));
}
function categoriaModal({p=null,D=null,onSaved=null}={}){
  const esEdit=!!p,data=D||{p:[],a:[],r:[]};
  const B=modalBox(`<div class="mhead"><h3>${esEdit?'Editar categoría':'Nueva categoría'}</h3><button type="button" class="x" data-close aria-label="Cerrar">✕</button></div>
    <form id="fp">
      <div class="lab">Nombre de la categoría</div>
      <input name="n" placeholder="Nombre de la categoría" required autocomplete="off">
      <div class="lab">Puntuación</div>
      <select name="pun" id="punSel"><option value="reps">Repeticiones</option><option value="pct">Porcentaje</option><option value="maxreps">Max Reps</option><option value="maxtime">Max Time</option></select>
      <p class="sub" id="modehelp">Elige cómo se puntúa.</p>
      <div class="lab">Número de atletas en esta categoría</div>
      <input name="tamEquipo" type="number" min="1" max="100" step="1" value="1" placeholder="2">
      <p class="sub">1 = individual · 2 = parejas · 3 = tríos.</p>
      <div id="blocksBox"><div id="bl"></div><button type="button" id="ab" class="sec">${ic('plus')}Agregar etapa</button></div>
      <div id="maxBox" hidden><div class="lab">Movimiento</div><input name="maxMov" placeholder="Ej. Pull Ups" autocomplete="off"><p class="sub" id="maxHelp">Solo se mide un movimiento.</p></div>
      <details class="ad toolsec"><summary><h3>Opciones avanzadas</h3><small>Castigos y nulas</small></summary><div class="ab">
        <label class="chk"><input type="checkbox" name="nulasResta"> Las nulas restan un punto</label>
        <div class="lab">Mínimo de un isométrico (segundos)</div><input name="isoMinSeg" type="number" min="0" step="0.5" value="0"><p class="sub">0 = tiempo completo.</p>
        <label class="chk"><input type="checkbox" name="penalizaIso"> Castigo al romper un isométrico</label><input name="castigoIso" placeholder="Ej. Burpees 5"><p class="sub">Puedes usar “/” para un castigo por ejercicio.</p>
      </div></details>
      <div class="mrow"><button type="button" class="sec" data-close>Cancelar</button><button type="submit" id="gpr">${esEdit?'Guardar cambios':'Guardar categoría'}</button></div>
    </form>`);
  const f=B.body.querySelector('#fp');
  const q=n=>f.querySelector('[name="'+n+'"]');
  const nom=q('n'),pun=q('pun'),tam=q('tamEquipo'),blEl=f.querySelector('#bl'),abBtn=f.querySelector('#ab'),maxBox=f.querySelector('#maxBox'),blocksBox=f.querySelector('#blocksBox'),toolsec=f.querySelector('.toolsec'),help=f.querySelector('#modehelp'),maxMov=q('maxMov'),maxHelp=f.querySelector('#maxHelp'),nulas=q('nulasResta'),isoMin=q('isoMinSeg'),penaliza=q('penalizaIso'),castigo=q('castigoIso'),okBtn=f.querySelector('#gpr');
  const addB=b=>{
    const d=document.createElement('div');d.className='blq';
    d.innerHTML=`<div class="row"><select class="tp"><option value="cap">FOR TIME</option><option value="amrap">AMRAP</option><option value="libre">Sin tiempo</option></select><input class="cp" type="number" min="0.5" step="0.5" placeholder="Minutos"></div><input class="mv" type="number" min="1" placeholder="AMRAP: segundos sin repetición"><textarea rows="4" placeholder="Un ejercicio por línea.&#10;20 Push Ups&#10;Pull Ups"></textarea><p class="sub">AMRAP: puedes escribir solo el movimiento, sin repeticiones.</p><button type="button" class="del">Quitar etapa</button>`;
    const tp=d.querySelector('.tp'),cp=d.querySelector('.cp'),mv=d.querySelector('.mv'),sh=()=>{cp.hidden=tp.value==='libre';mv.hidden=tp.value!=='amrap';};
    tp.onchange=sh;d.querySelector('.del').onclick=()=>{if(blEl.children.length>1)d.remove();};
    if(b){tp.value=b.tipo;cp.value=b.cap?b.cap/60:'';mv.value=b.mueve||'';d.querySelector('textarea').value=(b.rutina||[]).map(ser).join('\n');}
    sh();blEl.appendChild(d);
  };
  const syncMode=()=>{
    const max=esMax({pun:pun.value});
    maxBox.hidden=!max;blocksBox.hidden=max;toolsec.hidden=max;
    maxMov.placeholder=pun.value==='maxtime'?'Ej. Plancha':'Ej. Pull Ups';
    maxHelp.textContent='Solo se mide un movimiento.';
    help.textContent=max?'Un movimiento, sin etapas.':pun.value==='pct'?'100 puntos = rutina completa.':'1 punto por repetición.';
  };
  const h=p&&p.herramientas||{},max=esEdit&&esMax(p),mov=esEdit?((((bl(p)||[])[0]||{}).rutina||[])[0]||{}):{};
  nom.value=esEdit?(p.nombre||''):'';
  pun.value=esEdit?(p.pun||'reps'):'reps';
  tam.value=esEdit?tamEquipo(p):1;
  nulas.checked=!!h.nulasResta;
  isoMin.value=h.isoMinSeg||0;
  penaliza.checked=!!h.penalizaIso;
  castigo.value=h.castigoIso?ser(h.castigoIso):'';
  maxMov.value=esEdit&&max?(p.maxMov||mov.nombre||''):'';
  blEl.innerHTML='';
  if(esEdit&&!max)(bl(p)||[]).forEach(addB);else addB();
  pun.onchange=syncMode;
  abBtn.onclick=()=>addB();
  syncMode();
  f.onsubmit=async e=>{
    e.preventDefault();
    const nombre=nom.value.trim(),modoVal=pun.value,max=esMax({pun:modoVal}),old=esEdit?p:null;
    const tamRaw=Number(tam.value||1);
    if(!nombre)return toast('Escribe el nombre de la categoría.','err');
    if(!['reps','pct','maxreps','maxtime'].includes(modoVal))return toast('Elige una forma de puntuación válida.','err');
    if(!Number.isInteger(tamRaw)||tamRaw<1||tamRaw>100)return toast('El tamaño del equipo debe ser un número entero entre 1 y 100.','err');
    const tieneRes=esEdit&&(data.r||[]).some(r=>r.pruebaId===p.id);
    if(tieneRes){
      if((p.pun||'reps')!==modoVal)return toast('No puedes cambiar la forma de puntuación de una categoría con resultados.','err');
      if(tamEquipo(p)!==tamRaw)return toast('No puedes cambiar el tamaño del equipo de una categoría con resultados.','err');
    }
    let bs=[],herramientas={nulasResta:false,isoMinSeg:0,penalizaIso:false,castigoIso:null},maxMovVal='';
    if(max){
      maxMovVal=maxMov.value.trim();
      if(!maxMovVal)return toast('Escribe el movimiento que se va a medir.','err');
      const oldMov=old?((((bl(old)||[])[0]||{}).rutina||[])[0]||{}):{};
      if(tieneRes&&(old.maxMov||oldMov.nombre||'')!==maxMovVal)return toast('No puedes cambiar el movimiento de una categoría con resultados.','err');
      bs=[{tipo:'libre',cap:0,rutina:[{nombre:maxMovVal,max:true}],mueve:0}];
    }else{
      for(const d of blEl.children){
        const tipo=d.querySelector('.tp').value,cap=Math.round((+d.querySelector('.cp').value||0)*60),allowNoReps=tipo==='amrap';
        const ls=d.querySelector('textarea').value.split('\n').map(x=>x.trim()).filter(Boolean),rutina=ls.map(x=>pr(x,allowNoReps));
        if(rutina.includes(null))return toast('No entendí esta línea: '+ls[rutina.indexOf(null)],'err');
        if(!rutina.length||(tipo!=='libre'&&!cap))return toast('Cada etapa necesita ejercicios y, si es FOR TIME o AMRAP, los minutos.','err');
        const sinCantidad=rutina.filter(x=>x&&!x.reps&&!x.seg);
        if(sinCantidad.length){
          if(tipo!=='amrap')return toast('Escribe las repeticiones o el tiempo de cada ejercicio.','err');
          if(rutina.length!==1)return toast('En AMRAP sin reps deja un solo ejercicio por etapa.','err');
          if(sinCantidad[0].castigo)return toast('Un AMRAP sin reps no puede llevar castigo.','err');
          if(modoVal==='pct')return toast('Para AMRAP sin reps usa puntuación por repeticiones.','err');
        }
        bs.push({tipo,cap:tipo==='libre'?0:cap,rutina,mueve:tipo==='amrap'?(+d.querySelector('.mv').value||0):0});
      }
      const nulasResta=nulas.checked,isoMinRaw=Number(isoMin.value||0),isoMinSeg=Math.max(0,isoMinRaw),penalizaIso=penaliza.checked,castigoVal=(castigo.value||'').trim(),isometricos=bs.flatMap(b=>b.rutina).filter(x=>x.seg).map(x=>x.seg),castigoIso=castigoVal?pl(castigoVal):null;
      const validoMov=(x,noReps)=>!!x&&!!x.nombre&&((x.reps>0)||(x.seg>0)||(noReps&&!x.castigo))&&(!x.castigo||((x.castigo.reps>0)||(x.castigo.seg>0)));
      if(!Number.isFinite(isoMinRaw))return toast('El mínimo isométrico debe ser un número válido.','err');
      const invalid=bs.flatMap(b=>b.rutina.map(x=>[x,b.tipo])).find(([x,tipo])=>!validoMov(x,tipo==='amrap'));
      if(invalid)return toast('Cada ejercicio y castigo debe tener nombre y una cantidad o tiempo mayor a cero.','err');
      if(isoMinSeg>0&&isometricos.length&&isoMinSeg>Math.min(...isometricos))return toast('El mínimo no puede superar el menor tiempo isométrico de esta categoría.','err');
      if(penalizaIso&&!castigoIso)return toast('Escribe el castigo para los isométricos, por ejemplo “Burpees 5”.','err');
      if(castigoVal&&!castigoIso)return toast('No entendí el castigo. Usa, por ejemplo, “Burpees 5” o “Plancha 10s”.','err');
      if(penalizaIso&&!validoMov(castigoIso))return toast('El castigo debe tener nombre y una cantidad o tiempo mayor a cero.','err');
      herramientas={nulasResta,isoMinSeg,penalizaIso,castigoIso:penalizaIso?castigoIso:null};
    }
    const dato={evento:EV,nombre,pun:modoVal,tamEquipo:tamRaw,bloques:bs,herramientas,maxMov:maxMovVal};
    okBtn.disabled=true;
    try{
      if(esEdit){
        await db.collection('pruebas').doc(p.id).set(dato,{merge:true});
        const i=(data.p||[]).findIndex(x=>x.id===p.id);if(i>=0)Object.assign(data.p[i],dato);
      }else{
        const creado=Date.now(),ref=await db.collection('pruebas').add({...dato,creado});
        if(Array.isArray(data.p))data.p.push({id:(ref&&ref.id)||('nuevo_'+creado),...dato,creado});
      }
    }
    catch(x){okBtn.disabled=false;return toast('No se pudo guardar ('+(x.code||x.message)+').','err');}
    B.close();toast(esEdit?'Categoría actualizada':'Categoría creada');
    if(onSaved)onSaved();
  };
}
function jueces(){
  let DD=null;
  app.innerHTML=nav()+`<div class="wrap">
    <div id="hd"></div>
    <div class="hrow"><h2>Jueces</h2><button class="mini" id="jinv">${ic('link')}Invitación de jueces</button></div>
    <p class="sub">Conteos registrados por juez en esta competencia. Se arma con los conteos de los resultados, sin exponer correos.</p>
    <ul id="lj"><li class="plain"><p class="sub">Cargando jueces…</p></li></ul>
  </div>`;
  const pinta=D=>{
    DD=D;
    $('#hd').innerHTML=cabecera(D.ev||{},D.ev.orgNombre||'');
    const js=new Map();(D.r||[]).forEach(r=>{const k=r.juezUid||r.juez||'—',j=js.get(k)||{id:k,nombre:r.juez||'Juez',foto:r.juezFoto||'',n:0};j.n++;js.set(k,j);});
    const jlist=[...js.values()].sort((a,b)=>a.nombre.localeCompare(b.nombre));
    $('#lj').innerHTML=jlist.map(j=>`<li><span class="nm">${av(j.foto)}<span><b>${esc(j.nombre)}</b><small>${j.n} conteo(s)</small></span></span></li>`).join('')||'<li>Aún no hay conteos de jueces en esta competencia</li>';
  };
  const inv=$('#jinv');if(inv)inv.onclick=()=>invitarJuecesModal({onSaved:()=>{if(DD)pinta(DD);}});
  datos(D=>pinta(D));
}
function invitarJuecesModal({onSaved=null}={}){
  const ev=MIS.find(x=>x.id===EV)||{};
  const B=modalBox(`<div class="mhead"><h3>Invitación de jueces</h3><button type="button" class="x" data-close aria-label="Cerrar">✕</button></div>
    <form id="fev">
      <label class="chk"><input type="checkbox" name="jl"${ev.juezLink===true?' checked':''}> Permitir que los jueces se unan con el enlace</label>
      <p class="sub">Comparte el enlace con tus jueces. Al abrirlo, cada uno entra con su cuenta y se agrega solo, sin que escribas correos.</p>
      <button type="button" class="sec" id="cjl">${ic('link')}Copiar enlace para jueces</button>
      <div class="mrow"><button type="button" class="sec" data-close>Cancelar</button><button type="submit" id="fevok">Guardar invitación</button></div>
    </form>`);
  const f=B.body.querySelector('#fev'),jl=f.querySelector('[name="jl"]'),cjl=B.body.querySelector('#cjl'),okBtn=B.body.querySelector('#fevok');
  cjl.onclick=()=>{const on=jl.checked;copyText(juezLink(EV),'Enlace para jueces copiado'+(on?'':'. Activa la casilla y guarda la competencia para que funcione.'),'Copiar enlace para jueces');};
  f.onsubmit=async e=>{
    e.preventDefault();
    const val=jl.checked,cur=MIS.find(x=>x.id===EV)||{},pub=pubEv({...cur,juezLink:val});
    okBtn.disabled=true;
    try{const b=db.batch();b.update(db.collection('eventos').doc(EV),{juezLink:val});b.set(db.collection('eventos_publicos').doc(EV),pub,{merge:true});await b.commit();}
    catch(x){okBtn.disabled=false;return toast('No se pudo guardar ('+(x.code||x.message)+').','err');}
    B.close();await cargaTodo();
    toast(val?'Guardado. El enlace de jueces ya está activo.':'Guardado. El enlace de jueces quedó desactivado.');
    if(onSaved)onSaved();
  };
}
function resultados(){
  let DD=null,rc='';
  app.innerHTML=nav()+`<div class="wrap">
    <div id="hd"></div>
    <div class="hrow"><h2>Resultados</h2><div class="row"><button class="sec mini" id="rban">${ic('sliders')}Banner del ranking</button><button class="mini" id="exp">${ic('download')}Exportar a Excel</button></div></div>
    <p class="sub">Conteos por categoría. Exporta el ranking y el detalle a Excel.</p>
    <div class="chips" id="rch"></div>
    <ul id="lr"><li class="plain"><p class="sub">Cargando resultados…</p></li></ul>
  </div>`;
  const draw=D=>{
    DD=D;
    $('#hd').innerHTML=cabecera(D.ev||{},D.ev.orgNombre||'');
    if(rc&&!(D.p||[]).some(p=>p.id===rc))rc='';
    $('#rch').innerHTML=`<button class="chip${!rc?' on':''}" data-rc="">Todas</button>`+(D.p||[]).map(p=>`<button class="chip${p.id===rc?' on':''}" data-rc="${p.id}">${esc(p.nombre)}</button>`).join('');
    $('#lr').innerHTML=(D.r||[]).filter(r=>!rc||r.pruebaId===rc).map(r=>{
      const p=(D.p||[]).find(x=>x.id===r.pruebaId),max=p&&esMax(p);
      return li(r.nombre+' · '+(p?p.nombre:'?')+(max?' · '+modoNombre(p):' (etapa '+((r.bloque||0)+1)+')'),(p?val(r,p)+' '+uni(p):'')+' · '+(r.juez||'sin juez')+(r.done?'':' · en curso'),'resultados',r.id);
    }).join('')||'<li>Sin resultados</li>';
  };
  const rch=$('#rch');
  rch.onclick=e=>{const b=e.target.closest('.chip');if(!b||!DD)return;rc=b.dataset.rc||'';draw(DD);};
  const exp=$('#exp');exp.onclick=()=>{if(DD)exportar(DD,rc);};
  const rban=$('#rban');rban.onclick=()=>bannerModal({onSaved:()=>{if(DD)draw(DD);}});
  datos(D=>draw(D));
}
function bannerModal({onSaved=null}={}){
  const ev=MIS.find(x=>x.id===EV)||{};
  const B=modalBox(`<div class="mhead"><h3>Banner del ranking</h3><button type="button" class="x" data-close aria-label="Cerrar">✕</button></div>
    <form id="fban">
      <p class="sub">Se muestra arriba del ranking público. Opcional.</p>
      ${fpHTML('banner')}
      <div class="mrow"><button type="button" class="sec" data-close>Cancelar</button><button type="submit" id="fbanok">Guardar banner</button></div>
    </form>`);
  const f=B.body.querySelector('#fban'),fpEl=B.body.querySelector('.fp'),okBtn=B.body.querySelector('#fbanok');
  fpSet(fpEl,ev.banner||'');
  f.onsubmit=async e=>{
    e.preventDefault();
    const banner=fpEl.dataset.v||'',cur=MIS.find(x=>x.id===EV)||{},pub=pubEv({...cur,banner});
    okBtn.disabled=true;
    try{const b=db.batch();b.update(db.collection('eventos').doc(EV),{banner});b.set(db.collection('eventos_publicos').doc(EV),pub,{merge:true});await b.commit();}
    catch(x){okBtn.disabled=false;return toast('No se pudo guardar ('+(x.code||x.message)+').','err');}
    B.close();await cargaTodo();toast('Banner del ranking guardado');
    if(onSaved)onSaved();
  };
}

function publico(){
  let sel=null,blk='all',fsig='',DD=null,an=1;
  app.innerHTML=nav()+`<div class="wrap"><div id="hd"></div><div class="shrow" id="shr" hidden><button class="sec" id="qrr">${ic('qr')}Compartir ranking</button></div><div id="f"></div><div id="t"></div></div>`;
  const draw=D=>{
    const shr=$('#shr');
    if(D.ok.ev&&!D.ev.nombre){$('#hd').innerHTML='';if(shr)shr.hidden=true;$('#f').innerHTML='';$('#t').innerHTML=empty('calendar','Competencia no encontrada','Este enlace no existe o la competencia fue borrado.');return;}
    $('#hd').innerHTML=cabecera(D.ev,D.ev.orgNombre||'');
    if(D.ev.pagado===false){if(shr)shr.hidden=true;$('#f').innerHTML='';$('#t').innerHTML=empty('timer','Competencia en preparación','El organizador todavía no ha publicado este ranking.');return;}
    if(shr)shr.hidden=!D.ok.ev;
    if(!D.p.some(p=>p.id===sel)){sel=(D.p[0]||{}).id||'';blk='all';}
    const p=D.p.find(x=>x.id===sel),nbk=p?bl(p).length:0;
    const fs=JSON.stringify([D.p.map(x=>x.id+x.nombre+bl(x).length),sel,blk]);
    if(fs!==fsig){fsig=fs;
      $('#f').innerHTML=D.p.length?`<div class="lab">Categoría</div><div class="chips">${D.p.map(x=>`<button class="chip${x.id===sel?' on':''}" data-pr="${x.id}">${esc(x.nombre)}</button>`).join('')}</div>${nbk>1?`<select id="sb"><option value="all">Todas las etapas (suma)</option>${bl(p).map((b,k)=>`<option value="${k}">Etapa ${k+1} · ${TN[b.tipo]}</option>`).join('')}</select>`:''}`:'';
      const sb=$('#sb');if(sb)sb.value=blk;}
    if(!D.p.length){$('#t').innerHTML=empty('trophy','Aún no hay categorías','El organizador todavía no ha publicado categorías para esta competencia.');return;}
    const {rows,pos,u,A}=calc(D,sel,'',blk);
    const maxCat=p&&esMax(p);
     const pod=rows.length?`<div class="pod">${[1,0,2].filter(i=>rows[i]).map(i=>{const o=rows[i],dest=(o.atletaIds||[])[0]||o.id;return `<a class="pd p${Math.min(pos[i],3)}" href="${evHash('atleta/'+dest)}"><span class="pos">${pos[i]}</span>${fotoEntidad(o)}<div class="n">${esc(o.n)}</div><div class="s">${o.s}</div><div class="m">${u}</div></a>`;}).join('')}</div>`:empty('trophy','Aún no hay resultados','En cuanto los jueces capturen conteos aparecerán aquí.');
     const h=`<tr><th>#</th><th>Atleta / equipo</th><th>${maxCat?'Marca':'Puntaje'} (${u})</th>${maxCat?'':'<th>Etapas</th>'}<th>Tiempo</th><th>Nulas</th></tr>`+rows.map((o,i)=>{
       const par=o.pt.sort((x,y)=>x[0]-y[0]).map(x=>Math.round(x[1]*100)/100);
       const dest=(o.atletaIds||[])[0]||o.id;
       return `<tr style="animation-delay:${i*35}ms"><td><span class="rk">${pos[i]}</span></td><td>${fotoEntidad(o)}<a href="${evHash('atleta/'+dest)}">${esc(o.n)}</a>${o.equipoNombre?`<small class="d">${esc(o.equipoNombre)}</small>`:''}<small class="d">${esc(o.d.join(' · '))}</small></td><td><b>${o.s}</b>${par.length>1?`<small class="d">${par.join(' + ')}</small>`:''}</td>${maxCat?'':`<td>${o.k}/${o.nb}</td>`}<td>${fmtD(o.t)}</td><td>${o.nu}</td></tr>`;}).join('');
    $('#t').innerHTML=pod+(rows.length?`<div class="tw"><table class="${an?'an':''}">${h}</table></div>`:'');an=0;
  };
  $('#qrr').onclick=()=>{const e=(DD&&DD.ev)||{};compartir(e.nombre||'Ranking',rankLink(EV));};
  datos(D=>{DD=D;draw(D);});
  $('#f').onclick=e=>{const b=e.target.closest('.chip');if(!b)return;sel=b.dataset.pr;blk='all';an=1;draw(DD);};
  $('#f').onchange=e=>{if(e.target.id==='sb'){blk=e.target.value;an=1;draw(DD);}};
}
function atletas(){
  let DD=null;
  const adm=isEvAdmin();
  app.innerHTML=nav()+`<div class="wrap">
    <div id="hd"></div>
    <div class="hrow"><h2>Atletas</h2>${adm?`<button class="mini" id="anew">${ic('plus')}Nuevo atleta</button>`:''}</div>
    <p class="sub">${adm?'Agrega atletas y asígnalos a una categoría. Toca “Editar” para cambiar sus datos.':'Atletas inscritos en esta competencia.'}</p>
    <div id="teamStatus"></div>
    <div id="la"><p class="sub">Cargando atletas…</p></div>
  </div>`;
  const pinta=D=>{
    DD=D;
    $('#hd').innerHTML=cabecera(D.ev||{},D.ev.orgNombre||'');
    if(D.ev&&D.ev.pagado===false){
      $('#teamStatus').innerHTML='';
      $('#la').innerHTML=empty('timer','Competencia en preparación','El organizador todavía no ha publicado esta competencia.');
      return;
    }
    if(adm){
      const inc=(D.p||[]).filter(p=>tamEquipo(p)>1).flatMap(p=>equiposCategoria(D,p).incompletos.map(g=>p.nombre+': '+g.nombre+' ('+g.cantidad+'/'+g.esperados+')'));
      $('#teamStatus').innerHTML=inc.length?`<div class="desc"><b>Equipos incompletos</b><p>${esc(inc.join(' · '))}. Solo los equipos completos aparecerán para juzgar.</p></div>`:'';
    }
    const cs=[...new Set((D.a||[]).map(a=>a.cat||'Sin categoría'))].sort();
    $('#la').innerHTML=cs.map(c=>`<h3 class="gt">${esc(c)}</h3><ul>${(D.a||[]).filter(a=>(a.cat||'Sin categoría')===c).map(a=>{
      const sub=esc([a.equipoNombre||a.equipo?'Equipo '+(a.equipoNombre||a.equipo):'',a.club,a.lugar,a.edad?a.edad+' años':''].filter(Boolean).join(' · '));
      const nm=`<span class="nm">${av(a.foto)}<span><b>${esc(a.nombre)}</b><small>${sub}</small></span></span>`;
      return adm
        ?`<li>${nm}<span class="sacts"><button class="del" data-aedit="${a.id}">Editar</button><button class="del" data-c="atletas" data-id="${a.id}">Borrar</button></span></li>`
        :`<li class="al"><a href="${evHash('atleta/'+a.id)}">${nm}${ic('chev')}</a></li>`;
    }).join('')}</ul>`).join('')||empty('users','Aún no hay atletas',adm?'Agrega el primer atleta y asígnalo a una categoría.':'Cuando el organizador agregue atletas aparecerán aquí.');
  };
  const abrir=id=>{
    if(!id)return atletaModal({D:DD,onSaved:()=>{if(DD)pinta(DD);}});
    const a=DD&&(DD.a||[]).find(x=>x.id===id);
    if(a)atletaModal({a,D:DD,onSaved:()=>{if(DD)pinta(DD);}});
  };
  const anew=$('#anew');if(anew)anew.onclick=()=>abrir('');
  const la=$('#la');
  if(la)la.onclick=e=>{const b=e.target.closest('[data-aedit]');if(b)abrir(b.dataset.aedit);};
  datos(D=>pinta(D));
}
function atletaModal({a=null,D=null,onSaved=null}={}){
  const esEdit=!!a,data=D||{p:[],a:[],r:[]},cats=(data.p||[]),legacy=[...new Set((data.a||[]).map(x=>x.cat).filter(Boolean))].filter(c=>!cats.some(p=>p.nombre===c)).sort();
  const B=modalBox(`<div class="mhead"><h3>${esEdit?'Editar atleta':'Nuevo atleta'}</h3><button type="button" class="x" data-close aria-label="Cerrar">✕</button></div>
    <form id="fa">
      <div class="lab">Nombre</div><input name="n" placeholder="Nombre" required autocomplete="off" value="${esc(esEdit?(a.nombre||''):'')}">
      <div class="lab">Categoría</div><select name="c" id="ac"><option value="">Sin categoría</option>${cats.map(p=>`<option value="${esc(p.nombre)}">${esc(p.nombre)}</option>`).join('')}${legacy.length?`<optgroup label="Anteriores (sin categoría creada)">${legacy.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join('')}</optgroup>`:''}</select>
      <div class="teamBox" id="teamBox" hidden><div class="lab">Clave / nombre del equipo</div><input name="equipo" id="eqkey" list="teamKeys" placeholder="Ej. Pareja 1" value="${esc(esEdit?(a.equipoNombre||a.equipo||a.equipoKey||''):'')}"><datalist id="teamKeys"></datalist><p class="sub">Escribe la misma clave para cada integrante. Solo se asociarán atletas de la misma competencia y categoría.</p></div>
      <div class="row"><input name="l" placeholder="De dónde es" value="${esc(esEdit?(a.lugar||''):'')}"><input name="g" placeholder="Club / gym" value="${esc(esEdit?(a.club||''):'')}"><input name="e" type="number" min="1" placeholder="Edad" value="${esEdit&&a.edad!=null?esc(a.edad):''}"></div>
      <textarea name="d" rows="2" placeholder="Descripción (opcional)">${esc(esEdit?(a.desc||''):'')}</textarea>
      <div class="lab">Foto</div>${fpHTML()}
      <div class="mrow"><button type="button" class="sec" data-close>Cancelar</button><button type="submit" id="gat">${esEdit?'Guardar cambios':'Guardar atleta'}</button></div>
    </form>`);
  const f=B.body.querySelector('#fa');
  const q=n=>f.querySelector('[name="'+n+'"]');
  const nom=q('n'),cSel=q('c'),eq=q('equipo'),teamBox=B.body.querySelector('#teamBox'),teamKeys=B.body.querySelector('#teamKeys'),fpEl=B.body.querySelector('.fp'),okBtn=B.body.querySelector('#gat');
  fpSet(fpEl,esEdit?(a.foto||''):'');
  if(esEdit)cSel.value=a.cat||'';
  const actualizaEquipo=()=>{
    const p=(data.p||[]).find(x=>x.nombre===cSel.value),size=p?tamEquipo(p):1;
    teamBox.hidden=size<=1;
    teamKeys.innerHTML=[...new Set((data.a||[]).filter(x=>x.cat===cSel.value).map(x=>x.equipoNombre||x.equipo||x.equipoKey).filter(Boolean))].map(k=>`<option value="${esc(k)}">`).join('');
  };
  cSel.onchange=actualizaEquipo;
  actualizaEquipo();
  f.onsubmit=async e=>{
    e.preventDefault();
    const c=cSel.value,p=(data.p||[]).find(x=>x.nombre===c),size=tamEquipo(p),raw=eq.value.trim(),key=claveEquipo(raw),old=esEdit?a:null;
    if(!nom.value.trim())return toast('Escribe el nombre del atleta.','err');
    if(size>1&&!key)return toast('Escribe la misma clave de equipo para cada integrante.','err');
    if(size>1&&(data.a||[]).filter(x=>x.id!==(old&&old.id)&&x.cat===c&&claveEquipo(x.equipoKey||x.equipo)===key).length>=size)return toast('Ese equipo ya tiene el máximo de integrantes ('+size+').','err');
    const tieneResultados=old&&(data.r||[]).some(r=>r.atletaId===old.id||(r.atletaIds||[]).includes(old.id));
    if(tieneResultados&&((old.cat||'')!==c||claveEquipo(old.equipoKey||old.equipo)!==key))return toast('No puedes cambiar la categoría o el equipo de un atleta con resultados.','err');
    const x={evento:EV,nombre:nom.value.trim(),cat:c,equipoNombre:size>1?raw:'',equipoKey:size>1?key:'',lugar:q('l').value.trim(),club:q('g').value.trim(),edad:q('e').value?+q('e').value:null,desc:q('d').value.trim(),foto:fpEl.dataset.v||''};
    okBtn.disabled=true;
    try{
      if(esEdit){
        await db.collection('atletas').doc(a.id).set(x,{merge:true});
        const i=(data.a||[]).findIndex(y=>y.id===a.id);if(i>=0)Object.assign(data.a[i],x);
      }else{
        const ref=await db.collection('atletas').add(x);
        if(Array.isArray(data.a))data.a.push({id:(ref&&ref.id)||('nuevo_'+Date.now()),...x});
      }
    }
    catch(err){okBtn.disabled=false;return toast('No se pudo guardar ('+(err.code||err.message)+').','err');}
    B.close();toast(esEdit?'Atleta actualizado':'Atleta agregado');
    if(onSaved)onSaved();
  };
}

function juez(){
  app.innerHTML=nav()+`<div class="wrap" id="j"></div>`;
  db.collection('jueces').doc(user.uid).set({}, {merge:true});
  let S=null,iv=null,D;
  unsub.push(()=>clearInterval(iv));
   let picker=null,pickCat=null,pickEnt=null,pickStep='cat',pickQuery='';
   const nb=()=>bl(S.p).length,T=()=>TT(S.b),it=()=>{const e=S.b.rutina[S.ej],h=S.p.herramientas||{};return S.fase?(e.castigo||(e.seg&&h.penalizaIso?h.castigoIso:null)):e;};
   const avatar=(a,c='')=>fotoEntidad(a,c);
   const nombreAtletas=a=>miembrosEntidad(a).map(x=>x.nombre).filter(Boolean).join(' + ')||a.nombre||'';
   const entidadesDe=(p)=>{
     if(tamEquipo(p)>1)return equiposCategoria(D,p).entidades;
     const mine=D.a.filter(x=>x.cat===p.nombre),oth=D.a.filter(x=>!mine.includes(x));
     return [...mine,...oth].map(a=>({...a,miembros:[a],atletaIds:[a.id]}));
   };
   const live=()=>S.t1?S.acc+Date.now()-S.t1:S.acc;
   const cur=()=>{if(S.fase)return 0;const e=S.b.rutina[S.ej];if(!e)return 0;return e.seg?Math.min(1,live()/(e.seg*1000)):S.rep;};
   const W=()=>S.acum+S.base+cur(),Wnet=()=>Math.max(0,W()-(nulasRestan(S.p)?S.nulas:0)),pts=()=>Math.round(Wnet()/T()*10000)/100;
  const el=()=>S.done?S.tiempo:(Date.now()-S.t0)/1000;
  const segMs=()=>S.acc+(S.t1?Date.now()-S.t1:0);
  const segSec=()=>Math.round(segMs()/10)/100;
  const marcaMax=()=>modo(S.p)==='maxtime'?(S.done&&S.tiempo!=null?S.tiempo:segSec()):Math.round(W()*100)/100;
  const rid=()=>S.p.id+'_'+S.a.id+(S.k?'_'+S.k:'');
   const guarda=()=>{const max=esMax(S.p),marc=max?marcaMax():null,sinReps=S.b.tipo==='amrap'&&S.b.rutina.some(e=>!e.reps&&!e.seg);return db.collection('resultados').doc(rid()).set({evento:EV,pruebaId:S.p.id,atletaId:S.a.id,atletaIds:(S.a.atletaIds||miembrosEntidad(S.a).map(x=>x.id)),equipoKey:S.a.equipoKey||'',equipoNombre:S.a.equipoNombre||'',tamEquipo:tamEquipo(S.p),bloque:S.k,tipo:S.b.tipo,nombre:nombreAtletas(S.a),cat:S.a.cat||S.p.nombre||'',modo:modo(S.p),reps:Math.round(W()*100)/100,pts:max?marc:sinReps?Math.round(Wnet()*100)/100:pts(),segundos:modo(S.p)==='maxtime'?marc:null,nulas:S.nulas,vueltas:S.vueltas,acum:S.acum,det:S.b.tipo==='amrap'?(sinReps?fr(W())+' repeticiones':Math.floor(W()/T()+1e-9)+' vueltas + '+Math.round((W()/T()-Math.floor(W()/T()+1e-9))*100)+'%'):'',ej:S.ej,rep:S.rep,acc:S.acc,fase:S.fase,hold:S.hold,base:S.base,t0:S.t0,done:S.done,completo:S.completo,tiempo:S.tiempo,splits:S.splits,rompe:S.rompe,juez:S.juez||'',juezUid:user.uid,juezFoto:(D.j.find(x=>x.id===user.uid)||{}).foto||user.photoURL||'',total:T(),upd:Date.now(),fin:S.fin||null,corriendo:!!S.t1}).catch(e=>toast('No se pudo guardar ('+e.code+'). Solo el juez que inició este conteo puede editarlo.','err'));};
  const snap=()=>({ej:S.ej,rep:S.rep,acc:S.acc,fase:S.fase,hold:S.hold,base:S.base,vueltas:S.vueltas,nulas:S.nulas,rompe:S.rompe,splits:S.splits.slice()});
   const pickNorm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
   const catMeta=p=>modoNombre(p)+' · '+(tamEquipo(p)>1?nombreModalidad(tamEquipo(p)):'Individual');
   const drawPicker=()=>{
     if(!picker)return;
     const title=$('#ptitle'),desc=$('#pdesc'),list=$('#plist'),pre=$('#pre'),back=$('#pback'),q=$('#pq');
     if(!title||!list)return;
     if(pickStep==='cat'||!pickCat||!D.p.some(p=>p.id===pickCat.id)){
       pickStep='cat';pickEnt=null;pickCat=null;
       title.textContent='Elegir categoría';
       desc.textContent='Selecciona la categoría que vas a juzgar.';
       if(q)q.placeholder='Buscar categoría';
       if(back)back.hidden=true;
       if(pre){pre.hidden=true;pre.disabled=true;}
       if(!D.ok.p){list.innerHTML='<p class="sub">Cargando categorías…</p>';return;}
       const qq=pickNorm(pickQuery),cats=D.p.filter(p=>!qq||pickNorm(p.nombre+' '+modoNombre(p)).includes(qq));
       list.innerHTML=cats.map(p=>`<button type="button" class="pickitem" data-pcat="${p.id}">
         <span class="pickic">${ic('trophy')}</span>
         <span class="picktx"><b>${esc(p.nombre)}</b><small>${esc(catMeta(p))}</small></span>
         <span class="pickgo">${ic('chev')}</span>
       </button>`).join('')||empty('trophy','Sin categorías','El organizador aún no ha creado categorías.');
       return;
     }
     const p=D.p.find(x=>x.id===pickCat.id);
     title.textContent='Elegir atleta o equipo';
     desc.textContent=p.nombre+' · '+catMeta(p);
     if(q)q.placeholder=tamEquipo(p)>1?'Buscar equipo':'Buscar atleta';
     if(back)back.hidden=false;
     if(pre){pre.hidden=false;pre.disabled=!(D.ok.p&&D.ok.a&&D.ok.r)||!pickEnt;}
     if(!D.ok.p||!D.ok.a||!D.ok.r){list.innerHTML='<p class="sub">Cargando atletas…</p>';return;}
     const all=entidadesDe(p),qq=pickNorm(pickQuery);
     const shown=all.filter(a=>!qq||pickNorm(nombreAtletas(a)+' '+(a.equipoNombre||'')).includes(qq));
     const gs=tamEquipo(p)>1?equiposCategoria(D,p):{incompletos:[]};
     const warn=gs.incompletos.length?`<div class="desc"><b>Equipos incompletos</b><p>${gs.incompletos.map(g=>esc(g.nombre)+' ('+g.cantidad+'/'+g.esperados+')').join(' · ')}</p></div>`:'';
     list.innerHTML=warn+(shown.map(a=>`<button type="button" class="pickitem${pickEnt&&pickEnt.id===a.id?' on':''}" data-pent="${esc(a.id)}">
       ${fotoEntidad(a)}
       <span class="picktx"><b>${esc(nombreAtletas(a))}</b><small>${esc([a.equipoNombre,a.cat].filter(Boolean).join(' · '))}</small></span>
       ${pickEnt&&pickEnt.id===a.id?`<span class="pickok">${ic('check')}</span>`:`<span class="pickgo">${ic('chev')}</span>`}
     </button>`).join('')||empty(tamEquipo(p)>1?'users':'user',tamEquipo(p)>1?'Sin equipos completos':'Sin atletas',tamEquipo(p)>1?'Completa los equipos para poder juzgarlos.':'Agrega atletas a esta categoría.'));
   };
  const opts=d=>{if(d)D=d;if(S)return;drawPicker();};
  const tgl=()=>`<div class="tg"><button class="sec${pref.v?' on':''}" data-p="v">${ic('phone')}Vibración</button><button class="sec${pref.s?' on':''}" data-p="s">${ic('volume')}Sonido</button><button class="sec${pref.c?' on':''}" data-p="c">Menos animaciones</button></div>${navigator.vibrate?'':'<p class="sub">Este dispositivo no permite vibración.</p>'}`;
   const abrirSelector=()=>{
     if(picker)picker.close();
     pickCat=null;pickEnt=null;pickStep='cat';pickQuery='';
     picker=modalBox(`<div class="mhead"><h3 id="ptitle">Elegir categoría</h3><button type="button" class="x" data-close aria-label="Cerrar">✕</button></div><p class="sub" id="pdesc">Selecciona la categoría que vas a juzgar.</p>
       ${user.displayName?`<p class="sub">Juez: ${esc(user.displayName)}</p>`:'<div class="lab">Nombre del juez</div><input id="jn" placeholder="Tu nombre (juez)">'}
       <div class="search"><input id="pq" type="search" placeholder="Buscar categoría" autocomplete="off" aria-label="Buscar"></div><div id="plist" class="picklist"><p class="sub">Cargando categorías…</p></div>
       <div class="mrow"><button type="button" class="sec" id="pback" hidden>← Categorías</button><button type="button" class="sec" data-close>Cancelar</button><button type="button" id="pre" hidden disabled>Preparar conteo</button></div>`,()=>{picker=null;});
     const q=$('#pq');if(q)q.oninput=()=>{pickQuery=q.value;drawPicker();};
     picker.body.onclick=e=>{
       const c=e.target.closest('[data-pcat]');
       if(c){pickCat=D.p.find(x=>x.id===c.dataset.pcat)||null;pickEnt=null;pickStep='ent';pickQuery='';if(q)q.value='';drawPicker();return;}
       const a=e.target.closest('[data-pent]');
       if(a&&pickCat){const p=D.p.find(x=>x.id===pickCat.id),all=entidadesDe(p);pickEnt=all.find(x=>x.id===a.dataset.pent)||null;drawPicker();}
     };
     const back=$('#pback');if(back)back.onclick=()=>{pickStep='cat';pickEnt=null;pickQuery='';if(q)q.value='';drawPicker();};
     const pre=$('#pre');if(pre)pre.onclick=prep;
     drawPicker();
   };
   const setup=()=>{$('#j').innerHTML=`<div class="judge-picker"><h2>Jueceo</h2>${user.displayName?`<p class="sub">Juez: ${esc(user.displayName)}</p>`:''}<p class="sub">Elige la categoría y el atleta o equipo antes de iniciar el conteo.</p><button id="openPicker">${ic('users')}Elegir atleta o equipo</button></div><h3 class="gt">Ajustes</h3>${tgl()}`;$('#openPicker').onclick=abrirSelector;
     document.querySelectorAll('[data-p]').forEach(b=>{b.onclick=()=>{const k=b.dataset.p;pref[k]=pref[k]?0:1;aplicaPref();b.classList.toggle('on',!!pref[k]);if(k==='v'&&pref.v)vib(40);if(k==='s')beep(880,.08);};});abrirSelector();};
  const load=async(p,a,k,jn)=>{
    const r=D.r.find(x=>x.id===p.id+'_'+a.id+(k?'_'+k:''));
    S={p,a,k,b:bl(p)[k],ej:0,rep:0,acc:0,fase:0,hold:0,base:0,vueltas:0,acum:0,last:Date.now(),aviso:0,nulas:0,rompe:0,t0:null,t1:null,done:false,completo:false,tiempo:null,splits:[],hist:[],juez:jn,juezUid:user.uid,fin:null};
    if(r)Object.assign(S,{ej:r.ej||0,rep:r.rep||0,acc:r.acc||0,fase:r.fase||0,hold:r.hold||0,base:r.base||0,vueltas:r.vueltas||0,acum:r.acum??(r.vueltas||0)*TT(S.b),nulas:r.nulas||0,rompe:r.rompe||0,t0:r.t0,done:r.done,completo:r.completo,tiempo:r.tiempo,splits:r.splits||[],juez:r.juez||jn,juezUid:r.juezUid||user.uid,fin:r.fin||null});
    if(r&&!r.done&&r.t0&&Date.now()-(r.upd||0)>10000){
      const maxT=modo(p)==='maxtime',pausado=maxT&&r.corriendo===false,msg=maxT?(pausado?'Este cronómetro quedó en pausa ('+fmtMs(r.acc||0)+').\nAceptar = conservar ese tiempo.\nCancelar = empezar de cero.':'Este cronómetro quedó en curso ('+fmtMs(r.acc||0)+').\nAceptar = continuar desde ese tiempo.\nCancelar = empezar de cero.'):modo(p)==='maxreps'?'Este conteo quedó en curso ('+fr(r.reps||0)+' repeticiones).\nAceptar = continuar donde quedó.\nCancelar = empezar de cero.':'Esta etapa quedó en curso ('+fr(r.reps||0)+' reps).\nAceptar = continuar donde quedó (no cuenta el tiempo que estuvo fuera).\nCancelar = empezar esta etapa de cero.';
      if(await ask(msg,{title:'Conteo en curso',ok:'Continuar',cancel:'Empezar de cero'})){
        if(!maxT)S.t0+=Date.now()-r.upd;
      }
      else Object.assign(S,{ej:0,rep:0,acc:0,fase:0,hold:0,base:0,vueltas:0,acum:0,nulas:0,rompe:0,t0:null,t1:null,done:false,completo:false,tiempo:null,splits:[],hist:[]});
    }
    if(r&&!r.done&&S.t0&&modo(p)==='maxtime')S.t1=r.corriendo===false?null:Date.now();
    S.last=Date.now();
    pinta();if(S.t0&&!S.done)corre();
  };
   const prep=()=>{
     const p=pickCat?D.p.find(x=>x.id===pickCat.id):null,a=pickEnt?entidadesDe(p).find(x=>x.id===pickEnt.id):null;if(!p||!a)return toast('Selecciona una categoría y un atleta o equipo completo.','err');
     let jn=user.displayName;if(!jn){jn=($('#jn')?.value||'').trim();if(!jn)return toast('Escribe tu nombre de juez.','err');user.updateProfile({displayName:jn});}
     db.collection('jueces').doc(user.uid).set({nombre:jn},{merge:true});
     const n=bl(p).length;let k=0;
     if(!esMax(p))while(k<n&&D.r.find(x=>x.id===p.id+'_'+a.id+(k?'_'+k:'')&&x.done))k++;
     if(picker){picker.close();picker=null;}load(p,a,Math.min(k,n-1),jn);
  };
  const corre=()=>{clearInterval(iv);iv=setInterval(tick,50);navigator.wakeLock?.request('screen')?.catch(()=>{});};
  const fin=(c,t)=>{
    if(S.t1){S.acc+=Date.now()-S.t1;S.t1=null;}
    if(S.fase){const e=S.b.rutina[S.ej];S.base+=e.seg?S.hold/(e.seg*1000):S.hold;S.fase=0;S.acc=0;S.rep=0;}
    clearInterval(iv);beep(660,.25);vib([60,40,60]);S.done=true;S.completo=c;S.tiempo=modo(S.p)==='maxtime'?Math.round(S.acc/10)/100:Math.round(t*10)/10;S.fin=Date.now();guarda();pinta();
  };
   const back=()=>{const m=S.b.rutina[S.ej],min=+(S.p.herramientas&&S.p.herramientas.isoMinSeg)||0;S.fase=0;
     if(m.seg&&min>0){if(S.hold>=min*1000){S.rep=0;S.acc=0;S.hold=0;adv(1);return true;}S.rep=0;S.acc=0;S.hold=0;return false;}
     S.rep=m.seg?0:S.hold;S.acc=m.seg?S.hold:0;return false;};
  const adv=w=>{
    S.base+=w;if(S.b.tipo!=='amrap')S.splits.push(Math.round(el()*10)/10);
    S.rep=0;S.acc=0;S.hold=0;S.fase=0;S.last=Date.now();S.ej++;
    if(S.ej>=S.b.rutina.length){if(S.b.tipo==='amrap'){S.acum+=S.base;S.vueltas++;S.ej=0;S.base=0;}else{S.ej--;return fin(true,el());}}
    guarda();pinta();
  };
   const isoStop=auto=>{
     const e=it(),m=e.seg*1000,main=S.b.rutina[S.ej];S.hist.push(snap());
     S.acc=auto?m:S.acc+Date.now()-S.t1;S.t1=null;
     if(S.acc>=m){if(S.fase){if(!back()){guarda();pinta();}}else adv(1);return;}
     if(S.fase){S.acc=0;guarda();pinta();return;}
     S.rompe++;S.hold=S.acc;
     const h=S.p.herramientas||{},castigo=main.castigo||(h.penalizaIso?h.castigoIso:null),min=+h.isoMinSeg||0,valido=min>0&&S.hold>=min*1000;
     if(castigo){S.fase=1;S.rep=0;S.acc=0;guarda();pinta();}
     else if(valido){S.hold=0;adv(1);}
     else{if(min>0)S.acc=0;S.hold=0;guarda();pinta();}
  };
  const toque=()=>{
    if(S.done)return;vib(25);beep(880,.04);S.last=Date.now();S.aviso=0;S.hist.push(snap());S.rep++;const e=it();
     if(!e.reps){guarda();pinta();return;}
     if(S.rep>=e.reps){if(S.fase){if(!back()){guarda();pinta();}}else adv(e.reps);}
    else{guarda();pinta();}
  };
  const tick=()=>{
    if(!S||!S.t0||S.done)return;const t=el(),b=S.b;
    if(modo(S.p)==='maxtime'){const ms=segMs(),x=$('#tm');if(x)x.textContent=fmtMs(ms);const o=$('#isot');if(o)o.textContent=fmtMs(ms);const l=$('#isol');if(l)l.textContent=S.t1?'Toca para pausar':(ms?'Toca para continuar':'Toca para iniciar');const btn=$('#iso');if(btn){btn.classList.toggle('run',!!S.t1);btn.classList.toggle('pau',!S.t1&&ms>0);}return;}
    if(b.tipo!=='libre'&&t>=b.cap)return fin(false,b.cap);
    if(b.tipo==='amrap'&&b.mueve&&!S.fase&&!S.t1){const e0=b.rutina[S.ej];if(e0&&e0.reps){const left=b.mueve-(Date.now()-S.last)/1000,z=$('#st');if(z)z.textContent='Sin repetir: '+Math.max(0,Math.ceil(left))+' s';if(left<=0){S.hist.push(snap());S.aviso=1;vib([80,40,80]);beep(300,.2);return adv(S.rep);}}}
    const x=$('#tm');if(x)x.textContent=b.tipo==='libre'?fmt(t):fmt(Math.ceil(b.cap-t));
    const e=it();
    if(e&&e.seg){
      if(S.t1&&live()>=e.seg*1000)return isoStop(true);
      const bi=$('#bar i');if(bi)bi.style.width=Math.min(100,live()/(e.seg*10))+'%';const o=$('#isot');if(o){o.textContent=fmtMs(S.t1||S.acc?live():e.seg*1000);$('#isol').textContent=S.t1?'Toca para cortar':S.acc?'Pausado · toca para reanudar':'Meta · toca para iniciar';$('#iso').classList.toggle('run',!!S.t1);$('#iso').classList.toggle('pau',!S.t1&&S.acc>0);}
    }
  };
   const resumen=()=>{
    const max=esMax(S.p),sinReps=S.b.tipo==='amrap'&&S.b.rutina.some(e=>!e.reps&&!e.seg),docs=bl(S.p).map((b,k)=>k===S.k?{bloque:S.k,reps:W(),nulas:S.nulas,tiempo:S.tiempo,splits:S.splits,pts:max?(modo(S.p)==='maxtime'?S.tiempo:W()):sinReps?Math.round(Wnet()*100)/100:pts(),segundos:modo(S.p)==='maxtime'?S.tiempo:null,rompe:S.rompe,completo:S.completo,done:true,juez:S.juez}:D.r.find(x=>x.id===S.p.id+'_'+S.a.id+(k?'_'+k:''))).filter(x=>x&&x.done);
    const tot=Math.round(docs.reduce((s,r)=>s+val(r,S.p),0)*100)/100;
     return `<div class="hero">${avatar(S.a,'lg')}<div><h2>${esc(nombreAtletas(S.a))}</h2><p>${esc(S.p.nombre)}${S.a.equipoNombre?' · '+esc(S.a.equipoNombre):''}</p><p class="sub">Juez: ${av(((D.j||[]).find(x=>x.id===S.juezUid)||{}).foto)}${esc(S.juez||'—')}${S.fin?' · '+new Date(S.fin).toLocaleString('es-MX',{dateStyle:'short',timeStyle:'short'}):''}</p></div></div>
    <div class="kp"><div class="big"><b>${tot}</b><span>${max?modoNombre(S.p)+' · '+uni(S.p):uni(S.p)+' en total · '+docs.length+'/'+nb()+' etapas'}</span></div></div>
    ${docs.map(r=>bloqueSum(r,S.p)).join('')}
    <div class="row"><button id="imp" class="sec">Imprimir / PDF</button>${!max&&S.k+1<nb()?'<button id="sig">Siguiente etapa</button>':''}<button id="otro">Otro atleta</button></div>`;
  };
  const sigue=()=>{const R=S.b.rutina,sinMeta=R.some(e=>!e.reps&&!e.seg),nx=e=>esc(e.nombre)+(e.reps?' '+e.reps:e.seg?' '+fmtS(e.seg):'');
    const t=S.fase?'Después del castigo: '+nx(R[S.ej]):S.ej+1<R.length?'Sigue: '+nx(R[S.ej+1]):sinMeta?'Cuenta repeticiones hasta el tiempo':S.b.tipo==='amrap'?'Sigue: vuelta '+(S.vueltas+2)+' · '+nx(R[0]):'Último ejercicio de la etapa';
    return `<div class="next">${t}</div>`;};
  const pinta=()=>{
      const max=esMax(S.p),maxT=modo(S.p)==='maxtime';
      let h=`<div class="jh">${avatar(S.a)}<div><b>${esc(nombreAtletas(S.a))}</b><div class="sub">${esc(S.p.nombre)}${S.a.equipoNombre?' · '+esc(S.a.equipoNombre):''}</div></div><span class="tag">${max?modoNombre(S.p):'Etapa '+(S.k+1)+'/'+nb()+' · '+TN[S.b.tipo]}</span></div>`;
    if(S.done)h=resumen();
    else if(max&&!S.t0&&!S.acc&&!S.rep){const e=S.b.rutina[0]||{};h+=`<div class="tags"><span class="tag">${modoNombre(S.p)}</span></div><div class="maxintro"><h3>${esc(e.nombre||'Movimiento')}</h3><p class="sub">${maxT?'Sostén el mayor tiempo posible. El cronómetro se detiene cuando el atleta ya no puede continuar.':'Cada toque cuenta una repetición. El conteo termina cuando el atleta se detiene.'}</p></div><button id="ini" class="tap go">Iniciar</button>`;}
    else if(max&&maxT){const e=S.b.rutina[0]||{},ms=segMs(),running=!!S.t1;h+=`<div class="tags"><span class="tag">Max Time</span>${running?'<span class="tag cap">Cronómetro activo</span>':'<span class="tag">En pausa</span>'}</div><div class="top"><div class="ex">${esc(e.nombre||'Movimiento')}</div><div class="tm" id="tm">${fmtMs(ms)}</div></div><button id="iso" class="tap iso${running?' run':''}"><span id="isot">${fmtMs(ms)}</span><small id="isol">${running?'Toca para pausar':(ms?'Toca para continuar':'Toca para iniciar')}</small></button><div class="row ctl"><button id="un" class="sec">${ic('undo')}Reiniciar</button><button id="te" class="sec">${ic('stop')}Guardar marca</button></div>`;}
    else if(max){const e=S.b.rutina[0]||{};h+=`<div class="tags"><span class="tag">Max Reps</span><span class="tag">Sin límite</span></div><div class="top"><div class="ex">${esc(e.nombre||'Movimiento')}</div><div class="tm" id="tm"></div></div><button id="tap" class="tap">${S.rep}<small>repeticiones</small></button><div class="row ctl"><button id="un" class="sec">${ic('undo')}Deshacer</button><button id="te" class="sec">${ic('stop')}Guardar marca</button></div>`;}
    else if(!S.t0){const hcfg=S.p.herramientas||{};h+=`<ul class="rl">${S.b.rutina.map(e=>`<li><span>${esc(e.nombre)}${e.castigo?`<small>Castigo: ${esc(e.castigo.nombre)} ${e.castigo.reps||fmtS(e.castigo.seg)}</small>`:e.seg&&hcfg.penalizaIso?`<small>Si rompe: ${esc(hcfg.castigoIso.nombre)} ${hcfg.castigoIso.reps||fmtS(hcfg.castigoIso.seg)}</small>`:''}</span><b>${e.reps?e.reps:e.seg?fmtS(e.seg):'Sin límite'}</b></li>`).join('')}</ul><p class="sub">${TN[S.b.tipo]}${S.b.cap?' · '+fmt(S.b.cap):''}${S.b.mueve?' · pasa de ejercicio si no repite en '+S.b.mueve+' s':''}${hcfg.isoMinSeg?' · isométrico válido desde '+hcfg.isoMinSeg+' s':''}${nulasRestan(S.p)?' · cada nula descuenta 1 punto':''}</p><button id="ini" class="tap go">Iniciar</button>`;}
    else{
      const e=it(),sinMeta=!e.reps&&!e.seg,prog=e.seg?Math.min(100,live()/(e.seg*10)):e.reps?Math.min(100,S.rep/e.reps*100):(S.b.cap?Math.min(100,el()/S.b.cap*100):0);
      h+=`<div class="tags">${S.b.tipo==='amrap'?`<span class="tag">${sinMeta?'AMRAP':'Vuelta '+(S.vueltas+1)}</span>`:''}${S.fase?'<span class="tag cap">Castigo</span>':''}${S.aviso?'<span class="tag cap">Pasó por tiempo sin repetir</span>':''}</div>
      <div class="top"><div class="ex">${esc(e.nombre)}${e.seg?' '+fmtS(e.seg):''}</div><div class="tm" id="tm"></div></div>
      ${S.b.mueve&&!S.fase?'<div id="st" class="sub"></div>':''}
       <div class="bar" id="bar"><i style="width:${prog}%"></i></div><div class="sub r">${fr(Wnet())}${sinMeta?' repeticiones':'/'+T()+' '+(nulasRestan(S.p)?'puntos netos':'en total')}${nulasRestan(S.p)&&S.nulas?' · '+S.nulas+' nula(s) descuentan':''}</div>`;
      h+=e.seg?`<button id="iso" class="tap iso"><span id="isot"></span><small id="isol"></small></button>`:`<button id="tap" class="tap">${S.rep}<small>${e.reps?'de '+e.reps:'repeticiones'}</small></button><button id="nu" class="nula">${ic('ban')}Nula<em>${S.nulas}</em></button>`;
      h+=`<div class="row ctl"><button id="un" class="sec">${ic('undo')}Deshacer</button>${!S.fase&&e.reps&&e.castigo?`<button id="ro" class="sec wine">${ic('alert')}Rompió</button>`:''}${S.fase?'':`<button id="sk" class="sec">${ic('skip')}Saltar</button>`}<button id="te" class="sec">${ic('stop')}Terminar</button></div>`;
      h+=sigue();
    }
    $('#j').innerHTML=h;
     if(S.done)heroBg($('#j .hero'),miembrosEntidad(S.a)[0]?.foto||S.a.foto);
    const q=(s,f)=>{const x=$(s);if(x)x.onclick=f;};
    const pd=(s,f)=>{const x=$(s);if(x)x.onpointerdown=e=>{e.preventDefault();f();};};
    q('#otro',()=>{S=null;setup();});
    q('#sig',()=>load(S.p,S.a,S.k+1,S.juez));
    q('#imp',()=>print());
    q('#ini',()=>{S.t0=S.last=Date.now();if(modo(S.p)==='maxtime')S.t1=Date.now();guarda();corre();pinta();});
    pd('#tap',toque);
    pd('#iso',()=>{if(modo(S.p)==='maxtime'){if(S.t1){S.acc+=Date.now()-S.t1;S.t1=null;}else S.t1=Date.now();vib(20);guarda();pinta();return;}if(S.t1)isoStop(false);else{S.t1=Date.now();vib(20);pinta();}});
    pd('#nu',()=>{vib(60);beep(200,.12);S.hist.push(snap());S.nulas++;guarda();pinta();});
    q('#ro',()=>{S.hist.push(snap());S.rompe++;S.hold=S.rep;S.fase=1;S.rep=0;S.acc=0;guarda();pinta();});
    q('#sk',async()=>{if(!(await ask('¿Saltar este ejercicio con lo logrado?',{title:'Saltar ejercicio',ok:'Saltar'})))return;S.hist.push(snap());if(S.t1){S.acc+=Date.now()-S.t1;S.t1=null;}adv(cur());});
    q('#un',async()=>{if(modo(S.p)==='maxtime'){if(!(await ask('¿Reiniciar el cronómetro a cero?',{title:'Reiniciar Max Time',ok:'Reiniciar',danger:true})))return;S.acc=0;S.t1=null;S.t0=Date.now();S.hist=[];guarda();pinta();return;}if(S.t1)return;const x=S.hist.pop();if(x){Object.assign(S,x);guarda();pinta();}});
    q('#te',async()=>{if(esMax(S.p)){const txt=modo(S.p)==='maxtime'?'¿Guardar '+fmtMs(segMs())+' como marca final?':'¿Guardar '+fr(W())+' repeticiones como marca final?';if(!(await ask(txt,{title:'Guardar marca',ok:'Guardar'})))return;return fin(true,modo(S.p)==='maxtime'?segSec():el());}if(await ask('¿Terminar ahora?',{title:'Terminar etapa',ok:'Terminar',danger:true}))fin(false,el());});
    tick();
  };
  D=datos(opts,true);
  setup();
}
function atleta(id){
  app.innerHTML=nav()+`<div class="wrap" id="pf"></div>`;
  datos(D=>{if(D.ev.pagado===false){$('#pf').innerHTML='<p class="sub">Competencia en preparación.</p>';return;}const a=D.a.find(x=>x.id===id);if(!a){$('#pf').innerHTML='<p class="sub">Cargando atleta…</p>';return;}
    const gs=D.p.map(p=>({p,rs:D.r.filter(r=>(r.atletaId===id||(r.atletaIds||[]).includes(id))&&r.pruebaId===p.id).sort((x,y)=>(x.bloque||0)-(y.bloque||0))})).filter(g=>g.rs.length);
    $('#pf').innerHTML=`<div class="hero">${av(a.foto,'lg')}<div><h2>${esc(a.nombre)}</h2><div class="tags">${[a.cat,a.equipoNombre?'Equipo '+a.equipoNombre:'',a.club,a.lugar,a.edad?a.edad+' años':''].filter(Boolean).map(x=>`<span class="tag lt">${esc(x)}</span>`).join('')}</div></div></div>${a.desc?`<p class="desc">${esc(a.desc)}</p>`:''}
    <div class="psum"><table><tr><th>Categoría</th><th>Etapa</th><th>Resultado</th><th>Tiempo</th><th>Nulas</th></tr>${gs.map(g=>g.rs.map(r=>`<tr><td>${esc(g.p.nombre)}${r.equipoNombre?`<small>${esc(r.equipoNombre)} · ${esc(r.nombre||'')}</small>`:''}</td><td>${esMax(g.p)?modoNombre(g.p):(r.bloque||0)+1+' · '+(TN[(bl(g.p)[r.bloque||0]||{}).tipo]||'')}</td><td><b>${val(r,g.p)} ${uni(g.p)}</b></td><td>${fmtD(r.tiempo||0)}</td><td>${r.nulas||0}</td></tr>`).join('')).join('')}</table></div>
    <h2>Desempeño</h2><button class="sec" id="pdf">${ic('download')}Descargar PDF</button><div class="cols">${gs.map(g=>`<h3 class="gt">${esc(g.p.nombre)} · ${Math.round(g.rs.reduce((s,r)=>s+val(r,g.p),0)*100)/100} ${uni(g.p)}</h3>${g.rs.map(r=>bloqueSum(r,g.p)).join('')}`).join('')||'<p class="sub">Aún no tiene resultados.</p>'}</div>`;$('#pdf').onclick=()=>print();heroBg($('#pf .hero'),a.foto);});
}
const reautenticaBorrado=async password=>{
  const providers=(user.providerData||[]).map(x=>x.providerId);
  if(providers.includes('password')){
    if(!password)throw new Error('Escribe tu contraseña para confirmar la identidad.');
    const c=firebase.auth.EmailAuthProvider.credential(mail(),password);await user.reauthenticateWithCredential(c);user=auth.currentUser||user;return;
  }
  if(providers.includes('google.com')){
    const p=new firebase.auth.GoogleAuthProvider();p.setCustomParameters({prompt:'select_account'});await user.reauthenticateWithPopup(p);user=auth.currentUser||user;return;
  }
  throw new Error('Por seguridad, cierra sesión y vuelve a entrar antes de eliminar la cuenta.');
};
async function ejecutarBorradoCuenta(password){
  if(isSuper())throw new Error('La cuenta principal de superadministración no se puede borrar desde la app.');
  const mailActual=mail(),uid=user.uid;
  const adminOrgs=ORGS.filter(o=>(o.admins||[]).includes(mailActual));
  const sola=adminOrgs.filter(o=>new Set((o.admins||[]).filter(Boolean)).size<2);
  if(sola.length)throw new Error('Antes de borrar tu cuenta, agrega al menos otro administrador en: '+sola.map(o=>o.nombre).join(', ')+'. Después podrás eliminarte sin dejar la organización sin responsable.');
  const soloEvento=MIS.filter(e=>(e.admins||[]).includes(mailActual)&&!((ORGS.find(o=>o.id===e.organizacionId)?.admins||[]).some(a=>a!==mailActual))&&new Set((e.admins||[]).filter(Boolean)).size<2);
  if(soloEvento.length)throw new Error('Antes de borrar tu cuenta, agrega otro administrador a: '+soloEvento.map(e=>e.nombre).join(', ')+'.');
  await reautenticaBorrado(password);
  const [sols,res]=await Promise.all([
    db.collection('solicitudes').where('uid','==',uid).get(),
    db.collection('resultados').where('juezUid','==',uid).get()
  ]);
  const curso=res.docs.filter(d=>d.data().done!==true);
  if(curso.length)throw new Error('Tienes '+curso.length+' conteo(s) sin cerrar. Pide al administrador que los cierre o reasigne y vuelve a intentar.');
  const ops=[],del=ref=>ops.push({tipo:'del',ref}),upd=(ref,data)=>ops.push({tipo:'upd',ref,data});
  MIS.forEach(e=>{
    const x={};if((e.miembros||[]).includes(mailActual))x.miembros=firebase.firestore.FieldValue.arrayRemove(mailActual);
    if((e.admins||[]).includes(mailActual))x.admins=firebase.firestore.FieldValue.arrayRemove(mailActual);
    if(Object.keys(x).length)upd(db.collection('eventos').doc(e.id),x);
  });
  res.docs.forEach(d=>upd(d.ref,{juezUid:firebase.firestore.FieldValue.delete(),juez:'Juez eliminado',juezFoto:firebase.firestore.FieldValue.delete()}));
  sols.docs.forEach(d=>{const r=d.data();del(d.ref);if(r.orgId)del(db.collection('organizaciones').doc(r.orgId).collection('solicitudes').doc(d.id));});
  ORGS.forEach(o=>{
    const x={};if((o.miembros||[]).includes(mailActual))x.miembros=firebase.firestore.FieldValue.arrayRemove(mailActual);
    if((o.admins||[]).includes(mailActual))x.admins=firebase.firestore.FieldValue.arrayRemove(mailActual);
    if(Object.keys(x).length)upd(db.collection('organizaciones').doc(o.id),x);
  });
  del(db.collection('jueces').doc(uid));
  for(let i=0;i<ops.length;i+=400){const b=db.batch();ops.slice(i,i+400).forEach(o=>o.tipo==='del'?b.delete(o.ref):b.update(o.ref,o.data));await b.commit();}
  await user.delete();
  try{await auth.signOut();}catch(e){}
}
function confirmarBorradoCuenta(){
  const hasPassword=(user.providerData||[]).some(x=>x.providerId==='password');
  const B=modalBox(`<div class="mhead"><h3>Eliminar mi cuenta</h3><button class="x" data-close aria-label="Cerrar">✕</button></div>
    <p class="msub">Esta acción es permanente. Se eliminarán tu acceso, perfil y membresías. Tus resultados finalizados se conservarán para no alterar rankings, pero el juez aparecerá como “Juez eliminado”. No se borrarán competencias, atletas ni resultados de la organización.</p>
    <p class="sub">Si eres el único administrador de una organización o competencia, primero agrega a otra persona como administrador. Los conteos sin cerrar deben terminarse o reasignarse.</p>
    ${hasPassword?'<div class="lab">Contraseña actual</div><input id="delpass" type="password" autocomplete="current-password" placeholder="Contraseña">':''}
    <div class="lab">Escribe <b>ELIMINAR</b> para confirmar</div><input id="delword" autocomplete="off" placeholder="ELIMINAR">
    <div class="mrow"><button type="button" class="sec" data-close>Cancelar</button><button type="button" id="delacct" class="btn-danger">Eliminar definitivamente</button></div>`);
  B.body.querySelector('#delacct').onclick=async()=>{
    const word=B.body.querySelector('#delword').value.trim();if(word!=='ELIMINAR')return toast('Escribe ELIMINAR para confirmar.','err');
    const b=B.body.querySelector('#delacct');b.disabled=true;b.textContent='Eliminando…';
    try{await ejecutarBorradoCuenta(hasPassword?B.body.querySelector('#delpass').value:'');B.close();toast('Cuenta eliminada.');location.hash='#/competencias';}
    catch(x){b.disabled=false;b.textContent='Eliminar definitivamente';toast(x.message||'No se pudo eliminar la cuenta. ('+(x.code||'error')+')','err');}
  };
}
function perfil(){
  setT('Mi perfil');
  app.innerHTML=nav()+`<div class="wrap">
    ${verifyBanner()}<h2>Mi perfil</h2>
    <p class="sub">Tu cuenta y tu foto de juez. Las competencias y organizaciones están en sus propias secciones del menú.</p>
    <section class="profilebox"><h3>Cuenta y perfil de juez</h3><label class="lab" for="pn">Nombre</label><input id="pn" placeholder="Tu nombre" value="${esc(user.displayName||'')}">${fpHTML()}<button id="gp">Guardar perfil</button><p class="sub">Cuenta: ${esc(maskMail(mail()))} · ${isVerified()?'Verificada':'Sin verificar'}</p></section>
    <div class="row"><a class="btnlink sec" href="#/eventos">${ic('trophy')}Mis competencias</a><a class="btnlink sec" href="#/organizaciones">${ic('building')}Mis organizaciones</a></div>
    <section class="dangerzone"><h3>Zona de cuenta</h3><p class="sub">Eliminar la cuenta retira tus accesos. Los resultados históricos se conservan anonimizados para proteger los rankings.</p><button id="del-account" class="btn-danger">Eliminar mi cuenta</button></section>
  </div>`;
  let ini=0;
  const rever=$('#rever');if(rever)rever.onclick=reenviarVerificacion;
  datos(D=>{if(!ini&&D.ok.j){ini=1;fpSet($('.fp'),(D.j.find(x=>x.id===user.uid)||{}).foto||'');}},true);
  $('#gp').onclick=async()=>{const n=$('#pn').value.trim();if(!n)return toast('Escribe tu nombre.','err');
    try{await user.updateProfile({displayName:n});await db.collection('jueces').doc(user.uid).set({nombre:n,foto:$('.fp').dataset.v||''},{merge:true});toast('Perfil guardado');}
    catch(x){toast('No se pudo guardar el perfil ('+(x.code||x.message)+').','err');}};
  $('#del-account').onclick=confirmarBorradoCuenta;
}
auth.getRedirectResult().catch(e=>{const c=(e&&e.code)||'';if(!c||c==='auth/no-auth-event')return;try{sessionStorage.setItem('jcerr',errAuth(e));if(location.hash==='#/login'||location.hash==='#/registro')route();}catch(x){}});
// Confirma el correo sin botones: al volver a la app o cambiar de pestaña.
addEventListener('visibilitychange',autoVerifica);
addEventListener('focus',autoVerifica);
// Tinta los logos de organización con su color dominante.
if(typeof MutationObserver!=='undefined'){let tt=0;const mo=new MutationObserver(()=>{if(tt)return;tt=setTimeout(()=>{tt=0;pintaLogo();},50);});mo.observe(document.body,{childList:true,subtree:true});}
// App instalable y disponible sin conexión (PWA).
addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvt=e;syncInstall();});
addEventListener('appinstalled',()=>{installEvt=null;syncInstall();});
if('serviceWorker' in navigator){addEventListener('load',()=>{navigator.serviceWorker.register('sw.js').catch(()=>{});});}
