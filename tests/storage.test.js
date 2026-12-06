const fs=require('fs'),vm=require('vm'),path=require('path');
const {IDBFactory,IDBKeyRange}=require('fake-indexeddb');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const FILE=path.resolve(process.argv[2]);
const html=fs.readFileSync(FILE,'utf8');
const a=html.indexOf('/* ── STORAGE ENGINE'), b=html.indexOf('/* ── APP STATE ── */');
const code=html.slice(a,b)+';this.QS=QS;this.QIDB=QIDB;';
function mkLS(quota){const m=new Map();return{m,getItem:k=>m.has(k)?m.get(k):null,setItem(k,v){v=String(v);let t=v.length;for(const [kk,vv] of m)if(kk!==k)t+=vv.length;if(t>quota)throw new Error('QuotaExceeded');m.set(k,v)},removeItem:k=>m.delete(k),key:i=>[...m.keys()][i]||null,get length(){return m.size}}}
function world(o={}){const w={ls:mkLS(o.quota||5e6),idb:new IDBFactory(),toasts:[],broken:false};w.page=()=>{
  const idb=w.idb;const wrap={open:(...a)=>{if(w.broken)throw new Error('InvalidStateError');return idb.open(...a)}};
  const ctx={localStorage:w.ls,indexedDB:wrap,navigator:{storage:{persist:async()=>true}},document:{addEventListener(){},querySelector(){return null},visibilityState:'visible'},window:{addEventListener(){}},
   uiToast:m=>w.toasts.push(m),setTimeout,clearTimeout,Date,Math,JSON,Promise,Map,Set,console,BroadcastChannel,render(){}};
  ctx.S={screen:'menu'};vm.createContext(ctx);vm.runInContext(code,ctx);return ctx;};return w;}
const img=n=>'data:image/jpeg;base64,'+'A'.repeat(n);
const mk=(name,n,sz)=>({name,timePerQ:20,hints:3,questions:Array.from({length:n},(_,i)=>({id:i+1,type:'mcq',question:'q'+i,options:['a','b','c','d'],answer:0,image:img(sz),optImages:['','','','']}))});
const cnt=s=>s.questions.filter(q=>q.image).length;
const sum=l=>l.map(s=>s.name+':'+s.questions.length+'q/'+cnt(s)+'img').join(' | ');
const out=[];const t=(n,ok,i)=>{out.push((ok?'PASS ':'FAIL ')+n+(ok?'':'   <- '+i));};
const settle=async p=>{p.QS.getAll();await p.QS.ready;await sleep(60)};
(async()=>{
 // S1 nhiều ảnh nặng (vượt 5MB localStorage)
 {const w=world();let p=w.page();p.QS.getAll();for(const n of['L','D','S'])await p.QS.upsert(mk(n,12,300000));
  const p2=w.page();await settle(p2);const l=p2.QS.getAll();t('S1 3 bộ x12 câu x ảnh nặng: tải lại đủ ảnh',l.length===3&&l.every(s=>s.questions.length===12&&cnt(s)===12),sum(l));}
 // S2 IDB hỏng lúc lưu bản sửa rồi hồi phục → thử lại tự ghi, tải lại ngay vẫn đủ ảnh
 {const w=world();let p=w.page();p.QS.getAll();for(const n of['A','B','C'])await p.QS.upsert(mk(n,10,200000));
  p.QS.retryMs=50;w.broken=true;const ns=mk('C',10,200000);ns.questions[0].question='đã sửa';
  const r=await p.QS.update(2,ns);w.broken=false;
  const e=w.page();await settle(e);const le=e.QS.getAll();
  t('S2a IDB hỏng lúc lưu -> tải lại ngay vẫn đủ ảnh (không bị bản cắt ảnh đè)',le.length===3&&le.every(s=>s.questions.length===10&&cnt(s)===10),sum(le)+' r='+JSON.stringify(r));
  await sleep(1500);const l2=w.page();await settle(l2);const l=l2.QS.getAll();
  t('S2b sau khi hồi phục bản sửa được ghi (tự thử lại)',l.length===3&&l.every(s=>cnt(s)===10)&&l.find(s=>s.name==='C').questions[0].question==='đã sửa',sum(l));}
 // S3 trùng tên
 {const w=world();const p=w.page();p.QS.getAll();await p.QS.upsert(mk('Bộ đề của tôi',40,1000));await p.QS.upsert(mk('Bộ đề của tôi',5,1000));
  const l=w.page();await settle(l);const x=l.QS.getAll();t('S3 hai bộ trùng tên cùng tồn tại',x.length===2&&x[0].questions.length===40&&x[1].questions.length===5,sum(x));
  const d=await l.QS.upsert(mk('Bộ đề của tôi',40,1000));t('S3b nạp lại file giống hệt không bị thêm trùng',d.dup===true&&l.QS.getAll().length===2,JSON.stringify(d));}
 // S4 lưu ngay lúc mới mở trang
 {const w=world();let p=w.page();p.QS.getAll();await p.QS.upsert(mk('X',14,250000));await p.QS.upsert(mk('Y',14,250000));
  const q=w.page();await q.QS.upsert(mk('Mới',3,100));   // không đợi ready
  const r=w.page();await settle(r);const l=r.QS.getAll();t('S4 lưu ngay lúc mới mở trang: bộ cũ vẫn đủ ảnh',l.length===3&&l.filter(s=>s.name!=='Mới').every(s=>s.questions.length===14&&cnt(s)===14),sum(l));}
 // S5 không lưu nổi → báo
 {const w=world({quota:100});w.broken=true;const p=w.page();p.QS.getAll();p.QS.retryMs=30;const r=await p.QS.upsert(mk('Z',3,500));await sleep(400);
  t('S5 không lưu nổi -> báo người dùng',r.idb===false&&r.ls===false&&w.toasts.length>0,JSON.stringify([r,w.toasts.length]));}
 // S6 xóa
 {const w=world();const p=w.page();p.QS.getAll();for(const n of['A','B','C'])await p.QS.upsert(mk(n,4,1000));await p.QS.remove(1);
  const q=w.page();await settle(q);const l=q.QS.getAll();t('S6 xóa B: còn A,C, B không sống lại',l.map(s=>s.name).join()==='A,C'&&l.every(s=>cnt(s)===4),sum(l));}
 // S7 hai tab
 {const w=world();const a=w.page(),b=w.page();await settle(a);await settle(b);await a.QS.upsert(mk('Gốc',4,1000));await b.QS.upsert(mk('Từ tab 2',6,1000));await sleep(150);
  const c=w.page();await settle(c);const l=c.QS.getAll();t('S7 hai tab ghi: không mất bộ nào',l.length===2&&l.some(s=>s.name==='Gốc'&&cnt(s)===4)&&l.some(s=>s.name==='Từ tab 2'&&cnt(s)===6),sum(l));
  t('S11 tab kia tự thấy bộ mới',a.QS.getAll().length===2&&b.QS.getAll().length===2,a.QS.getAll().length+','+b.QS.getAll().length);
  await a.QS.remove(0);await sleep(150);t('S11b tab kia thấy xóa',b.QS.getAll().length===1,b.QS.getAll().length);}
 // S8 IDB bị dọn: còn chữ từ gương
 {const w=world();const p=w.page();p.QS.getAll();await p.QS.upsert(mk('Nhỏ',9,2000));w.idb=new IDBFactory();
  const q=w.page();await settle(q);const l=q.QS.getAll();t('S8 IDB bị dọn: bộ nhỏ vẫn còn đủ chữ + ảnh từ gương, và được chép lại IDB',l.length===1&&l[0].questions.length===9&&cnt(l[0])===9,sum(l));
  await sleep(100);const rr=await q.QIDB.tx('readonly',os=>os.getAll());t('S8b đã chép lại vào IDB',rr.ok&&rr.v.length===1,JSON.stringify(rr.ok&&rr.v.length));}
 // S9/S13 nâng cấp từ định dạng cũ
 {const w=world();// dựng dữ liệu cũ: LS bản cắt ảnh (mới hơn) + IDB v1 bản đầy đủ
  const full=[mk('H1',9,400000),mk('H2',9,400000)];
  await new Promise((res,rej)=>{const r=w.idb.open('qm_store',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>{const tx=r.result.transaction('kv','readwrite');tx.objectStore('kv').put({ts:5,list:full},'sets');tx.oncomplete=()=>{r.result.close();res()};};r.onerror=rej;});
  const strip=s=>s.questions.map(q=>({...q,image:''}));
  w.ls.setItem('qs_index',JSON.stringify([{name:'H1',key:'qs_0',timePerQ:20,hints:3},{name:'H2',key:'qs_1',timePerQ:20,hints:3}]));w.ls.setItem('qs_0',JSON.stringify(full[0].questions));w.ls.setItem('qs_1',JSON.stringify(strip(full[1])));w.ls.setItem('qs_ts','9');
  const p=w.page();await settle(p);await sleep(100);const l=p.QS.getAll();t('S13 nâng cấp bản cũ (H2 mất ảnh ở LS): lấy lại ảnh từ IDB',l.length===2&&l.every(s=>s.questions.length===9&&cnt(s)===9),sum(l));
  const q=w.page();await settle(q);t('S13b nạp lại lần 2 không nhân đôi',q.QS.getAll().length===2&&!w.ls.getItem('qs_index'),q.QS.getAll().length);}
 // S15: bản gương LS mới hơn nhưng cắt ảnh, IDB cũ hơn đầy đủ → ghép lại (không mất ảnh)
 {const w=world();const p=w.page();p.QS.getAll();await p.QS.upsert(mk('G',6,300000));
  const id=p.QS.getAll()[0].id;const idx=JSON.parse(w.ls.getItem('qs2_idx'));idx[0].ts+=1000;w.ls.setItem('qs2_idx',JSON.stringify(idx));
  const lite=JSON.parse(w.ls.getItem('qs2_'+id)).map(q=>({...q,image:'',question:q.question+'!'}));w.ls.setItem('qs2_'+id,JSON.stringify(lite));
  const q=w.page();await settle(q);const l=q.QS.getAll();t('S15 gương mới hơn bị cắt ảnh + IDB cũ đủ ảnh: giữ chữ mới và ảnh',l.length===1&&cnt(l[0])===6&&l[0].questions[0].question==='q0!',sum(l)+l[0].questions[0].question);}
 // S10 hiệu năng đồng bộ
 {const w=world();const p=w.page();p.QS.getAll();await p.QS.ready;const s=mk('Nặng',40,130000);const t0=Date.now();const pr=p.QS.upsert(s);const dt=Date.now()-t0;await pr;t('S10 phần đồng bộ lưu bộ 40 ảnh (~5MB) < 60ms',dt<60,dt+'ms');}
 console.log(out.join('\n'));process.exit(out.some(x=>x.startsWith('FAIL'))?1:0);
})();
