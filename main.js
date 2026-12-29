const {app,BrowserWindow,WebContentsView,ipcMain,shell,net,powerSaveBlocker,Notification,Tray,Menu,dialog,safeStorage,session}=require('electron');
const {spawn}=require('child_process');
/* net.fetch của Electron dựng đối tượng Response trong sự kiện 'response'; gặp mã trạng thái ngoài 200–599 (vd 1xx từ máy chủ/proxy)
   nó ném RangeError ngay trong sự kiện → không bắt được bằng try/catch, hiện hộp thoại "JavaScript error in the main process".
   Thay bằng net.request (không dựng Response) và trả về đối tượng tối giản tương thích fetch: ok, status, url, headers.get, text(), json().
   Luôn có thời gian chờ (mặc định 30 giây); hỗ trợ options.signal, method, headers, body. */
function nfetch(u,o){o=o||{};
  return new Promise((resolve,reject)=>{
    let done=false,finalUrl=u,req;
    const fail=e=>{if(done)return;done=true;clearTimeout(tm);try{req&&req.abort()}catch(_){}reject(e instanceof Error?e:new Error(String(e)))};
    const tm=setTimeout(()=>fail(new Error('Hết thời gian chờ (30 giây)')),o.signal?9e5:30000);
    if(o.signal){if(o.signal.aborted)return fail(new Error('Đã huỷ'));o.signal.addEventListener('abort',()=>fail(new Error('Đã huỷ')),{once:true})}
    try{
      req=net.request({method:o.method||'GET',url:u,redirect:'follow'});
      Object.entries(o.headers||{}).forEach(([k,v])=>{try{req.setHeader(k,v)}catch(_){}});
      req.on('redirect',(sc,m,url)=>{finalUrl=url});
      req.on('error',fail);
      req.on('response',res=>{
        const chunks=[];
        res.on('data',c=>chunks.push(c));
        res.on('error',fail);
        res.on('aborted',()=>fail(new Error('Kết nối bị ngắt')));
        res.on('end',()=>{
          if(done)return;done=true;clearTimeout(tm);
          const buf=Buffer.concat(chunks),st=res.statusCode,hd=res.headers||{};
          resolve({status:st,ok:st>=200&&st<300,url:finalUrl,
            headers:{get:k=>{const v=hd[String(k).toLowerCase()];return Array.isArray(v)?v.join(', '):(v==null?null:v)}},
            text:async()=>buf.toString('utf8'),json:async()=>JSON.parse(buf.toString('utf8')),arrayBuffer:async()=>buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength)});
        });
      });
      if(o.body!=null)req.write(typeof o.body==='string'||Buffer.isBuffer(o.body)?o.body:String(o.body));
      req.end();
    }catch(e){fail(e)}
  })}
/* tải tệp lớn (cài đặt) cần đọc theo luồng: vẫn dùng net.fetch */
function sfetch(u,o){o=o||{};const ac=new AbortController(),t=setTimeout(()=>ac.abort(),30000);return net.fetch(u,Object.assign({},o,{signal:ac.signal})).finally(()=>clearTimeout(t))}
const os=require('os');
const path=require('path'),fs=require('fs');
let win,view;
/* không cho Windows/Chromium làm chậm hoặc dừng trang khi cửa sổ bị thu nhỏ xuống thanh tác vụ */
for(const s of ['disable-renderer-backgrounding','disable-background-timer-throttling','disable-backgrounding-occluded-windows'])app.commandLine.appendSwitch(s);
app.commandLine.appendSwitch('disable-features','CalculateNativeWinOcclusion');
/* Linux (VM/đám mây chạy bằng Remote Desktop): bỏ sandbox vì thường chạy bằng user thường không có quyền tạo sandbox */
if(process.platform==='linux')app.commandLine.appendSwitch('no-sandbox');
const WIN_TITLE='ĐỒNG BỘ DVC LÀO CAI - Phát triển bởi: Mr. Dũng - Phòng CĐS-CY VPTU Lào Cai';
const exeDir=app.isPackaged?path.dirname(process.execPath):__dirname;
function loadCfg(){
  for(const p of [path.join(exeDir,'config.json'),path.join(__dirname,'config.json')]){try{return JSON.parse(fs.readFileSync(p,'utf8'))}catch(e){}}
  return {title:'ĐP',home:'https://gqtthc.dcs.vn/',only:'',xa:[]};
}
function mergeNewCfg(){try{const nf=path.join(exeDir,'config.new.json'),cf=path.join(exeDir,'config.json');if(!fs.existsSync(nf)||!fs.existsSync(cf))return;
  const n=JSON.parse(fs.readFileSync(nf,'utf8')),c=JSON.parse(fs.readFileSync(cf,'utf8'));
  const ids=new Set((c.xa||[]).map(x=>x.id));let ch=false;(n.xa||[]).forEach(x=>{if(!ids.has(x.id)){c.xa.push(x);ch=true}});
  /* cập nhật thông số các xã đã có (giữ nguyên "only") */
  (n.xa||[]).forEach(x=>{const i=c.xa.findIndex(y=>y.id===x.id);if(i>=0&&JSON.stringify(c.xa[i])!==JSON.stringify(x)){c.xa[i]=x;ch=true}});
  if(n.chung!==undefined&&c.chung!==n.chung){c.chung=n.chung;ch=true}
  if(ch)fs.writeFileSync(cf,JSON.stringify(c,null,2));fs.unlinkSync(nf)}catch(e){}}
mergeNewCfg();
const cfg=loadCfg();let BAR=cfg.only?110:178;
/* Nút "Đồng bộ 03" (03 thủ tục của 103 đơn vị → Sheet "Theo dõi 03 thủ tục"): chỉ có trong app máy tính, dùng mã truy cập riêng (không dùng Mã chung) */
if(!cfg.xa.some(x=>x.id==='dong03'))cfg.xa.push({id:'dong03',label:'Đồng bộ 03',fn:'run03Bookmarklet',file:'bm/dong03.js',key:'tthc03.code',arg:{},own:true,waitMin:90});
/* Nút "Hồ sơ chờ xử lý": đổ danh sách hồ sơ chờ xử lý (trạng thái 4) lên Sheet cho cảnh báo hồ sơ tồn của trang tthc; mã đồng bộ riêng (hscx.token), nhập 1 lần */
if(!cfg.xa.some(x=>x.id==='hscx'))cfg.xa.push({id:'hscx',label:'Hồ sơ chờ xử lý',fn:'runHscx',file:'bm/hscx.js',key:'hscx.token',arg:'https://script.google.com/macros/s/AKfycbwDSyjO2wZsqcNs40-VR_E5G6czcqmNkjVziKBRXqVay18wlHqaTaJUiK5Wsz2tFaHJ/exec',own:true,waitMin:30});
/* Nút "Theo dõi phân bổ": bảng phân bổ đảng phí (kèm đơn vị con) → Apps Script Input DangPhi (type phanbo); mật khẩu đồng bộ riêng (pb.token), nhập 1 lần */
if(!cfg.xa.some(x=>x.id==='phanbo'))cfg.xa.push({id:'phanbo',label:'Theo dõi phân bổ',fn:'runPhanBo',file:'bm/phanbo.js',key:'pb.token',arg:'https://script.google.com/macros/s/AKfycbzM63_09XGNRPq8S6lcItzJRnb8BjwL4f-EBN-FZA_wbIbEUBQ7MBApN7GHwAdYH82kbw/exec',own:true,waitMin:30});
/* Nút "Biểu B02": số B03 cả quý → Apps Script Input DangPhi (type b02) → biểu B02/ĐP trên trang tthc; tự chạy mỗi ngày 1 lần cùng Sổ S05 */
if(!cfg.xa.some(x=>x.id==='b02'))cfg.xa.push({id:'b02',label:'Biểu B02',fn:'runB02',file:'bm/b02.js',key:'pb.token',arg:'https://script.google.com/macros/s/AKfycbzM63_09XGNRPq8S6lcItzJRnb8BjwL4f-EBN-FZA_wbIbEUBQ7MBApN7GHwAdYH82kbw/exec',own:true,waitMin:8});
/* Nút "Sổ S05" (id s02: đọc báo cáo S02 của gqtthc) cho 103 đơn vị (kèm đảng bộ cấp dưới) → Apps Script Input DangPhi (type s02) → sổ S05 trên trang tthc; tự chạy mỗi ngày 1 lần */
if(!cfg.xa.some(x=>x.id==='s02'))cfg.xa.push({id:'s02',label:'Sổ S05 (103 đơn vị)',fn:'runS02',file:'bm/s02.js',key:'pb.token',arg:'https://script.google.com/macros/s/AKfycbzM63_09XGNRPq8S6lcItzJRnb8BjwL4f-EBN-FZA_wbIbEUBQ7MBApN7GHwAdYH82kbw/exec',own:true,waitMin:90});
/* ===== Xã thêm bằng cách kéo nút "ĐP" từ website xã vào app (lưu trên máy này) ===== */
const extraFile=()=>path.join(app.getPath('userData'),'extra-xa.json');
const readExtra=()=>{try{const a=JSON.parse(fs.readFileSync(extraFile(),'utf8'));return Array.isArray(a)?a:[]}catch(e){return[]}};
const writeExtra=a=>fs.writeFileSync(extraFile(),JSON.stringify(a,null,2));
function loadExtra(){const have=new Set(cfg.xa.map(x=>x.id));const srcs=new Set(),eps=new Set();cfg.xa.forEach(x=>{if(x.arg&&typeof x.arg==='object'){if(x.arg.src)srcs.add(x.arg.src);if(x.arg.ep)eps.add(x.arg.ep)}});readExtra().forEach(x=>{if(!x||!x.id||have.has(x.id))return;const g=x.arg&&typeof x.arg==='object'?x.arg:{};/* bỏ nút tự kéo thả nếu xã đó đã có sẵn trong app (tránh trùng) */if((g.src&&srcs.has(g.src))||(g.ep&&eps.has(g.ep)))return;cfg.xa.push(x);have.add(x.id);if(g.src)srcs.add(g.src);if(g.ep)eps.add(g.ep)})}
function parseDp(raw){
  let t=String(raw||'').trim();if(!t)throw new Error('Chưa có nội dung.');
  t=t.split(/\r?\n/).map(l=>l.trim()).find(l=>/^javascript:/i.test(l))||t;
  if(/^javascript:/i.test(t)){t=t.replace(/^javascript:/i,'');try{t=decodeURIComponent(t)}catch(e){}}
  const tail=/\)\s*;?\s*void 0\s*;?\s*$/;
  let end=t.search(tail);if(end<0)end=t.length;
  const i=t.lastIndexOf(')({',end);if(i<0||t.indexOf('apiBookmarklet')<0)throw new Error('Đây không phải nút ĐP của website xã (không thấy apiBookmarklet).');
  let C;try{C=JSON.parse(t.slice(i+2,end))}catch(e){throw new Error('Không đọc được thông số trong nút ĐP.')}
  if(!C||typeof C.name!=='string'||!C.name||!C.k||!C.src||!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(String(C.ep||'')))throw new Error('Nút ĐP thiếu thông số (tên xã, địa chỉ Apps Script). Hãy mở website xã khi đã nối Google Sheet rồi kéo lại nút.');
  if(!/^[\w.-]+$/.test(String(C.k))||!/^[\w.-]+$/.test(String(C.src)))throw new Error('Thông số nút ĐP không hợp lệ.');
  return C;
}
function addXaCore(raw){
  try{const C=parseDp(raw);
    const dup=cfg.xa.find(x=>x.arg&&typeof x.arg==='object'&&(x.arg.src===C.src||x.arg.ep===C.ep));
    if(dup)return{err:'Xã này đã có nút "'+dup.label+'" trong app.'};
    const id='x_'+String(C.src).replace(/^website-/,'').replace(/-api$/,'').replace(/[^\w-]/g,'');
    const label='ĐP '+C.name.replace(/^(Đảng bộ|Đảng ủy)\s+(xã|phường|thị trấn)\s+/i,'').trim();
    const arg={pid:+C.pid||0,name:C.name,max:+C.max||0,k:C.k,src:C.src,m:true,ep:C.ep};if(C.cid)arg.cid=+C.cid;
    const ent={id,label,fn:'apiBookmarklet',file:'bm/xuanhoa.js',key:C.k,arg,extra:true};
    const a=readExtra().filter(x=>x.id!==id);a.push(ent);writeExtra(a);log('Thêm nút '+label+' (kéo từ website xã)');
    return{ok:true,label}}catch(err){return{err:String(err&&err.message||err)}}
}
ipcMain.handle('xa:add',(e,raw)=>addXaCore(raw));
ipcMain.on('xa:add:internal',(e,raw)=>{const r=addXaCore(raw);try{win.webContents.send('xaadded',r)}catch(_){}});
ipcMain.handle('xa:remove',(e,id)=>{const a=readExtra();if(!a.some(x=>x.id===id))return{err:'Chỉ gỡ được nút do bạn tự thêm.'};writeExtra(a.filter(x=>x.id!==id));const c=readCodes();delete c[id];writeCodes(c);return{ok:true}});
const hiddenFile=()=>path.join(app.getPath('userData'),'hidden-xa.json');
const readHidden=()=>{try{const a=JSON.parse(fs.readFileSync(hiddenFile(),'utf8'));return Array.isArray(a)?a:[]}catch(e){return[]}};
const writeHidden=a=>fs.writeFileSync(hiddenFile(),JSON.stringify(a));
loadExtra();
{const hd=new Set(readHidden());if(hd.size)cfg.xa=cfg.xa.filter(x=>!hd.has(x.id))}
/* Xóa nút xã: phải nhập đúng mã chung đã lưu. Nút tự thêm bị xóa hẳn; nút có sẵn chỉ bị ẩn trên máy này (khôi phục được) */
const passOk=p=>{const a=readCodes().__all;return !!a&&String(p||'').trim()===a};
ipcMain.handle('xa:delete',(e,{ids,pass})=>{
  if(!readCodes().__all)return{err:'Chưa lưu mã chung trong app nên chưa xóa được. Hãy nhập và lưu "Mã chung" trước.'};
  if(!passOk(pass))return{err:'Mật khẩu (mã chung) không đúng.'};
  ids=(ids||[]).filter(i=>typeof i==='string');if(!ids.length)return{err:'Chưa chọn nút nào.'};
  const ex=readExtra();writeExtra(ex.filter(x=>!ids.includes(x.id)));
  const exIds=new Set(ex.map(x=>x.id));const hid=new Set(readHidden());ids.forEach(i=>{if(!exIds.has(i))hid.add(i)});writeHidden([...hid]);
  const c=readCodes();ids.forEach(i=>{if(exIds.has(i)){delete c[i];delete c[i+'_api']}});writeCodes(c);
  cfg.xa=cfg.xa.filter(x=>!ids.includes(x.id));log('Đã xóa nút: '+ids.join(', '));
  return{ok:true,n:ids.length}});
ipcMain.handle('xa:restore',(e,pass)=>{
  if(!passOk(pass))return{err:'Mật khẩu (mã chung) không đúng.'};
  if(!readHidden().length)return{err:'Không có nút nào đang bị ẩn.'};
  writeHidden([]);log('Khôi phục các nút đã ẩn');setTimeout(()=>{app.relaunch();app.exit(0)},600);return{ok:true}});
const xaList=()=>cfg.xa.filter(x=>!cfg.only||x.id===cfg.only);
const codesFile=()=>path.join(app.getPath('userData'),'codes.json');
/* Mã đồng bộ lưu mã hoá bằng khoá của Windows (safeStorage); file cũ dạng chữ thường vẫn đọc được và tự chuyển sang mã hoá ở lần ghi kế tiếp. */
const encOk=()=>{try{return safeStorage.isEncryptionAvailable()}catch(e){return false}};
const readCodes=()=>{try{const j=JSON.parse(fs.readFileSync(codesFile(),'utf8'));if(j&&typeof j.enc==='string'&&Object.keys(j).length===1){if(!encOk())return{};return JSON.parse(safeStorage.decryptString(Buffer.from(j.enc,'base64')))}return j}catch(e){return{}}};
const writeCodes=o=>{const t=JSON.stringify(o);fs.writeFileSync(codesFile(),encOk()?JSON.stringify({enc:safeStorage.encryptString(t).toString('base64')}):t)};
try{app.whenReady().then(()=>{const c=readCodes();if(Object.keys(c).length)writeCodes(c)})}catch(_){}
const PRE=`(()=>{
if(!window.__dpCancelInit){window.__dpCancelInit=1;window.__dpCancelled=false;window.__dpAC=new Set();
 const of=window.fetch;window.fetch=function(u,i){if(window.__dpCancelled&&/dcs\\.vn|script\\.google|googleusercontent/.test(String(u&&u.url||u)))return Promise.reject(new DOMException('Đã hủy','AbortError'));
  const ac=new AbortController();window.__dpAC.add(ac);i=Object.assign({},i);const sg=i.signal;if(sg){if(sg.aborted)ac.abort();else sg.addEventListener('abort',()=>ac.abort())}i.signal=ac.signal;
  return of.call(this,u,i).finally(()=>window.__dpAC.delete(ac))};
 const addX=el=>{return;if(!el.style||el.style.position!=='fixed'||el.style.top!=='14px'||el.style.right!=='14px')return;
  if(window.__dpCancelled){el.remove();return}
  if(el.querySelector('[title^="Tắt"]'))return;
  const x=document.createElement('span');x.textContent='✕';x.title='Tắt / hủy lấy số liệu';x.style.cssText='position:absolute;top:3px;right:9px;cursor:pointer;font-size:17px;line-height:1;opacity:.85';
  x.onclick=e=>{e.stopPropagation();window.__dpCancelled=true;window.__dpAC.forEach(a=>{try{a.abort()}catch(_){}});document.querySelectorAll('div').forEach(d=>{if(d.style&&d.style.position==='fixed'&&d.style.top==='14px'&&d.style.right==='14px')d.remove()})};
  el.style.paddingRight='34px';el.appendChild(x)};
 new MutationObserver(()=>{document.querySelectorAll('div').forEach(d=>{if(d.style&&d.style.position==='fixed'&&d.style.top==='14px'&&d.style.right==='14px'&&true)addX(d)})}).observe(document.documentElement,{childList:true,subtree:true,characterData:true});}
new MutationObserver(()=>{if(!window.__dpMonth)return;const ov=[...document.querySelectorAll('div')].find(d=>d.querySelector&&d.querySelector('select')&&d.querySelector('[data-ok]'));if(ov&&!ov.__auto){ov.__auto=1;const sel=ov.querySelector('select');const o=[...sel.options].find(x=>x.value===window.__dpMonth);if(o)sel.value=o.value;setTimeout(()=>{const b=ov.querySelector('[data-ok]');if(b)b.click()},300)}}).observe(document.documentElement,{childList:true,subtree:true});
window.__dpCancelled=false;})();\n`;
let helpWin=null;
ipcMain.handle('help:open',()=>{
  if(helpWin&&!helpWin.isDestroyed()){helpWin.show();helpWin.focus();return true}
  helpWin=new BrowserWindow({width:900,height:780,parent:win,title:'Hướng dẫn sử dụng - ĐỒNG BỘ DVC LÀO CAI',icon:path.join(__dirname,'build','icon.png'),autoHideMenuBar:true,webPreferences:{sandbox:true}});
  helpWin.setMenuBarVisibility(false);helpWin.loadFile('huong-dan.html');
  helpWin.webContents.setWindowOpenHandler(({url})=>{if(/^https:\/\//.test(url))shell.openExternal(url);return{action:'deny'}});
  helpWin.webContents.on('will-navigate',(e,u)=>{if(!u.startsWith('file:')){e.preventDefault();if(/^https:\/\//.test(u))shell.openExternal(u)}});
  helpWin.on('closed',()=>{helpWin=null});return true});
ipcMain.handle('bar',(e,h)=>{const n=Math.round(Math.min(Math.max(+h||0,60),600));if(n!==BAR){BAR=n;try{layout()}catch(_){}}return true});
function layout(){const [w,h]=win.getContentSize();view.setBounds({x:0,y:BAR,width:w,height:Math.max(100,h-BAR)})}
/* hộp xổ chọn đơn vị: một khung nổi nằm trên khung gqtthc (như danh sách chọn trong APK) */
let pop=null,popAt=0;
function popClose(){if(!pop)return;const p=pop;pop=null;try{win.contentView.removeChildView(p)}catch(_){}try{p.webContents.close()}catch(_){}popAt=Date.now();try{win.webContents.send('pop:closed')}catch(_){}}
ipcMain.handle('pop:open',(e,o)=>{
  if(pop){popClose();return true}
  if(Date.now()-popAt<300)return true;
  const items=(o&&o.items)||[],[ww,wh]=win.getContentSize();
  const w=Math.min(340,Math.max(240,ww-20)),h=Math.min(46+items.length*37+52,Math.max(160,wh-(o.y||0)-12));
  const x=Math.max(4,Math.min(Math.round(o.x||0),ww-w-4)),y=Math.round(o.y||0);
  pop=new WebContentsView({webPreferences:{preload:path.join(__dirname,'preload-pop.js'),contextIsolation:true,backgroundThrottling:false}});
  win.contentView.addChildView(pop);pop.setBounds({x,y,width:w,height:h});
  pop.webContents.loadFile('xapop.html');
  pop.webContents.once('did-finish-load',()=>{try{pop.webContents.send('pop:data',{items,checked:o.checked||[]});pop.webContents.focus()}catch(_){}});
  pop.webContents.on('blur',()=>setTimeout(()=>{if(pop&&!pop.webContents.isFocused())popClose()},120));
  return true});
ipcMain.on('pop:change',(e,ids)=>{try{win.webContents.send('pop:sel',ids)}catch(_){}});
ipcMain.on('pop:run',(e,id)=>{popClose();try{win.webContents.send('pop:run',id)}catch(_){}});
ipcMain.on('pop:close',()=>popClose());
/* ===== Thu phóng khung gqtthc: 50%–200%, nhớ mức đã chọn. Nút trên thanh trên, hoặc Ctrl + / Ctrl − / Ctrl 0 / Ctrl + lăn chuột trong khung ===== */
const ZOOMS=[50,60,67,75,80,90,100,110,125,150,175,200];
const zoomFile=()=>path.join(app.getPath('userData'),'thu-phong.json');
const readZoom=()=>{try{const p=+JSON.parse(fs.readFileSync(zoomFile(),'utf8')).pct;return ZOOMS.includes(p)?p:100}catch(_){return 100}};
const applyZoom=()=>{try{view.webContents.setZoomFactor(readZoom()/100)}catch(_){}};
/* d: 1 phóng to, -1 thu nhỏ, 0 về 100% */
function stepZoom(d){
  const i=ZOOMS.indexOf(readZoom()),p=d===0?100:ZOOMS[Math.max(0,Math.min(ZOOMS.length-1,i+(d>0?1:-1)))];
  try{fs.writeFileSync(zoomFile(),JSON.stringify({pct:p}))}catch(_){}
  applyZoom();try{win.webContents.send('zoom',p)}catch(_){}
  return p}
function watchZoom(){const wc=view.webContents;
  wc.on('did-finish-load',applyZoom);wc.on('did-navigate',applyZoom);
  wc.on('zoom-changed',(e,dir)=>stepZoom(dir==='in'?1:-1));
  wc.on('before-input-event',(e,i)=>{if(i.type!=='keyDown'||!(i.control||i.meta)||i.alt)return;
    const d=i.key==='+'||i.key==='='?1:i.key==='-'||i.key==='_'?-1:i.key==='0'?0:null;if(d===null)return;e.preventDefault();stepZoom(d)})}
ipcMain.handle('zoom:get',()=>readZoom());
ipcMain.handle('zoom:step',(e,d)=>stepZoom(+d||0));
function createWindow(){
  win=new BrowserWindow({width:1320,height:860,title:WIN_TITLE,icon:path.join(__dirname,'build','icon.png'),autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.js'),backgroundThrottling:false}});
  win.setTitle(WIN_TITLE);win.on('close',e=>{try{const s=readSched();if(!quitting&&process.platform==='win32'){e.preventDefault();win.hide();setupTray();if(!trayTold){trayTold=true;notify('ĐỒNG BỘ DVC LÀO CAI','Ứng dụng vẫn chạy nền ở khay hệ thống (góc phải thanh tác vụ, bấm mũi tên ^ nếu không thấy). Bấm biểu tượng để mở lại hoặc chọn Thoát hẳn.')}}}catch(_){}});win.on('page-title-updated',e=>e.preventDefault());win.on('resize',()=>popClose());win.on('minimize',()=>popClose());
  win.loadFile('toolbar.html');
  /* mở lên phía trước và hiện giao diện (kể cả khi vừa tự khởi động lại sau cập nhật) */
  win.once('ready-to-show',()=>{try{if(win.isMinimized())win.restore();win.show();win.setAlwaysOnTop(true);win.focus();setTimeout(()=>{try{win.setAlwaysOnTop(false)}catch(_){}},1500)}catch(e){}});
  view=new WebContentsView({webPreferences:{partition:'persist:gqtthc',contextIsolation:true,backgroundThrottling:false}});
  win.contentView.addChildView(view);layout();win.on('resize',layout);
  view.webContents.on('will-navigate',(e,u)=>{if(!/^https?:/i.test(u))e.preventDefault()});
  /* vừa đăng nhập xong / trang đổi → kiểm tra lại phiên ngay để tắt khung đỏ (trước đây phải đợi tới 10 phút) */
  ['did-finish-load','did-navigate-in-page'].forEach(ev=>view.webContents.on(ev,()=>recheckSoon()));
  /* kéo nút ĐP từ website xã thả thẳng vào khung gqtthc cũng được */
  const DROPJS="(()=>{if(window.__dpDrop)return;window.__dpDrop=1;const g=(dt,k)=>{try{return dt.getData(k)||''}catch(e){return''}};const t=dt=>g(dt,'text/uri-list')||g(dt,'URL')||g(dt,'text/plain');const ok=dt=>/apiBookmarklet|^javascript:/i.test(t(dt));addEventListener('dragover',e=>{if(e.dataTransfer&&(e.dataTransfer.types||[]).some(x=>/uri-list|text\\/plain|URL/.test(x))){e.preventDefault();e.stopPropagation()}},true);addEventListener('drop',e=>{const x=t(e.dataTransfer);if(!/apiBookmarklet|^javascript:/i.test(x))return;e.preventDefault();e.stopPropagation();console.log('\\u0001DPADD\\u0001'+x)},true)})();void 0";
  view.webContents.on('dom-ready',()=>{try{view.webContents.executeJavaScript(DROPJS)}catch(_){}});
  view.webContents.on('console-message',(e,level,message)=>{const m=String((e&&e.message)||message||'');if(m.charAt(0)!=='\u0001'||m.indexOf('\u0001DPADD\u0001')!==0)return;
    ipcMain.emit('xa:add:internal',null,m.slice(7))});
  view.webContents.setWindowOpenHandler(({url})=>{if(/^https:\/\/[^/]*dcs\.vn\//.test(url))view.webContents.loadURL(url);else shell.openExternal(url);return{action:'deny'}});
  watchZoom();
  view.webContents.loadURL(cfg.home);
  view.webContents.on('did-fail-load',(e,c,d)=>{if(c!==-3)win.webContents.send('status','Không mở được trang: '+d)});
}
ipcMain.handle('init',()=>({ver:app.getVersion(),admin:!cfg.only,title:cfg.title,xa:xaList().filter(x=>!x.own).map(x=>({id:x.id,label:x.label,has:!!readCodes()[x.id],extra:!!x.extra})),solo:xaList().filter(x=>x.own).map(x=>({id:x.id,label:x.label}))}));
ipcMain.handle('nav',async(e,a)=>{if(a==='home')view.webContents.loadURL(cfg.home);else if(a==='reload')view.webContents.reload();else if(a==='incognito'){try{const s=view.webContents.session;await s.clearStorageData();await s.clearCache();delVneid();try{win.webContents.send('sess',null)}catch(_){}try{win.webContents.send('status','🕶 Đã xóa phiên gqtthc và tài khoản VNeID đã lưu trên máy này — hãy đăng nhập VNeID lại')}catch(_){}view.webContents.loadURL(cfg.home)}catch(err){try{win.webContents.send('status','⚠ Không xóa được phiên: '+String(err&&err.message||err))}catch(_){}}}});
/* ===== Tài khoản VNeID: người dùng tự nhập, mã hoá bằng Windows (safeStorage), chỉ điền sẵn vào đúng trang đăng nhập VNeID.
   Không ghi nhật ký, không gửi đi đâu, không tự bấm Đăng nhập, không điền ở cửa sổ chạy ngầm. ===== */
const VNEID_ORIGIN='https://sso.dancuquocgia.gov.vn';
const vneidFile=()=>path.join(app.getPath('userData'),'vneid.json');
const readVneid=()=>{try{if(!encOk())return null;const j=JSON.parse(fs.readFileSync(vneidFile(),'utf8'));const o=JSON.parse(safeStorage.decryptString(Buffer.from(j.enc,'base64')));return o&&o.u&&o.p?o:null}catch(_){return null}};
const delVneid=()=>{try{fs.unlinkSync(vneidFile())}catch(_){}};
const vneidStatus=()=>{const o=readVneid();return{ok:encOk(),saved:!!o,tail:o?o.u.slice(-3):''}};
const VNFILL="function(o,u,p){if(location.origin!==o)return 0;"+
 "const vis=e=>e.getClientRects().length>0&&!e.disabled&&!e.readOnly;"+
 "const all=[...document.querySelectorAll('input')].filter(vis),pw=all.filter(e=>e.type==='password');"+
 "if(pw.length!==1)return 0;const pass=pw[0];if(pass.dataset.dpFilled)return 2;"+
 "const user=all.slice(0,all.indexOf(pass)).filter(e=>/^(text|tel|number|email)$/.test(e.type)).pop();if(!user)return 0;"+
 "const set=(e,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))};"+
 "if(!user.value)set(user,u);if(user.value!==u||pass.value)return 0;set(pass,p);pass.dataset.dpFilled='1';return 1}";
let vnBusy=false;
async function vneidFill(){
  if(vnBusy)return;vnBusy=true;
  try{
    if(!view||new URL(view.webContents.getURL()).origin!==VNEID_ORIGIN)return;
    const o=readVneid();if(!o)return;
    const code='('+VNFILL+')('+[VNEID_ORIGIN,o.u,o.p].map(x=>JSON.stringify(x)).join(',')+')';
    if(await view.webContents.executeJavaScriptInIsolatedWorld(991,[{code}])===1){log('VNeID: đã điền sẵn tài khoản vào trang đăng nhập');try{win.webContents.send('status','🔐 Đã điền sẵn tài khoản VNeID — bạn bấm Đăng nhập')}catch(_){}}
  }catch(_){}finally{vnBusy=false}
}
setInterval(vneidFill,1500);
let vnWin=null;
const fromVn=e=>!!vnWin&&!vnWin.isDestroyed()&&e.sender===vnWin.webContents;
ipcMain.handle('vneid:open',()=>{if(vnWin&&!vnWin.isDestroyed()){vnWin.focus();return}
  vnWin=new BrowserWindow({width:470,height:520,parent:win,modal:true,resizable:false,minimizable:false,autoHideMenuBar:true,title:'Tài khoản VNeID',icon:path.join(__dirname,'build','icon.png'),webPreferences:{preload:path.join(__dirname,'preload-vneid.js'),contextIsolation:true,sandbox:true}});
  vnWin.on('closed',()=>{vnWin=null});vnWin.loadFile('vneid.html')});
ipcMain.handle('vneid:status',e=>fromVn(e)?vneidStatus():null);
ipcMain.handle('vneid:save',(e,d)=>{if(!fromVn(e))return null;const u=String(d&&d.u||'').trim(),p=String(d&&d.p||'');
  if(u&&p&&encOk()){fs.writeFileSync(vneidFile(),JSON.stringify({enc:safeStorage.encryptString(JSON.stringify({u,p})).toString('base64')}));log('VNeID: đã lưu tài khoản (mã hoá) trên máy này')}
  return vneidStatus()});
ipcMain.handle('vneid:del',e=>{if(!fromVn(e))return null;delVneid();log('VNeID: đã xoá tài khoản đã lưu');return vneidStatus()});
ipcMain.handle('reset',(e,id)=>{const c=readCodes();delete c[id];writeCodes(c);return true});
let _chOk=null,_chAt=0,_chT=false;
async function chungOk(){
  if(_chOk!==null&&Date.now()-_chAt<300000)return _chOk;
  let ok=false;
  try{const ac=new AbortController(),to=setTimeout(()=>ac.abort(),10000);
    const r=await nfetch(cfg.chung,{signal:ac.signal,headers:{'User-Agent':'dp-dangphi'}});clearTimeout(to);
    const j=JSON.parse(await r.text());ok=!!(j&&j.ok&&j.name==='DP-CHUNG');_chT=ok&&j.tthc===true}catch(e){ok=false;_chT=false}
  _chOk=ok;_chAt=Date.now();log('DP-CHUNG '+(ok?'kết nối được: dùng mã chung qua DP-CHUNG':'KHÔNG kết nối được: gửi thẳng tới từng xã bằng mã đã lưu'));
  return ok;
}
async function doRun(id,code,api,month,wc){
  wc=wc||view.webContents;
  const x=cfg.xa.find(v=>v.id===id);if(!x)return{err:'Không có cấu hình xã này'};
  const codes=readCodes();if(code){codes[id]=String(code).trim();}
  if(api){codes[id+'_api']=String(api).trim();}
  if(code||api)writeCodes(codes);
  /* Sổ S05 gửi cùng Apps Script với Theo dõi phân bổ / ĐP Tỉnh: lần đầu dùng lại mật khẩu đã lưu ('' = đã bị từ chối, phải nhập lại) */
  if(id==='s02'&&codes.s02===undefined&&(codes.phanbo||codes.tthc))codes.s02=codes.phanbo||codes.tthc;
  if(id==='b02'&&codes.b02===undefined&&(codes.s02||codes.phanbo||codes.tthc))codes.b02=codes.s02||codes.phanbo||codes.tthc;
  const needApi=x.fn==='dpBookmarklet';
  const apiUrl=needApi?(codes[id+'_api']||(typeof x.arg==='string'?x.arg:'')):'';
  if(needApi&&!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(apiUrl))return{need:'api'};
  if(!x.extra&&!x.own&&!needApi&&!codes[id]&&codes.__all)codes[id]=codes.__all;
  if(!needApi&&!codes[id])return{need:'code'};
  const url=wc.getURL();
  if(!/^https:\/\/gqtthc\.dcs\.vn\//.test(url))return{err:'Hãy mở và đăng nhập trang gqtthc.dcs.vn trước.'};
  let BM;try{BM=fs.readFileSync(path.join(__dirname,x.file),'utf8')}catch(err){return{err:'Thiếu file '+x.file}}
  const useChung=!!(!x.extra&&!x.own&&cfg.chung&&codes.__all&&await chungOk()&&(!needApi||_chT));
  if(useChung)codes[id]=codes.__all;
  if(!codes[id])return{need:'code'}; /* ĐP Tỉnh (tthc) chạy trực tiếp cần mật khẩu riêng của tthc, không dùng mã chung */
  /* ĐP Tỉnh Lào Cai (dpBookmarklet): qua DP-CHUNG thì thay địa chỉ Apps Script bằng DP-CHUNG, mật khẩu = mã chung */
  const arg=needApi?(useChung?cfg.chung:apiUrl):(useChung?Object.assign({},x.arg,{chung:cfg.chung}):x.arg);
  const js=PRE+'window.__dpFresh='+(fresh03?1:0)+';window.__dpMonth='+JSON.stringify(month||'')+';(()=>{window.prompt=()=>null;window.confirm=()=>true;try{localStorage.setItem('+JSON.stringify(x.key)+','+JSON.stringify(codes[id])+')}catch(e){}\n'+BM+'\n('+x.fn+')('+JSON.stringify(arg)+')})();void 0';
  try{await wc.executeJavaScript(js);return{ok:true}}catch(err){return{err:String(err&&err.message||err)}}
}
const BOXJS="(()=>{const b=[...document.querySelectorAll('div')].find(d=>d.style&&d.style.position==='fixed'&&d.style.top==='14px'&&d.style.right==='14px');return {t:b?b.textContent.replace(/✕\\s*$/,'').trim().slice(0,160):null,f:b?b.textContent.slice(0,1500):null,c:!!window.__dpCancelled}})()";
let batchStop=false,stopSeq=0; /* stopSeq: đếm số lần bấm Dừng, để lượt đang chuẩn bị vẫn biết dù cờ batchStop bị đặt lại */
ipcMain.handle('run',(e,{id,code,api})=>doRun(id,code,api,''));
ipcMain.handle('code:all',(e,c)=>{const o=readCodes();if(c){o.__all=String(c).trim()}else delete o.__all;writeCodes(o);return !!o.__all});
ipcMain.handle('code:get',()=>readCodes().__all||'');
ipcMain.handle('code:set',(e,id,c)=>{if((id!=='dong03'&&id!=='hscx'&&id!=='phanbo'&&id!=='s02'&&id!=='b02')||!c)return{ok:false};const o=readCodes();o[id]=String(c).trim();writeCodes(o);return{ok:true}});
ipcMain.handle('code:hasAll',()=>!!readCodes().__all);
ipcMain.handle('stop',()=>{batchStop=true;stopSeq++;return true});
ipcMain.handle('autoBusy',()=>!!(schedBusy||busy03||busyPb||busyHs||busyS02));
/* chạy một xã ở chế độ lô: chờ tới khi có kết quả (✅ xong / ✕ lỗi / bị hủy) */
let lastActive=0;
/* Dừng hẳn mọi việc còn dang dở trong trang gqtthc (tải lại trang) để lần chạy bị lỗi/hủy không chạy ngầm tiếp */
async function killRun(wc){wc=wc||view.webContents;try{await new Promise(r=>{wc.once('did-finish-load',r);wc.reload();setTimeout(r,15000)});await new Promise(r=>setTimeout(r,800))}catch(_){}}
async function runWaitCore(id,month,code,api,wc,noReset){let r=await runWaitCore0(id,month,code,api,wc,noReset);
  /* 1.1.90: mất khung tiến độ (trang gqtthc tải lại/đơ) → dọn trang rồi tự chạy lại đúng 1 lần */
  if(r&&r.result==='fail'&&/Mất khung/.test(String(r.msg||''))&&!batchStop){try{log('Tự thử lại 1 lần ('+id+'): mất khung tiến độ')}catch(_){}await killRun(wc);if(!batchStop)r=await runWaitCore0(id,month,code,api,wc,true)}
  recRes(id,r);
  if(id==='s02'&&r&&r.result==='done'){try{const sc=readSched();sc.lastS02Ok=Date.now();writeSched(sc)}catch(_){}}
  if(id==='s02'&&r&&r.result==='fail'&&/mật khẩu|không hợp lệ/i.test(String(r.msg||''))){try{const c=readCodes();c.s02='';writeCodes(c)}catch(_){}}
  if(id==='b02'&&r&&r.result==='fail'&&/mật khẩu|không hợp lệ/i.test(String(r.msg||''))){try{const c=readCodes();c.b02='';writeCodes(c)}catch(_){}}
  /* mã truy cập bị máy chủ từ chối: xóa mã đã lưu để lần bấm sau hỏi nhập lại */
  if(r&&r.result==='fail'&&(/Mã truy cập/i.test(String(r.msg||''))||((id==='hscx'||id==='phanbo')&&/mật khẩu|không hợp lệ/i.test(String(r.msg||''))))){try{const c=readCodes();if(c[id]){delete c[id];writeCodes(c)}}catch(_){}}if(r&&r.result&&r.result!=='done'){try{log('Dọn lần chạy dở ('+id+', '+r.result+'): tải lại trang gqtthc')}catch(_){}await killRun(wc)}return r}
async function runWaitCore0(id,month,code,api,wc,noReset){
  wc=wc||view.webContents;
  const mainWc=wc===view.webContents;
  if(mainWc)lastActive=Date.now();
  if(!noReset)batchStop=false;
  try{await wc.executeJavaScript("document.querySelectorAll('div').forEach(d=>{if(d.style&&d.style.position==='fixed'&&d.style.top==='14px'&&d.style.right==='14px')d.remove()});void 0")}catch(_){}
  const r=await doRun(id,code||null,api||null,month,wc);
  if(!r.ok)return r;
  const t0=Date.now();let seen=false,lostAt=0;
  const waitMin=Math.max(8,+((cfg.xa.find(v=>v.id===id)||{}).waitMin)||8);
  while(Date.now()-t0<waitMin*60*1000){
    await new Promise(z=>setTimeout(z,2000));if(mainWc)lastActive=Date.now();
    if(batchStop){try{log('Dừng lô ('+id+'): người dùng bấm Dừng; thu nhỏ='+win.isMinimized())}catch(_){}return{result:'stop'}}
    let st=null;try{st=await wc.executeJavaScript(BOXJS)}catch(_){}
    if(!st)continue;
    if(st.c){try{log('Hủy ('+id+'): khung tiến độ bị bấm ✕ hoặc trang gqtthc tải lại; thu nhỏ='+win.isMinimized())}catch(_){}return{result:'cancel'}}          /* chỉ coi là hủy khi người dùng bấm ✕ */
    let t=st.t;
    /* 1.1.201: hộp ✅ của tác vụ khác (vd 03 thủ tục) không được tính là kết quả của hscx/phanbo */
    if(t&&t.startsWith('✅')&&((id==='hscx'&&!/hồ sơ/i.test(t))||(id==='phanbo'&&!/phân bổ/i.test(t))||(id==='s02'&&!/số S05 quý/i.test(t))||(id==='b02'&&!/biểu B02 quý/i.test(t))))t=null;
    if(t){seen=true;lostAt=0;
      if(t.startsWith('✅')){try{const m=String(st.f||'').match(/Tổng[\s\S]*?Xác nhận\s*[\d.,]+\s*(?:s|giây|ms)/);const tm=(m?m[0].replace(/\s+/g,' '):String(st.f||'').replace(/\s+/g,' ').slice(-260));if(tm!==lastTimingTxt){lastTimingTxt=tm;log('⏱ '+id+': '+tm)}}catch(_){}return{result:'done',msg:t}}
      if(t.startsWith('✕'))return{result:'fail',msg:t};
    }else if(!seen){if(Date.now()-t0>40000)return{result:'fail',msg:'Không thấy tiến độ (chưa đăng nhập hoặc bị chặn?)'}}
    else{if(!lostAt)lostAt=Date.now();else if(Date.now()-lostAt>90000)return{result:'fail',msg:'Mất khung tiến độ quá 90 giây (trang gqtthc tải lại?)'}}
    /* khung tạm thời biến mất (thu nhỏ cửa sổ, tải lại trang…): cứ chờ tiếp */
  }
  return{result:'fail',msg:'Quá thời gian chờ ('+waitMin+' phút)'};
}

/* ===== Chế độ chạy nhiều đơn vị: lần lượt (mặc định) hoặc song song ===== */
const rmFile=()=>path.join(app.getPath('userData'),'che-do-chay.json');
const readRM=()=>{let o={};try{o=JSON.parse(fs.readFileSync(rmFile(),'utf8'))||{}}catch(_){}return{mode:o.mode==='par'?'par':'seq',conc:Math.min(15,Math.max(2,parseInt(o.conc)||3))}};
ipcMain.handle('rm:get',()=>readRM());
ipcMain.handle('rm:set',(e,o)=>{const v={mode:o&&o.mode==='par'?'par':'seq',conc:Math.min(15,Math.max(2,parseInt(o&&o.conc)||3))};try{fs.writeFileSync(rmFile(),JSON.stringify(v))}catch(_){}return v});
/* cửa sổ ẩn dùng chung phiên đăng nhập gqtthc: mỗi cửa sổ có hộp tiến độ riêng nên chạy song song không đè lên nhau */
/* 1.1.155: cửa sổ ẩn chỉ cần đúng địa chỉ gqtthc.dcs.vn để dùng phiên đăng nhập và gọi API, nên nạp một tệp tĩnh nhỏ thay vì cả trang web (nạp nhanh hơn nhiều).
   Nếu bản nhẹ không chạy được (không thấy tiến độ), tự chuyển cửa sổ đó sang trang đầy đủ, chạy lại đơn vị đó và ghi nhớ để lần sau dùng trang đầy đủ. */
const lightFile=()=>path.join(app.getPath('userData'),'luong-nhe.json');
/* 1.1.226: chỉ tắt luồng nhẹ TẠM 30 phút. Trước đây tắt vĩnh viễn sau một lần lỗi, mọi cửa sổ ẩn nạp nguyên trang gqtthc và cùng đổi token một lúc
   (một lệnh 200, lệnh sau 400) → bị đăng xuất. Tệp cũ không có mốc giờ được coi là đã hết hạn. */
const lightOn=()=>{try{const o=JSON.parse(fs.readFileSync(lightFile(),'utf8'));return !(o.off===true&&Date.now()-(o.t||0)<30*60e3)}catch(_){return true}};
const lightOff=()=>{try{fs.writeFileSync(lightFile(),JSON.stringify({off:true,t:Date.now()}))}catch(_){}};
/* token còn dưới QUIET_FROM: không mở thêm trang gqtthc đầy đủ (mỗi trang đầy đủ tự đổi token) */
const tokenNear=async()=>{try{const exp=await view.webContents.executeJavaScript(EXPJS),l=exp*1000-Date.now();return exp>0&&l>0&&l<=QUIET_FROM}catch(_){return false}};
const loadWait=(w,u,pause)=>new Promise(r=>{w.webContents.once('did-finish-load',r);w.webContents.loadURL(u);setTimeout(r,20000)}).then(()=>new Promise(r=>setTimeout(r,pause)));
const hasTok=async w=>{for(let i=0;i<10;i++){try{if(await w.webContents.executeJavaScript("!!localStorage.getItem('token')"))return true}catch(_){}await new Promise(r=>setTimeout(r,400))}return false};
async function openWorker(){
  const w=new BrowserWindow({show:false,width:1200,height:800,webPreferences:{partition:'persist:gqtthc',contextIsolation:true,backgroundThrottling:false}});
  w.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  w.webContents.on('will-navigate',(e,u)=>{if(!/^https?:/i.test(u))e.preventDefault()});
  let tok=false;w._light=false;
  try{
    if(lightOn()||await tokenNear()){try{await loadWait(w,new URL('/favicon.ico',cfg.home).href,300);tok=await hasTok(w);w._light=tok}catch(_){}}
    if(!tok){await loadWait(w,cfg.home,1200);tok=await hasTok(w);w._light=false}
  }catch(_){}
  if(!tok){try{w.destroy()}catch(_){}return null}
  return w;
}
async function workerFull(w){try{await loadWait(w,cfg.home,1500)}catch(_){}w._light=false}
/* chạy đồng thời TẤT CẢ xã đã tích (như APK, cách nhau 1,5 giây; tham số conc không còn dùng); ĐP Tỉnh (tthc) cũng chạy chung. Trả về {id: kết quả} */
const hms=()=>{const d=new Date(),q=n=>String(n).padStart(2,'0');return q(d.getHours())+':'+q(d.getMinutes())+':'+q(d.getSeconds())};
const unitEv=(id,s,m)=>{try{const x=cfg.xa.find(v=>v.id===id);win.webContents.send('parunit',{id,label:x?x.label:id,s,t:hms(),m:String(m||'').slice(0,80)})}catch(_){}};
async function runPool(ids,month,conc,onProg){
  try{win.webContents.send('parunit',{reset:true,list:ids.map(i=>({id:i,label:(cfg.xa.find(v=>v.id===i)||{}).label||i}))})}catch(_){}
  const light=ids.slice(),heavy=[],out={},total=ids.length;let next=0,done=0;
  const note=l=>{try{onProg&&onProg(done,total,l)}catch(_){}};
  const n=light.length; /* tất cả xã đã tích chạy cùng lúc; mỗi luồng mở xong là chạy ngay, không chờ đủ 15 luồng */
  if(n>=2){
    note('đang mở '+n+' luồng chạy…');
    batchStop=false;let opened=0;const ws=[];
    await Promise.all(Array.from({length:n},async(_,wi)=>{
      if(wi)await new Promise(r=>setTimeout(r,wi*700));
      if(batchStop)return;
      const w=await openWorker();if(!w)return;
      if(batchStop){try{w.destroy()}catch(_){}return}
      ws.push(w);opened++;
      while(!batchStop&&next<light.length){
        const id=light[next++],x=cfg.xa.find(v=>v.id===id);if(!x){done++;continue}
        note('đang chạy song song: '+x.label);unitEv(id,'run');
        let r;try{r=await runWaitCore(id,month,null,null,w.webContents,true)}catch(err){r={err:String(err&&err.message||err)}}
        if(w._light&&!batchStop&&r&&(r.err||(r.result==='fail'&&/Không thấy tiến độ/.test(String(r.msg||''))))&&!(await tokenNear())){lightOff();log('Luồng nhẹ không chạy được ('+id+') → chuyển sang trang đầy đủ và chạy lại đơn vị này');await workerFull(w);try{r=await runWaitCore(id,month,null,null,w.webContents,true)}catch(err){r={err:String(err&&err.message||err)}}}
        out[id]=r;done++;note('xong '+x.label);unitEv(id,r&&r.result==='done'?'ok':r&&r.result==='stop'?'stop':'bad',r&&(r.err||r.msg||(r.need&&'chưa có mã')));
      }
    }));
    ws.forEach(w=>{try{w.destroy()}catch(_){}});
    if(opened===0&&!batchStop)log('Song song: không mở được luồng nào (chưa đăng nhập?) → chạy lần lượt');
    const rest=light.slice(next);
    if(opened===0&&!batchStop)heavy.unshift(...rest);else rest.forEach(id=>{out[id]={result:'stop'}});
  }else heavy.unshift(...light);
  for(const id of heavy){
    if(batchStop){out[id]={result:'stop'};continue}
    const x=cfg.xa.find(v=>v.id===id);if(!x){done++;continue}
    note('đang chạy: '+x.label);unitEv(id,'run');
    let r;try{r=await runWaitCore(id,month,null,null,null,true)}catch(err){r={err:String(err&&err.message||err)}}
    out[id]=r;done++;note('xong '+x.label);unitEv(id,r&&r.result==='done'?'ok':r&&r.result==='stop'?'stop':'bad',r&&(r.err||r.msg||(r.need&&'chưa có mã')));
  }
  return out;
}
const fmtRes=(label,r)=>{r=r||{};
  if(r.need)return'⚠ '+label+': chưa có mã — bấm riêng nút xã này một lần để nhập mã';
  if(r.err)return'✕ '+label+': '+r.err;
  if(r.result==='done')return'✅ '+label;
  if(r.result==='stop')return'■ '+label+': đã dừng';
  if(r.result==='cancel')return'↷ '+label+': bị gián đoạn, đã bỏ qua';
  return'✕ '+label+': '+String(r.msg||'lỗi').slice(0,70)};
ipcMain.handle('runPar',async(e,{ids,month,conc})=>{
  ids=(Array.isArray(ids)?ids:[]).filter(i=>cfg.xa.some(v=>v.id===i));
  const out=await runPool(ids,month||'',conc,(d,t,l)=>{try{win.webContents.send('parprog',{d,t,l})}catch(_){}});
  const res={};ids.forEach(id=>{res[id]=fmtRes((cfg.xa.find(v=>v.id===id)||{}).label||id,out[id])});
  return{res,raw:out};
});

/* ===== Kết quả từng đơn vị (hiện trong hộp xổ chọn) ===== */
const resFile=()=>path.join(app.getPath('userData'),'ket-qua.json');
let RES={};try{RES=JSON.parse(fs.readFileSync(resFile(),'utf8'))||{}}catch(_){RES={}}
function recRes(id,r){
  if(!r||r.need)return;let ok,msg='';
  if(r.err){ok=false;msg=r.err}else if(r.result==='done'){ok=true;msg=r.msg||''}
  else if(r.result==='stop'){ok=false;msg='đã dừng'}else if(r.result==='cancel'){ok=false;msg='bị gián đoạn'}
  else if(r.result==='fail'){ok=false;msg=r.msg||'lỗi'}else return;
  const now=Date.now(),prev=RES[id]||{},prevOk=prev.okT||(prev.ok?prev.t:0)||0;
  /* okT = lần chạy THÀNH CÔNG gần nhất (giữ nguyên khi lần sau bị lỗi/dừng) — bảng tình trạng lấy mốc này */
  RES[id]={ok,stop:r.result==='stop',t:now,okT:ok?now:prevOk,msg:String(msg).replace(/\s+/g,' ').slice(0,140)};
  try{fs.writeFileSync(resFile(),JSON.stringify(RES))}catch(_){}
  try{win.webContents.send('res',RES)}catch(_){}
}
/* mốc lượt tự động lấy đảng phí (kể cả lượt bỏ qua hết vì số S02 không đổi) */
function recAutoDp(ok,msg,stop){
  RES._autoDp={ok,stop:!!stop,t:Date.now(),msg:String(msg||'').replace(/\s+/g,' ').slice(0,140)};
  try{fs.writeFileSync(resFile(),JSON.stringify(RES))}catch(_){}
  try{win.webContents.send('res',RES)}catch(_){}
}
ipcMain.handle('res:get',()=>RES);
const notify=(title,body)=>{try{if(Notification.isSupported())new Notification({title,body}).show()}catch(_){}};
/* webhook báo kết quả (tùy chọn): POST JSON {text, content} — dùng được với Slack/Discord/Make/Zalo bot trung gian */
const hookFile=()=>path.join(app.getPath('userData'),'hook.json');
const readHook=()=>{try{return JSON.parse(fs.readFileSync(hookFile(),'utf8')).url||''}catch(_){return''}};
async function hookPost(text){const u=readHook();if(!/^https:\/\//.test(u))return;try{await nfetch(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,content:text})})}catch(e){log('Webhook lỗi: '+String(e&&e.message||e).slice(0,60))}}
ipcMain.handle('hook:get',()=>readHook());
ipcMain.handle('hook:test',async()=>{const u=readHook();if(!/^https:\/\//.test(u))return{err:'Chưa lưu địa chỉ webhook'};try{const t='✅ Thử báo tin từ ĐỒNG BỘ DVC LÀO CAI';const r=await nfetch(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:t,content:t})});return r.ok?{ok:true}:{err:'Máy nhận trả mã '+r.status}}catch(e){return{err:'Không gửi được'}}});
ipcMain.handle('hook:set',(e,u)=>{u=String(u||'').trim();if(u&&!/^https:\/\//.test(u))return{err:'Địa chỉ webhook phải bắt đầu bằng https://'};fs.writeFileSync(hookFile(),JSON.stringify({url:u}));return{ok:true}});
/* ===== Kiểm tra hệ thống / bảng tình trạng ===== */
async function fetchJson(u,ms){const ac=new AbortController(),t=setTimeout(()=>ac.abort(),ms||9000);try{const r=await nfetch(u,{signal:ac.signal,headers:{'User-Agent':'dp-dangphi'}});return JSON.parse(await r.text())}finally{clearTimeout(t)}}
const parseVN=s=>{const k=/^(\d+)\/(\d+)\/(\d+)\s+(\d+):(\d+)(?::(\d+))?/.exec(String(s||''));return k?new Date(+k[3],+k[2]-1,+k[1],+k[4],+k[5],+(k[6]||0)).getTime():0};
const epOf=x=>{const c=readCodes();return x.fn==='dpBookmarklet'?(c[x.id+'_api']||(typeof x.arg==='string'?x.arg:'')):((x.arg&&x.arg.ep)||'')};
async function healthCore(){
  let login=false;try{login=await view.webContents.executeJavaScript("!!localStorage.getItem('token')")}catch(_){}
  const codes=readCodes();
  const rs=await Promise.all(cfg.xa.map(async x=>{
    const o={id:x.id,label:x.label,ok:false,t:0,msg:'',code:!!(codes[x.id]||codes.__all)};
    /* mốc cập nhật lấy từ chính phần mềm: lần chạy thành công gần nhất đã ghi trên máy này */
    const lr=RES[x.id],lt=lr?(lr.okT||(lr.ok?lr.t:0)):0;if(lt){o.ok=true;o.t=lt;return o}
    const ep=epOf(x);
    if(!ep){o.msg='chưa có địa chỉ Apps Script';return o}
    if(!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(ep)){o.msg='địa chỉ Apps Script không đúng dạng …/exec';return o}
    try{const j=await fetchJson(ep+'?action=status&_='+Date.now());
      if(!j||j.ok===false){o.msg=(j&&j.error)||'script báo lỗi';return o}
      o.ok=true;
      if(j.last&&j.last.updatedAtText){o.t=parseVN(j.last.updatedAtText)}else if(j.lastSync){o.t=Date.parse(j.lastSync)||0}
      if(!o.t)o.msg='chưa đồng bộ lần nào trên máy này'
    }catch(e){o.msg='không kết nối được ('+String(e&&e.message||e).slice(0,30)+')'}
    return o}));
  let chung='';if(cfg.chung){try{const j=await fetchJson(cfg.chung+'?_='+Date.now(),9000);chung=j&&j.ok?('DP-CHUNG v'+(j.version||'?')+(j.tthc?' (có ĐP Tỉnh)':' (chưa hỗ trợ ĐP Tỉnh — cần triển khai bản mới)')):'DP-CHUNG báo lỗi'}catch(_){chung='DP-CHUNG không kết nối được'}}
  return {login,rs,chung};
}
const ago=t=>{const m=Math.round((Date.now()-t)/60000);return m<60?m+' phút trước':m<1440?Math.round(m/60)+' giờ trước':Math.round(m/1440)+' ngày trước'};
const hhmm=t=>{const d=new Date(t),p=n=>String(n).padStart(2,'0');return p(d.getHours())+':'+p(d.getMinutes())+' '+p(d.getDate())+'/'+p(d.getMonth()+1)};
ipcMain.handle('health',async()=>{
  say('🩺 Đang kiểm tra hệ thống…');const h=await healthCore();
  const lines=[(h.login?'✅ Đã đăng nhập gqtthc':'✕ CHƯA đăng nhập gqtthc — hãy đăng nhập ở khung bên dưới')];
  if(h.chung)lines.push((/chưa hỗ trợ|lỗi|không kết nối/.test(h.chung)?'⚠ ':'✅ ')+h.chung);
  lines.push('');
  h.rs.forEach(o=>{const age=o.t?Date.now()-o.t:0;const ic=!o.ok?'✕':!o.t?'⚪':age<6*3600e3?'🟢':age<24*3600e3?'🟡':'🔴';
    lines.push(ic+' '+o.label+' — '+(o.ok?(o.t?hhmm(o.t)+' ('+ago(o.t)+')':o.msg):o.msg)+(o.code?'':' · thiếu mã đồng bộ'))});
  lines.push('','🟢 mới (<6 giờ)  🟡 <24 giờ  🔴 cũ >24 giờ  ✕ lỗi kết nối/địa chỉ  ⚪ chưa có dữ liệu');
  say('🩺 Kiểm tra xong');try{log('Kiểm tra hệ thống:\n'+lines.join('\n'))}catch(_){}
  await dialog.showMessageBox(win,{type:'info',title:'Tình trạng hệ thống',message:'Tình trạng đồng bộ các đơn vị',detail:lines.join('\n'),buttons:['Đóng']});return true});
/* cảnh báo dữ liệu cũ (>24 giờ): chạy nền mỗi giờ, nhắc tối đa 1 lần / 12 giờ */
let lastStaleWarn=0;
async function staleCheck(){try{if(Date.now()-lastStaleWarn<12*3600e3)return;const h=await healthCore();
  const old=h.rs.filter(o=>o.ok&&o.t&&Date.now()-o.t>24*3600e3).map(o=>o.label);
  if(old.length){lastStaleWarn=Date.now();notify('Dữ liệu đảng phí chưa cập nhật quá 24 giờ',old.slice(0,6).join(', ')+(old.length>6?'…':''));log('Cảnh báo dữ liệu cũ: '+old.join(', '))}}catch(_){}}
setTimeout(staleCheck,3*60e3);setInterval(staleCheck,60*60e3);
/* ===== Giữ phiên gqtthc "sống": cứ 10 phút gọi một API nhẹ như người đang thao tác; hiện hạn token còn lại ===== */
const keepFile=()=>path.join(app.getPath('userData'),'giu-phien.json');
const readKeep=()=>{try{return Object.assign({on:true},JSON.parse(fs.readFileSync(keepFile(),'utf8')))}catch(_){return{on:true}}};
let lastExpSeen=0,lastIdleFailLog=0;let lastTimingTxt='';
let keepFail=0,lastKeepFailWarn=0,lastIdleWarn=0;
let lastLostRemind=0,renewTries=0,wasIn=false,lastReload=0,sessInfo={text:'Phiên gqtthc: chưa kiểm tra',bad:false},lastExpWarn=0,lastKeepLog=0,lastKeepStatus=null;
const KEEPJS="(async()=>{const tk=localStorage.getItem('token');if(!tk)return{s:0,exp:0};let exp=0;try{exp=JSON.parse(atob(tk.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).exp||0}catch(e){}"+
 /* gqtthc có đồng hồ 'không hoạt động' 30 phút (ng2-idle): giả lập thao tác chuột/bàn phím để reset; gọi API đơn thuần không reset được */
 "const ex=()=>Number(localStorage.getItem('ng2Idle.main.expiry'))||0;const i0=ex();"+
 "try{const d=document.documentElement;['mousemove','keydown','mousedown','scroll'].forEach(t=>d.dispatchEvent(t==='keydown'?new KeyboardEvent(t,{key:'Shift',bubbles:true}):t==='scroll'?new Event(t,{bubbles:true}):new MouseEvent(t,{bubbles:true,clientX:5+Math.floor(Math.random()*50),clientY:5+Math.floor(Math.random()*50)})))}catch(e){}"+
 "await new Promise(r=>setTimeout(r,700));const i1=ex(),exp2=Number(localStorage.getItem('expirationTime'))||0;"+
 "try{const ac=new AbortController();setTimeout(()=>ac.abort(),20000);const r=await fetch('https://gateway-gqtthc.dcs.vn/category/v1/co-quan/get-all-by-current-user-v4',{headers:{Authorization:'Bearer '+tk,Accept:'application/json'},signal:ac.signal});let b='';if(!r.ok){try{b=(await r.text()).replace(/\\s+/g,' ').slice(0,160)}catch(e){}}return{s:r.status,exp,i0,i1,rt:exp2,b}}catch(e){return{s:-1,exp,i0,i1,rt:exp2}}})()";
async function keepAlive(manual){
  try{
    if(!manual&&!readKeep().on)return;
    if(!view||!/^https:\/\/gqtthc\.dcs\.vn\//.test(view.webContents.getURL()))return;
    const r=await view.webContents.executeJavaScript(KEEPJS);
    const hm=new Date().toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'});
    let text,bad=false;
    if(!r||r.s===0){text='Phiên gqtthc: chưa đăng nhập';bad=true;
      if(!wasIn&&Date.now()-lastLostRemind>2*3600e3&&lastLostRemind>0){lastLostRemind=Date.now();notify('gqtthc vẫn chưa đăng nhập lại','Phiên gqtthc đã mất, các lượt tự động đang không chạy được. Hãy mở ứng dụng và đăng nhập lại (VNeID).');hookPost('⚠ gqtthc vẫn chưa đăng nhập lại')}
      if(wasIn&&Date.now()-lastExpWarn>30*60e3){lastExpWarn=Date.now();lastLostRemind=Date.now();notify('gqtthc đã mất phiên đăng nhập','Ứng dụng bị đăng xuất khỏi gqtthc. Hãy mở ứng dụng và đăng nhập lại (VNeID) để các lượt tự động lấy được dữ liệu.');hookPost('⚠ gqtthc đã mất phiên đăng nhập');log('Giữ phiên: MẤT PHIÊN (token biến mất) — lần giữ phiên trước còn đăng nhập');try{const ks=await view.webContents.executeJavaScript("Object.keys(localStorage).filter(k=>/token|expir|idle|refresh/i.test(k)).join(',')");log('Giữ phiên: khoá còn lại trong trang: '+(ks||'(không có)')+' · token cũ hết hạn lúc '+(lastExpSeen?new Date(lastExpSeen*1000).toLocaleTimeString('vi-VN'):'?')+' · lượt chạy gần nhất cách '+Math.round((Date.now()-lastActive)/60000)+' phút · lần tải lại gần nhất cách '+Math.round((Date.now()-lastReload)/60000)+' phút')}catch(_){}}}
    else if(r.s===401||r.s===403){text='Phiên gqtthc: ĐÃ HẾT HẠN — hãy đăng nhập lại';bad=true;
      if(Date.now()-lastExpWarn>3*3600e3){lastExpWarn=Date.now();notify('gqtthc đã hết phiên đăng nhập','Hãy mở ứng dụng và đăng nhập lại để các lượt tự động lấy được dữ liệu.');hookPost('⚠ gqtthc đã hết phiên đăng nhập');}}
    else{const left=r.exp?r.exp*1000-Date.now():0;
      text='Phiên gqtthc: '+(r.exp?(left>0?'token còn '+(left>=3600e3?Math.floor(left/3600e3)+' giờ ':'')+Math.round((left%3600e3)/60000)+' phút':'token đã quá hạn'):'không rõ hạn')+' · không hoạt động còn '+(r.i1?Math.max(0,Math.round((r.i1-Date.now())/60000)):'?')+' phút · giữ phiên lúc '+hm+(r.s>=500||r.s<0?' (API '+(r.s<0?'không phản hồi':r.s)+')':'');
      if(r.exp&&left>0&&left<30*60e3&&Date.now()-lastExpWarn>3*3600e3){lastExpWarn=Date.now();notify('Phiên gqtthc sắp hết hạn','Còn dưới 30 phút. Hãy đăng nhập lại trong ứng dụng để lượt tự động không bị hụt.')}}
    /* token truy cập chỉ sống 1 giờ; trang tự đổi lúc còn ~5 phút. Nếu còn <3,5 phút vẫn chưa đổi thì tải lại trang gqtthc để trang dùng refresh_token (24 giờ) xin token mới — chỉ khi không đang chạy lấy số liệu */
    if(r&&r.exp&&r.exp*1000-Date.now()<RENEW_AT&&r.exp*1000-Date.now()>-5*60e3&&renewTries<3&&!manual&&!anyBusy()&&Date.now()-lastActive>180000&&Date.now()-lastReload>(renewTries>0?2.5*60e3:15*60e3)){
      lastReload=Date.now();renewTries++;log('Giữ phiên: token sắp hết hạn → tải lại trang gqtthc để làm mới token (lần '+renewTries+'/3)');
      try{await new Promise(z=>{view.webContents.once('did-finish-load',z);view.webContents.reload();setTimeout(z,20000)})}catch(_){}
      setTimeout(()=>keepAlive(true),6000)}
    if(r&&r.exp&&r.exp!==lastExpSeen){if(lastExpSeen)log('Giữ phiên: token mới (đã làm mới) · hết hạn lúc '+new Date(r.exp*1000).toLocaleTimeString('vi-VN'));lastExpSeen=r.exp;renewTries=0}
    if(r&&r.i0!==undefined&&r.i1<=r.i0&&Date.now()-lastIdleFailLog>20*60e3){lastIdleFailLog=Date.now();log('Giữ phiên: ⚠ đồng hồ không-hoạt động KHÔNG reset được (còn '+Math.round((r.i1-Date.now())/60000)+' phút)')}
    wasIn=!!(r&&r.s!==0);
    /* Cảnh báo: gọi gqtthc lỗi (mất mạng / máy chủ 5xx) từ 2 lần liên tiếp. HTTP 4xx khác 401/403 (vd 400) là do API nhẹ dùng để ping, không phải lỗi phiên. */
    if(r&&(r.s<0||r.s>=500)){keepFail++;if(keepFail>=2&&Date.now()-lastKeepFailWarn>2*3600e3){lastKeepFailWarn=Date.now();notify('Giữ phiên gqtthc đang lỗi','Không gọi được gqtthc '+keepFail+' lần liên tiếp. Hãy kiểm tra mạng hoặc mở ứng dụng xem trạng thái.');hookPost('⚠ Giữ phiên gqtthc lỗi '+keepFail+' lần liên tiếp');log('Giữ phiên: ⚠ lỗi '+keepFail+' lần liên tiếp (HTTP '+r.s+')')}}else if(r&&r.s>0)keepFail=0;
    /* Cảnh báo: đồng hồ không-hoạt động không reset được và chỉ còn dưới 10 phút → sắp bị đăng xuất */
    if(r&&r.i0!==undefined&&r.i1<=r.i0&&r.i1&&r.i1-Date.now()<10*60e3&&r.i1-Date.now()>0&&Date.now()-lastIdleWarn>3*3600e3){lastIdleWarn=Date.now();notify('Phiên gqtthc sắp bị đăng xuất','Không reset được đồng hồ không-hoạt động, còn dưới 10 phút. Hãy mở ứng dụng thao tác hoặc đăng nhập lại.');hookPost('⚠ Phiên gqtthc sắp bị đăng xuất (không-hoạt động còn <10 phút)')}
    sessInfo={text,bad};try{win.webContents.send('sess',sessInfo)}catch(_){}
    if(Date.now()-lastKeepLog>3600e3||lastKeepStatus!==(r&&r.s)){lastKeepLog=Date.now();lastKeepStatus=r&&r.s;log('Giữ phiên: HTTP '+(r&&r.s)+(r&&r.s>=400&&r.s<500&&r.s!==401&&r.s!==403?' (API ping không hợp lệ'+(r.b?': '+r.b:'')+' — không ảnh hưởng phiên)':'')+(r&&r.exp?' · token hết hạn lúc '+new Date(r.exp*1000).toLocaleString('vi-VN'):'')+(r&&r.i1?' · đồng hồ không-hoạt động '+(r.i1>r.i0?'đã reset':'KHÔNG reset')+' (còn '+Math.round((r.i1-Date.now())/60000)+' phút)':''))}
  }catch(_){}
}
let _rcT=null;function recheckSoon(){clearTimeout(_rcT);_rcT=setTimeout(()=>{if(sessInfo.bad||!wasIn)keepAlive(true)},3500)}
setInterval(()=>{if(sessInfo.bad)keepAlive(true)},20e3); /* đang báo đỏ thì cứ 20 giây thử lại */
ipcMain.handle('keep:get',()=>({on:readKeep().on,info:sessInfo}));
ipcMain.handle('keep:set',async(e,on)=>{fs.writeFileSync(keepFile(),JSON.stringify({on:!!on}));try{applySched()}catch(_){}if(on)keepAlive(true);return true});
/* ghi lại yêu cầu đăng nhập / đổi token của gqtthc (chỉ phương thức, đường dẫn, mã trả về). Phải gọi SAU khi app sẵn sàng. Đoạn dài có số trong đường dẫn được che. */
function watchToken(){try{
  const wr=session.fromPartition('persist:gqtthc').webRequest,f={urls:['*://*.dcs.vn/*']};
  const note=(d,kq)=>{try{const u=new URL(d.url);if(d.method==='OPTIONS'||/\.(js|css|png|jpe?g|gif|svg|ico|woff2?|ttf|map)$/i.test(u.pathname)||!/token|refresh|logout|signout|oauth|auth|login|connect\/|sso/i.test(u.pathname))return;
    const path=u.pathname.split('/').map(x=>x.length>24&&/\d/.test(x)?'…':x).join('/').slice(0,80);log('Phiên: '+d.method+' '+u.host+path+' → '+kq)}catch(_){}};
  wr.onCompleted(f,d=>note(d,'HTTP '+d.statusCode));
  wr.onErrorOccurred(f,d=>note(d,'LỖI '+d.error));
}catch(e){log('Phiên: không bật được ghi nhật ký đổi token: '+(e&&e.message||e))}}
/* gqtthc tự đổi token khoảng 5 phút trước khi hết hạn. Quanh lúc đó không khởi động lượt tự động (không tải lại trang, không mở thêm cửa sổ gqtthc).
   Chừa trước 3,5 phút cho lượt đang chạy kịp xong; đổi xong thì hạn mới còn ~60 phút nên chạy lại ngay; đổi không được thì còn 3,5 phút cũng mở lại. */
/* 1.1.223: cửa sổ tạm hoãn rộng hơn (15 phút) và chủ động gia hạn token sớm (còn <10 phút), thử lại tối đa 3 lần/token */
const QUIET_FROM=15*60e3,QUIET_TO=3.5*60e3,RENEW_AT=10*60e3;
const EXPJS="(()=>{try{const tk=localStorage.getItem('token');return tk?JSON.parse(atob(tk.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).exp||0:0}catch(e){return 0}})()";
let quietLogged=0;
async function tokenSwitching(){
  try{
    if(!view||!/^https:\/\/gqtthc\.dcs\.vn\//.test(view.webContents.getURL()))return false;
    const exp=await view.webContents.executeJavaScript(EXPJS);
    const left=exp?exp*1000-Date.now():0;
    if(!(left>QUIET_TO&&left<=QUIET_FROM))return false;
    if(quietLogged!==exp){quietLogged=exp;log('Giữ phiên: tạm hoãn lượt tự động vài phút để gqtthc đổi token (token cũ hết hạn lúc '+new Date(exp*1000).toLocaleTimeString('vi-VN')+')')}
    return true;
  }catch(_){return false}
}
async function tickGate(){if(await tokenSwitching())return;tickSched()}
setTimeout(()=>keepAlive(),60e3);setInterval(()=>keepAlive(),10*60e3);
/* gần hết hạn token (<12 phút): kiểm tra dày hơn (3 phút) để phát hiện sớm việc làm mới token thất bại */
setInterval(()=>{if(lastExpSeen&&lastExpSeen*1000-Date.now()<16*60e3&&lastExpSeen*1000-Date.now()>-10*60e3)keepAlive()},3*60e3);
/* cấu hình từ xa: lấy config.json mới nhất trên GitHub (raw, không bị giới hạn API); áp dụng khi mở lại ứng dụng */
async function syncRemoteCfg(){try{
  const r=await nfetch('https://raw.githubusercontent.com/'+REPO+'/main/config.json?_='+Date.now(),{headers:{'User-Agent':'dp-dangphi'}});if(!r.ok)return;
  const n=await r.json();if(!n||!Array.isArray(n.xa)||!n.xa.length)return;
  if(!n.xa.every(x=>x&&x.id&&x.file&&fs.existsSync(path.join(__dirname,x.file))))return;   /* chỉ nhận nếu bản app này có đủ bộ lấy số liệu */
  const cf=path.join(exeDir,'config.json'),c=JSON.parse(fs.readFileSync(cf,'utf8'));
  const need=n.xa.some(x=>{const y=(c.xa||[]).find(z=>z.id===x.id);return !y||JSON.stringify(y)!==JSON.stringify(x)})||(n.chung!==undefined&&n.chung!==c.chung);
  if(need){fs.writeFileSync(path.join(exeDir,'config.new.json'),JSON.stringify(n));log('Có cấu hình mới trên GitHub — sẽ áp dụng khi mở lại ứng dụng');say('ℹ Có cấu hình mới (địa chỉ/đơn vị). Hãy đóng và mở lại ứng dụng để áp dụng.')}
}catch(_){}}
setTimeout(syncRemoteCfg,25e3);setInterval(syncRemoteCfg,3*3600e3);
/* chạy nền ở khay hệ thống khi đang bật hẹn giờ / tự động */
let tray=null,quitting=false,trayTold=false;app.on('before-quit',()=>{quitting=true});
const showWin=()=>{try{win.show();win.restore();win.focus()}catch(_){}};
let tipText='';function tipSet(t){tipText=String(t||'');try{if(tray)tray.setToolTip(('ĐỒNG BỘ DVC LÀO CAI'+(tipText?'\n'+tipText:' — đang chạy nền (bấm để mở)')).slice(0,127))}catch(_){}}
function setupTray(){if(tray)return;Promise.resolve().then(()=>{const im=require('electron').nativeImage.createFromPath(path.join(__dirname,'build','icon.png'));if(im.isEmpty())throw 0;return im.resize({width:32,height:32})}).catch(()=>app.getFileIcon(process.execPath)).then(img=>{tray=new Tray(img);tipSet(tipText);
  tray.setContextMenu(Menu.buildFromTemplate([{label:'Mở cửa sổ',click:showWin},{label:'Thoát hẳn',click:()=>{quitting=true;app.quit()}}]));tray.on('click',showWin)}).catch(()=>{})}
let fresh03=false; /* true: Đồng bộ 03 bỏ qua bộ nhớ nhánh 60 phút, lấy mới hoàn toàn */
ipcMain.handle('runWait',async(e,{id,month,code,api,fresh})=>{fresh03=!!fresh;try{return await runWaitCore(id,month,code,api)}finally{fresh03=false}});

/* ===== Hẹn giờ tự chạy hằng ngày ===== */
const schedFile=()=>path.join(app.getPath('userData'),'schedule.json');
const readSched=()=>{try{return Object.assign({enabled:false,time:'06:00',ids:[],openAtLogin:false,last:'',everyOn:false,everyMins:60,everyMonth:'cur',everyMonths:[],lastEvery:0,every03On:false,every03Mins:180,every03Month:'cur',every03Months:[],lastEvery03:0,everyHsOn:false,everyHsMins:60,lastEveryHs:0,everyPbOn:false,everyPbMins:180,everyPbMonth:'cur',lastEveryPb:0,everyNoOn:false,everyNoMins:60,everyNoMonths:['all'],lastEveryNo:0},JSON.parse(fs.readFileSync(schedFile(),'utf8')))}catch(e){return{enabled:false,time:'06:00',ids:[],openAtLogin:false,last:'',everyOn:false,everyMins:60,everyMonth:'cur',everyMonths:[],lastEvery:0,every03On:false,every03Mins:180,every03Month:'cur',every03Months:[],lastEvery03:0,everyHsOn:false,everyHsMins:60,lastEveryHs:0,everyPbOn:false,everyPbMins:180,everyPbMonth:'cur',lastEveryPb:0,everyNoOn:false,everyNoMins:60,everyNoMonths:['all'],lastEveryNo:0}}};
const writeSched=o=>fs.writeFileSync(schedFile(),JSON.stringify(o));
let blockId=null,schedBusy=false,busy03=false,busyPb=false,busyHs=false,busyS02=false;
const anyBusy=()=>schedBusy||busy03||busyPb||busyHs||busyS02;
/* 1.1.184: 03 thủ tục và Theo dõi phân bổ tự động chạy trong luồng ẩn riêng, song song với nhau và với lượt lấy đảng phí các xã */
async function runAutoPar(id,label,month){
  const x=cfg.xa.find(v=>v.id===id);let w=null,res;
  if(!month){const nw=new Date();month=nw.getFullYear()+'-'+(nw.getMonth()+1)}
  if(batchStop&&!schedBusy&&!((id!=='dong03'&&busy03)||(id!=='phanbo'&&busyPb)||(id!=='hscx'&&busyHs)||(id!=='s02'&&busyS02)))batchStop=false; /* cờ Dừng còn sót từ lần bấm trước */
  try{
    w=await openWorker();
    if(!w){res='✕ không mở được luồng (chưa đăng nhập gqtthc?)';recRes(id,{err:'không mở được luồng (chưa đăng nhập gqtthc?)'})}
    else{const r=await runWaitCore(id,month,null,null,w.webContents,true);res=r.err?('✕ '+r.err):r.result==='done'?'✅ xong':(r.result==='fail'?('✕ '+String(r.msg||'').slice(0,160)):(r.need?'⚠ chưa có mã':String(r.result||'?')))}
  }catch(e){res='✕ '+(e&&e.message||e)}
  finally{if(w){try{w.destroy()}catch(_){}}}
  /* nút Dừng đặt cờ chung batchStop: khi luồng ẩn này kết thúc mà không còn lượt nào khác chạy thì hạ cờ, kẻo lượt tự động sau bị dừng ngay */
  setTimeout(()=>{const o=(id==='dong03'?0:busy03?1:0)+(id==='phanbo'?0:busyPb?1:0)+(id==='hscx'?0:busyHs?1:0)+(id==='s02'?0:busyS02?1:0);if(!schedBusy&&!o)batchStop=false},0);
  const t=label+' ('+(x?x.label:id)+') '+res;log(t);
  try{const dd=new Date(),q=n=>String(n).padStart(2,'0');tipSet(label+' xong '+q(dd.getHours())+':'+q(dd.getMinutes())+' · '+res)}catch(_){}
  try{trackAutoFails([res.startsWith('✅')?'✅ '+(x?x.label:id):res+' '+(x?x.label:id)])}catch(_){}
}
function applySched(){const s=readSched();
  const keepOn=readKeep().on;
  if((keepOn||s.enabled||s.everyOn||s.every03On||s.everyPbOn||s.everyHsOn||s.everyNoOn)&&blockId===null)blockId=powerSaveBlocker.start('prevent-app-suspension');
  if(!keepOn&&!s.enabled&&!s.everyOn&&!s.every03On&&!s.everyPbOn&&!s.everyHsOn&&!s.everyNoOn&&blockId!==null){powerSaveBlocker.stop(blockId);blockId=null}
  try{app.setLoginItemSettings({openAtLogin:!!s.openAtLogin})}catch(e){}}
const say=t=>{try{win.webContents.send('status',t)}catch(e){}tipSet(String(t).replace(/\s+/g,' '))};
const logFile=()=>path.join(app.getPath('userData'),'lich-chay.log');
const log=t=>{try{fs.appendFileSync(logFile(),new Date().toLocaleString('vi-VN')+'  '+t+'\n')}catch(e){}};
/* Không để lỗi bất ngờ ở tiến trình chính làm hiện hộp thoại lỗi / treo ứng dụng: ghi nhật ký rồi chạy tiếp */
process.on('uncaughtException',e=>{log('Lỗi chưa bắt (đã bỏ qua): '+((e&&e.stack)||e))});
process.on('unhandledRejection',e=>{log('Promise bị từ chối (đã bỏ qua): '+((e&&e.stack)||e))});
/* ===== Chỉ lấy báo cáo nặng khi số liệu thay đổi (lượt tự động) =====
   API sổ S02 trả rất nhanh (~1s/xã). Lấy 'dấu vân tay' (số chi bộ, tổng đảng viên, tiền thu trong kỳ + lũy kế);
   xã nào không đổi và lần lấy đầy đủ cách chưa quá FULL_EVERY_MIN phút thì bỏ qua lượt này. */
const FULL_EVERY_MIN=60;
const fpFile=()=>path.join(app.getPath('userData'),'fingerprint.json');
const readFp=()=>{try{return JSON.parse(fs.readFileSync(fpFile(),'utf8'))}catch(e){return{}}};
const writeFp=o=>{try{fs.writeFileSync(fpFile(),JSON.stringify(o))}catch(e){}};
async function s02Fingerprints(ids,month){const fm=/^(\d{4})-(\d{1,2})$/.exec(month||''),fd=fm?new Date(+fm[1],+fm[2]-1,1):new Date();
  const targets=ids.map(id=>{const x=cfg.xa.find(v=>v.id===id);const a=x&&x.arg&&typeof x.arg==='object'?x.arg:null;const oid=a?(a.cid||a.pid):null;return oid?{id,oid}:null}).filter(Boolean);
  if(!targets.length)return{};
  const js="(async(T)=>{const tk=localStorage.getItem('token');if(!tk)return{};const d=new Date("+fd.getFullYear()+","+fd.getMonth()+",1),yy=d.getFullYear(),mm=String(d.getMonth()+1).padStart(2,'0'),last=new Date(yy,d.getMonth()+1,0).getDate();const ks='01/'+mm+'/'+yy,ke=last+'/'+mm+'/'+yy;const H={Authorization:'Bearer '+tk,'Content-Type':'application/json',Accept:'application/json'};const out={};for(const t of T){try{const ac=new AbortController(),to=setTimeout(()=>ac.abort(),20000);const r=await fetch('https://gateway-gqtthc.dcs.vn/report/s02/danh-sach',{method:'POST',headers:H,body:JSON.stringify({page:1,size:500,donViId:t.oid,fromDate:ks,toDate:ke}),signal:ac.signal});clearTimeout(to);if(!r.ok)continue;const j=await r.json();const D=j&&j.data;if(!Array.isArray(D)||!D.length)continue;let dv=0,k=0,l=0;D.forEach(z=>{dv+=+z.tongSoDangVien||0;const c=z.dangPhiDaThuCacChiBo||{};k+=+c.kyBaoCao||0;l+=+c.luyKe||0});out[t.id]=D.length+'|'+dv+'|'+k+'|'+l+'|'+mm+yy}catch(e){}}return out})("+JSON.stringify(targets)+")";
  try{return await view.webContents.executeJavaScript(js)||{}}catch(e){return{}}
}
/* Lượt tự động chạy 5–30 phút/lần: không báo mỗi lượt; chỉ báo khi một xã lỗi liên tiếp (lần 2, rồi mỗi 12 lượt) và khi phục hồi */
const failStreak={};
function trackAutoFails(res){try{
  const nm=s=>s.replace(/^\S+\s+/,'').replace(/(:| \().*$/,'').trim();
  const bad=res.filter(s=>/^[✕⚠]/.test(s)).map(nm),ok=res.filter(s=>s.startsWith('✅')).map(nm),warn=[],rec=[];
  bad.forEach(n=>{failStreak[n]=(failStreak[n]||0)+1;if(failStreak[n]===2||failStreak[n]%12===0)warn.push(n+' ('+failStreak[n]+' lượt)')});
  ok.forEach(n=>{if((failStreak[n]||0)>=2)rec.push(n);delete failStreak[n]});
  if(warn.length){notify('Đồng bộ lỗi liên tiếp',warn.join(', ').slice(0,200));hookPost('⚠ Đồng bộ lỗi liên tiếp: '+warn.join(', '));log('Cảnh báo lỗi liên tiếp: '+warn.join(', '))}
  if(rec.length){notify('Đồng bộ đã phục hồi',rec.join(', ').slice(0,200));log('Đã phục hồi: '+rec.join(', '))}
}catch(_){}}
async function runBatchMain(ids,label,opts){
  const seq=stopSeq,stopped=()=>stopSeq!==seq;
  const quit=()=>{const t=label+': đã dừng theo yêu cầu';say('■ '+t);log(t);if(/^🔁/.test(label))recAutoDp(false,'đã dừng',true);return false};
  ids=[...ids].sort((a,b)=>(a==='tthc')-(b==='tthc')); /* xã chậm/hay lỗi (cấp tỉnh) chạy sau cùng */
  const now=new Date(),month=(opts&&opts.month)||(now.getFullYear()+'-'+(now.getMonth()+1));const res=[];
  /* lượt tự động / theo giờ hẹn chạy ở cửa sổ ẩn, không đụng khung gqtthc người dùng đang thao tác */
  const bg=/^(🔁|⏰)/.test(label);
  /* tải lại khung gqtthc để làm mới phiên: luôn với lượt bấm tay; lượt chạy ẩn chỉ khi khung không còn ở gqtthc (trang lỗi…) hoặc token đã quá hạn, và không phải đang ở trang đăng nhập VNeID */
  let reload=true;
  if(bg){try{const u=view.webContents.getURL(),o=u?new URL(u).origin:'';
    if(o===VNEID_ORIGIN)reload=false;
    else if(o==='https://gqtthc.dcs.vn'){const exp=await view.webContents.executeJavaScript(EXPJS);reload=!!exp&&exp*1000<=Date.now()}}catch(_){}}
  if(reload){try{await new Promise(r=>{view.webContents.once('did-finish-load',r);view.webContents.loadURL(cfg.home);setTimeout(r,20000)});await new Promise(r=>setTimeout(r,2500))}catch(e){}}
  if(stopped())return quit();
  let tok=false;try{tok=await view.webContents.executeJavaScript("!!localStorage.getItem('token')")}catch(e){}
  if(!tok){const t='⚠ '+label+': chưa đăng nhập gqtthc — hãy đăng nhập lại trong ứng dụng';say(t);log(t);if(/^🔁/.test(label))recAutoDp(false,'chưa đăng nhập gqtthc');notify('ĐỒNG BỘ DVC LÀO CAI — hết phiên đăng nhập','gqtthc đã hết phiên. Hãy mở ứng dụng và đăng nhập lại để lần chạy sau lấy được dữ liệu.');hookPost('⚠ '+t);try{win.show()}catch(_){}return false}
  /* lượt tự động: bỏ qua xã không đổi (S02) */
  let skippedN=0,fpNow={},fpState=null;const fk=id=>month===now.getFullYear()+'-'+(now.getMonth()+1)?id:id+'@'+month; /* nhớ riêng từng tháng */
  if(opts&&opts.smart){
    try{
      fpNow=await s02Fingerprints(ids,month);fpState=readFp();
      const keep=[],skipL=[];
      ids.forEach(id=>{const st=fpState[fk(id)],f=fpNow[id];
        if(f&&st&&st.fp===f&&Date.now()-(st.full||0)<FULL_EVERY_MIN*60e3){const x=cfg.xa.find(v=>v.id===id);skipL.push(x?x.label.replace(/^ĐP\s*/,''):id)}else keep.push(id)});
      skippedN=skipL.length;
      log('Kiểm tra S02 (nhanh): '+(skippedN?('bỏ qua '+skippedN+' xã không đổi ('+skipL.join(', ')+'); '):'')+'lấy đầy đủ '+keep.length+' xã'+(keep.length?': '+keep.join(', '):''));
      ids=keep;
    }catch(e){log('Kiểm tra S02 lỗi, lấy đầy đủ tất cả: '+(e&&e.message||e))}
  }
  if(stopped())return quit();
  batchStop=false;
  const rm=readRM();
  if(rm.mode==='par'&&ids.length>1){
    const out=await runPool(ids,month,rm.conc,(d,t,l)=>say(label+' ('+d+'/'+t+') song song · '+l));
    ids.forEach(id=>{const x=cfg.xa.find(v=>v.id===id);if(x)res.push(fmtRes(x.label,out[id]))});
  }else{
  let w=null;
  try{
  if(bg&&ids.length)w=await openWorker();
  for(let i=0;i<ids.length;i++){
    const id=ids[i],x=cfg.xa.find(v=>v.id===id);if(!x)continue;
    if(stopped()){res.push('■ '+x.label+' dừng');break}
    say(label+' ('+(i+1)+'/'+ids.length+') '+x.label+'…');
    let r;
    if(!bg)r=await runWaitCore(id,month);
    else if(!w)r={err:'không mở được cửa sổ chạy ẩn (chưa đăng nhập gqtthc?)'};
    else{r=await runWaitCore(id,month,null,null,w.webContents,true);
      if(w._light&&!batchStop&&r&&(r.err||(r.result==='fail'&&/Không thấy tiến độ/.test(String(r.msg||''))))&&!(await tokenNear())){lightOff();log('Cửa sổ nhẹ không chạy được ('+id+') → chuyển sang trang đầy đủ và chạy lại đơn vị này');await workerFull(w);r=await runWaitCore(id,month,null,null,w.webContents,true)}}
    if(r.need){res.push('⚠ '+x.label+' (chưa có mã)');continue}
    if(r.err){res.push('✕ '+x.label+': '+r.err);continue}
    if(r.result==='done')res.push('✅ '+x.label);else if(r.result==='stop'){res.push('■ '+x.label+' dừng');break}else if(r.result==='cancel'){res.push('↷ '+x.label+' bị gián đoạn (đã bỏ qua, chạy tiếp xã sau)')}else res.push('✕ '+x.label+': '+String(r.msg||'lỗi').slice(0,60));
  }
  }finally{if(w){try{w.destroy()}catch(_){}}}
  }
  if(fpState){try{ids.forEach(id=>{const x=cfg.xa.find(v=>v.id===id);if(x&&fpNow[id]&&res.includes('✅ '+x.label))fpState[fk(id)]={fp:fpNow[id],full:Date.now()}});writeFp(fpState)}catch(e){}}
  if(skippedN)res.push('⏭ '+skippedN+' xã không đổi');
  const t=label+' xong: '+res.join(' · ');say(t);log(t);
  if(/^🔁/.test(label))recAutoDp(!res.some(s=>/^[✕⚠■↷]/.test(s))&&!stopped(),res.join(' · '),stopped()&&!res.some(s=>/^[✕⚠]/.test(s)));
  { const okN=res.filter(s=>s.startsWith('✅')).length+skippedN,bad=res.filter(s=>!s.startsWith('✅')&&!s.startsWith('⏭'));
    {const dd=new Date(),q=n=>String(n).padStart(2,'0');tipSet(label+' xong '+q(dd.getHours())+':'+q(dd.getMinutes())+' · '+okN+'/'+(res.length-(skippedN?1:0)+skippedN)+' thành công'+(bad.length?' · '+bad.length+' lỗi':''))}
    if(/^🔁/.test(label))trackAutoFails(res);else notify('ĐỒNG BỘ DVC LÀO CAI — '+okN+'/'+(res.length-(skippedN?1:0)+skippedN)+' thành công',bad.length?('Chưa xong: '+bad.join(' · ').slice(0,200)):'Tất cả đơn vị đã đồng bộ.');hookPost(t.slice(0,900)) }
  return true;
}

/* ===== Đối chiếu Sheet từng xã với sổ S02 của gqtthc (chạy tay hoặc sau lượt tự chạy hằng ngày) ===== */
const normName=v=>String(v||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/đ/g,'d').replace(/[^a-z0-9]+/g,' ').trim();
const numVN=v=>{if(typeof v==='number')return Number.isFinite(v)?v:0;const x=parseFloat(String(v==null?'':v).replace(/\./g,'').replace(',','.'));return Number.isFinite(x)?x:0};
async function reconcileS02(label){
  const now=new Date(),mm=now.getMonth()+1,yy=now.getFullYear(),pm=String(mm).padStart(2,'0'),lastD=new Date(yy,mm,0).getDate();
  const targets=cfg.xa.filter(x=>x.arg&&typeof x.arg==='object'&&(x.arg.cid||x.arg.pid)&&epOf(x)).map(x=>({id:x.id,label:x.label.replace(/^ĐP\s*/,''),oid:x.arg.cid||x.arg.pid,ep:epOf(x)}));
  let tok=false;try{tok=await view.webContents.executeJavaScript("!!localStorage.getItem('token')")}catch(_){}
  if(!tok){const t='⚠ '+label+': chưa đăng nhập gqtthc nên chưa đối chiếu được';log(t);return t}
  const js="(async(T,ks,ke)=>{const tk=localStorage.getItem('token');const H={Authorization:'Bearer '+tk,'Content-Type':'application/json',Accept:'application/json'};const out={};for(const t of T){try{const ac=new AbortController(),to=setTimeout(()=>ac.abort(),25000);const r=await fetch('https://gateway-gqtthc.dcs.vn/report/s02/danh-sach',{method:'POST',headers:H,body:JSON.stringify({page:1,size:500,donViId:t.oid,fromDate:ks,toDate:ke}),signal:ac.signal});clearTimeout(to);if(!r.ok){out[t.id]={err:'HTTP '+r.status};continue}const j=await r.json();out[t.id]=(j.data||[]).map(z=>[z.tenToChucDang,+z.tongSoDangVien||0,+((z.dangPhiDaThuCacChiBo||{}).kyBaoCao)||0])}catch(e){out[t.id]={err:String(e&&e.message||e).slice(0,40)}}}return out})("+JSON.stringify(targets.map(t=>({id:t.id,oid:t.oid})))+",'01/"+pm+"/"+yy+"','"+lastD+"/"+pm+"/"+yy+"')";
  let S;try{S=await view.webContents.executeJavaScript(js)||{}}catch(e){const t='⚠ '+label+': lỗi lấy S02 — '+String(e&&e.message||e).slice(0,60);log(t);return t}
  const lines=[];let tot=0,bad=0,err=0;
  for(const t of targets){
    const a=S[t.id];if(!a||a.err){err++;lines.push(t.label+': không lấy được S02'+(a&&a.err?' ('+a.err+')':''));continue}
    let sh;try{sh=await fetchJson(t.ep+'?action=read&tab=Thang'+mm+'&_='+Date.now(),25000)}catch(e){err++;lines.push(t.label+': không đọc được Sheet');continue}
    if(!sh||!sh.ok){err++;lines.push(t.label+': Sheet không có tab Thang'+mm);continue}
    const M=new Map();(sh.rows||[]).forEach(r=>{if(/^\d+$/.test(String(r[0]).trim())&&r[1])M.set(normName(r[1]),[numVN(r[2]),numVN(r[12]),String(r[1])])});
    let n=0,diff=[],missing=0;
    a.forEach(z=>{if(!(z[1]>0||z[2]>0))return;const m=M.get(normName(z[0]));if(!m){missing++;return}n++;if(m[0]!==z[1]||m[1]!==z[2])diff.push(m[2]+': Sheet '+m[0]+' ĐV/'+m[1]+'đ, S02 '+z[1]+' ĐV/'+z[2]+'đ')});
    tot+=n;bad+=diff.length;
    lines.push(t.label+': so '+n+' đơn vị có số S02, lệch '+diff.length+(missing?', thiếu trên Sheet '+missing:'')+(diff.length?' · vd '+diff.slice(0,2).join(' | '):''));
  }
  const head='🔍 '+label+' (tháng '+mm+'/'+yy+'): '+targets.length+' xã, so '+tot+' đơn vị, lệch '+bad+(err?', '+err+' xã không đọc được':'')+'. Lưu ý: S02 chỉ có số của chi bộ đã lập sổ nên có thể lệch nhẹ khi đơn vị chưa lập sổ.';
  log(head);lines.forEach(l=>log('   '+l));
  const txt=head+'\n'+lines.filter(l=>/lệch [1-9]|không/.test(l)).slice(0,10).join('\n');
  if(bad||err)hookPost(txt.slice(0,900));
  return head;
}
ipcMain.handle('reconcile',async()=>reconcileS02('Đối chiếu S02'));
/* Tháng của các dòng tự động: 'all' = tất cả từ 10/2026, 'cur' = tháng hiện tại, hoặc 'yyyy-m' (trong 12 tháng gần nhất). Trả về tháng thật, cũ trước mới sau.
   old: giá trị kiểu cũ (một tháng) của máy chưa lưu lại cài đặt. */
const monSel=a=>{a=[...new Set((Array.isArray(a)?a:[]).filter(v=>v==='all'||v==='cur'||/^\d{4}-\d{1,2}$/.test(v)))].slice(0,14);return a.includes('all')?['all']:a.length?a:['cur']};
function monList(sel,old,now){now=now||new Date();const s=monSel(Array.isArray(sel)&&sel.length?sel:[old||'cur']),cur=now.getFullYear()+'-'+(now.getMonth()+1),out=[];
  for(let i=11;i>=0;i--){const d=new Date(now.getFullYear(),now.getMonth()-i,1),m=d.getFullYear()+'-'+(d.getMonth()+1);if(s[0]==='all'?d>=new Date(2026,9,1):(s.includes(m)||(m===cur&&s.includes('cur'))))out.push(m)}return out}
const mTag=(ms,i)=>ms.length>1?' ['+(i+1)+'/'+ms.length+'] '+ms[i].replace(/^(\d{4})-(\d+)$/,'$2/$1'):'';

/* ===== 💰 Đồng bộ nợ (tự động và bấm tay), chạy ở cửa sổ ẩn, 2 bước:
   Bước 1: ĐP Tỉnh Lào Cai lấy ĐỦ 103 đơn vị của từng tháng đã chọn, để số chung lên trang tthc sớm nhất.
   Bước 2: Apps Script của trang tthc luôn thay dòng các xã có trang riêng bằng số trong Sheet xã, nên xã nào có số trên gqtthc khác lần lấy trước
   thì mới chạy lại nút ĐP của xã đó, rồi lấy lại toàn tỉnh tháng ấy. Xã không đổi thì bỏ qua. ===== */
let noWait=false;
const noSel=a=>{a=[...new Set((Array.isArray(a)?a:[]).filter(v=>v==='all'||v==='cur'||/^\d{4}-\d{1,2}$/.test(v)))].slice(0,14);return !a.length||a.includes('all')?['all']:a};
/* danh sách tháng thật, cũ trước mới sau; từ 10/2026 và trong 12 tháng gần nhất (bằng danh sách tháng của nút ĐP) */
const noMonths=(sel,now)=>monList(noSel(sel),'',now).filter(m=>{const a=m.split('-');return a[0]*12+ +a[1]>=2026*12+10});
/* Số của từng xã trong bảng theo dõi đảng phí toàn tỉnh của gqtthc (một lệnh gọi mỗi tháng): {id: 'tổng ĐV|miễn|đã nộp|chưa nộp|khai|nộp'}. Lỗi thì trả {} → coi như mọi xã đều cần chạy. */
async function noPrint(ids,month){
  const [y,m]=month.split('-').map(Number),mm=String(m).padStart(2,'0'),body={kyNopStart:'01/'+mm+'/'+y,kyNopEnd:new Date(y,m,0).getDate()+'/'+mm+'/'+y,parentId:2122408,hasChildren:true,page:1,size:500};
  const js="(async()=>{const tk=localStorage.getItem('token');if(!tk)return[];const ac=new AbortController(),to=setTimeout(()=>ac.abort(),90000);try{const r=await fetch('https://gateway-gqtthc.dcs.vn/report/dashboard/danh-sach-theo-doi-dang-phi',{method:'POST',signal:ac.signal,headers:{Authorization:'Bearer '+tk,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify("+JSON.stringify(body)+")});if(!r.ok)return[];const j=await r.json();return(j.data||[]).map(x=>[x.tenDonVi,[x.tongSoLuongDangVien,x.soLuongDangVienMienGiam,x.tongSoHoSoDaDuyetDaNop,x.tongSoHoSoDaDuyetChuaNop,x.tongSoTienDaKhaiBao,x.tongSoTienDaNop].join('|')])}catch(e){return[]}finally{clearTimeout(to)}})()";
  let L=[];try{L=await view.webContents.executeJavaScript(js)||[]}catch(_){}
  const M=new Map(L.map(a=>[normName(a[0]),a[1]])),out={};
  ids.forEach(id=>{const x=cfg.xa.find(v=>v.id===id),n=normName(String(x&&x.label||'').replace(/^ĐP\s*/,''));const v=M.get('dang bo xa '+n)||M.get('dang bo phuong '+n);if(v)out[id]=v});
  return out;
}
let noTick=null;
async function runNo(months,label){
  /* đồng hồ: mỗi giây gửi lại dòng trạng thái kèm tổng thời gian đã chạy */
  let cur='';const T=Date.now(),dur=()=>{const n=Math.floor((Date.now()-T)/1000);return(n>=60?Math.floor(n/60)+' phút ':'')+n%60+' giây'};
  const live=()=>{try{win.webContents.send('nolive',{t:cur,d:dur()})}catch(_){}};
  clearInterval(noTick);noTick=setInterval(live,1000);
  try{return await runNoCore(months,label,t=>{cur=t;live();tipSet(t)},dur)}
  finally{clearInterval(noTick);noTick=null;try{win.webContents.send('nolive',null)}catch(_){}}
}
async function runNoCore(months,label,say1,dur){
  const seq=stopSeq,stopped=()=>stopSeq!==seq,nm=m=>m.replace(/^(\d+)-(\d+)$/,'$2/$1'),okM=[],bad=[];
  const fin=(r,t)=>{try{win.webContents.send('nolive',null)}catch(_){}clearInterval(noTick);recRes('nodp',r);say(t);log(t);tipSet(t);return t};
  if(!months.length)return fin({err:'chưa chọn tháng'},'⚠ '+label+': chưa chọn tháng');
  let tok=false;try{tok=await view.webContents.executeJavaScript("!!localStorage.getItem('token')")}catch(_){}
  if(!tok)return fin({err:'chưa đăng nhập gqtthc'},'⚠ '+label+': chưa đăng nhập gqtthc — hãy đăng nhập lại trong ứng dụng');
  const xa=cfg.xa.filter(x=>!x.own&&!x.extra&&x.id!=='tthc').map(x=>x.id),lab=id=>((cfg.xa.find(v=>v.id===id)||{}).label||id).replace(/^ĐP\s*/,'');
  const why=r=>String(r&&(r.err||r.msg||(r.need&&'chưa có mã đồng bộ'))||'không có kết quả').slice(0,60);
  const seqRun=async(ids,mo,note)=>{const out={};let w=null;try{w=await openWorker();
      for(const id of ids){if(stopped())break;note(lab(id));
        if(!w){out[id]={err:'không mở được cửa sổ chạy ẩn'};continue}
        let r=await runWaitCore(id,mo,null,null,w.webContents,true).catch(e=>({err:String(e&&e.message||e)}));
        if(w._light&&!stopped()&&r&&(r.err||(r.result==='fail'&&/Không thấy tiến độ/.test(String(r.msg||''))))&&!(await tokenNear())){lightOff();await workerFull(w);r=await runWaitCore(id,mo,null,null,w.webContents,true).catch(e=>({err:String(e&&e.message||e)}))}
        out[id]=r}
    }finally{if(w){try{w.destroy()}catch(_){}}}return out};
  const n=months.length,tinh=async(mo,head)=>{ /* toàn tỉnh 103 đơn vị; lỗi thì thử lại đúng 1 lần */
    try{win.webContents.send('parunit',{reset:true,list:[{id:'tthc',label:'Toàn tỉnh 103 đơn vị · tháng '+nm(mo)}]})}catch(_){}
    const chip=(st,m)=>{try{win.webContents.send('parunit',{id:'tthc',label:'Toàn tỉnh 103 đơn vị · tháng '+nm(mo),s:st,t:hms(),m:String(m||'').slice(0,80)})}catch(_){}};
    chip('run');let r=(await seqRun(['tthc'],mo,()=>say1(head+' · toàn tỉnh 103 đơn vị'))).tthc;
    if(!stopped()&&(!r||(r.result!=='done'&&!r.need)))r=(await seqRun(['tthc'],mo,()=>say1(head+' · toàn tỉnh 103 đơn vị (thử lại)'))).tthc;
    const ok=!!r&&r.result==='done';chip(ok?'ok':stopped()?'stop':'bad',ok?'':why(r));return ok?null:why(r)};
  const err={};
  for(let i=0;i<n&&!stopped();i++){ /* Bước 1 */
    const e=await tinh(months[i],label+' · Bước 1/2 ['+(i+1)+'/'+n+'] tháng '+nm(months[i]));if(stopped())break;
    if(e)err[months[i]]=e;else{okM.push(nm(months[i]));log(label+': tháng '+nm(months[i])+' đã lấy toàn tỉnh 103 đơn vị ('+dur()+')')}
  }
  let xaN=0,skipN=0;
  for(let i=0;i<n&&!stopped()&&xa.length;i++){ /* Bước 2 */
    const mo=months[i],head=label+' · Bước 2/2 ['+(i+1)+'/'+n+'] tháng '+nm(mo),rm=readRM(),key=id=>'no:'+id+'@'+mo;
    say1(head+' · kiểm tra xã nào có số thay đổi');
    const fp=await noPrint(xa,mo),old=readFp();if(stopped())break;
    const need=xa.filter(id=>{const o=old[key(id)];return!(fp[id]&&o&&o.fp===fp[id]&&Date.now()-(o.full||0)<24*3600e3)});
    skipN+=xa.length-need.length;if(!need.length)continue;
    const xaRun=async ids=>rm.mode==='par'&&ids.length>1?runPool(ids,mo,rm.conc,(d,t,l)=>say1(head+' · xã có trang riêng ('+d+'/'+t+') '+l)):seqRun(ids,mo,l=>say1(head+' · '+l));
    batchStop=false;
    const out=await xaRun(need);if(stopped())break;
    let f=need.filter(id=>!out[id]||out[id].result!=='done');const re=f.filter(id=>!(out[id]&&out[id].need));
    if(re.length){Object.assign(out,await xaRun(re));if(stopped())break;f=need.filter(id=>!out[id]||out[id].result!=='done')} /* lỗi thì thử lại đúng 1 lần */
    if(f.length)bad.push('tháng '+nm(mo)+': '+f.map(id=>lab(id)+' ('+why(out[id])+')').join(', '));
    const done=need.filter(id=>!f.includes(id));xaN+=done.length;if(!done.length)continue;
    const e=await tinh(mo,head+' · cập nhật lại');if(stopped())break;
    if(e){err[mo]=e;continue}
    delete err[mo];if(!okM.includes(nm(mo)))okM.push(nm(mo));
    const sv=readFp();done.forEach(id=>{if(fp[id])sv[key(id)]={fp:fp[id],full:Date.now()}});writeFp(sv);
  }
  Object.keys(err).forEach(m=>bad.push('tháng '+nm(m)+': toàn tỉnh ('+err[m]+')'));
  const st=stopped(),t=(bad.length?'⚠ ':st?'■ ':'✅ ')+label.replace(/^💰\s*/,'')+(st?' đã dừng':' xong')+': 103 đơn vị × '+okM.length+'/'+n+' tháng'+(okM.length?' ('+okM.join(', ')+')':'')+(xaN||skipN?' · xã có trang riêng: lấy lại '+xaN+', không đổi '+skipN:'')+(bad.length?' · lỗi '+bad.join('; '):'')+' · tổng '+dur();
  return fin(st?{result:'stop'}:bad.length?{result:'fail',msg:bad.join('; ')}:{result:'done',msg:okM.join(', ')},t);
}
/* Nút 💰 Đồng bộ nợ: chờ lượt lấy đảng phí tự động đang chạy (nếu có) xong rồi chạy ngay */
ipcMain.handle('no:run',async(e,sel)=>{
  if(noWait)return'⚠ Đồng bộ nợ đang chờ tới lượt';
  const seq=stopSeq,w0=Date.now();noWait=true;
  try{while(schedBusy){if(stopSeq!==seq)return'■ Đã huỷ Đồng bộ nợ';try{win.webContents.send('nolive',{t:'💰 Đồng bộ nợ: chờ lượt tự động đang chạy xong rồi chạy ngay',d:Math.floor((Date.now()-w0)/1000)+' giây'})}catch(_){}await new Promise(r=>setTimeout(r,1000))}
    if(stopSeq!==seq)return'■ Đã huỷ Đồng bộ nợ';schedBusy=true}finally{noWait=false;try{win.webContents.send('nolive',null)}catch(_){}}
  try{const s=readSched();s.lastEveryNo=Date.now();writeSched(s);return await runNo(noMonths(sel),'💰 Đồng bộ nợ')}finally{schedBusy=false}
});
function tickSched(){
  const s=readSched();
  /* tự động Đồng bộ 03 thủ tục (tháng hiện tại): cứ mỗi N phút */
  if(s.every03On&&!busy03&&Date.now()-(s.lastEvery03||0)>=Math.max(10,+s.every03Mins||180)*60000){
    s.lastEvery03=Date.now();writeSched(s);busy03=true;
    const ms=monList(s.every03Months,s.every03Month),sq=stopSeq;(async()=>{for(let i=0;i<ms.length;i++){if(stopSeq!==sq)break;await runAutoPar('dong03','🔁 Tự động 03'+mTag(ms,i),ms[i])}})().catch(()=>{}).finally(()=>{busy03=false})}
  /* tự động Theo dõi phân bổ đảng phí (tháng hiện tại): cứ mỗi N phút */
  if(s.everyPbOn&&!busyPb&&Date.now()-(s.lastEveryPb||0)>=Math.max(10,+s.everyPbMins||180)*60000){
    s.lastEveryPb=Date.now();writeSched(s);busyPb=true;
    /* 1.1.222: chạy lần lượt từng tháng đã tích (không song song); bấm Dừng thì bỏ các tháng còn lại */
    const pbMs=monList(s.everyPbMonths,s.everyPbMonth),sq0=stopSeq;
    (async()=>{for(let i=0;i<pbMs.length;i++){if(stopSeq!==sq0)break;await runAutoPar('phanbo','🔁 Tự động phân bổ'+mTag(pbMs,i),pbMs[i])}})().catch(()=>{}).finally(()=>{busyPb=false})}
  /* tự động Hồ sơ chờ xử lý: cứ mỗi N phút (không phụ thuộc tháng) */
  if(s.everyHsOn&&!busyHs&&Date.now()-(s.lastEveryHs||0)>=Math.max(10,+s.everyHsMins||60)*60000){
    s.lastEveryHs=Date.now();writeSched(s);busyHs=true;
    runAutoPar('hscx','🔁 Tự động hồ sơ chờ xử lý',null).catch(()=>{}).finally(()=>{busyHs=false})}
  /* Sổ S05: mỗi ngày 1 lần (20 giờ sau lần thành công), chỉ khi đã đăng nhập gqtthc và đã có mật khẩu; lỗi thì 2 giờ sau thử lại */
  if(!busyS02&&Date.now()-(s.lastS02Ok||0)>=20*3600e3&&Date.now()-(s.lastS02Try||0)>=2*3600e3&&xaList().some(x=>x.id==='s02')){
    const c=readCodes();
    if(c.s02||(c.s02===undefined&&(c.phanbo||c.tthc))){
      busyS02=true;
      (async()=>{let tok=false;try{tok=await view.webContents.executeJavaScript("!!localStorage.getItem('token')")}catch(_){}
        if(!tok)return;const sc=readSched();sc.lastS02Try=Date.now();writeSched(sc);s.lastS02Try=sc.lastS02Try;
        const seq=stopSeq;
        try{await runAutoPar('b02','🗓 Biểu B02 hằng ngày',null)}catch(_){}
        if(stopSeq!==seq){log('Sổ S05 hằng ngày: bỏ qua vì đã bấm Dừng');return}
        await runAutoPar('s02','🗓 Sổ S05 hằng ngày',null)})().catch(()=>{}).finally(()=>{busyS02=false})}}
  /* tự động Đồng bộ nợ: dùng chung khoá schedBusy với lượt lấy đảng phí nên hai lượt không chạy chồng nhau; đặt TRƯỚC lượt đảng phí để lượt 5 phút/lần không chiếm chỗ mãi */
  if(s.everyNoOn&&!schedBusy&&!noWait&&Date.now()-lastActive>180000&&Date.now()-(s.lastEveryNo||0)>=Math.max(15,+s.everyNoMins||60)*60000){
    s.lastEveryNo=Date.now();writeSched(s);schedBusy=true;
    runNo(noMonths(s.everyNoMonths),'🔁 Tự động đồng bộ nợ').then(t=>{if(/chưa đăng nhập/.test(t)){const z=readSched();z.lastEveryNo=Date.now()-Math.max(0,(Math.max(15,+z.everyNoMins||60)-5)*60000);writeSched(z)}}).catch(e=>log('Đồng bộ nợ lỗi: '+(e&&e.message||e))).finally(()=>{schedBusy=false});return}
  if(noWait)return; /* đang có người bấm 💰 Đồng bộ nợ chờ tới lượt */
  /* tự động lấy dữ liệu định kỳ: cứ mỗi N phút chạy các xã đã tích */
  if(s.everyOn&&!schedBusy&&s.ids.length&&Date.now()-lastActive>180000&&Date.now()-(s.lastEvery||0)>=Math.max(5,+s.everyMins||60)*60000){
    s.lastEvery=Date.now();writeSched(s);schedBusy=true;
    /* tháng mới nhất trước để số tháng hiện tại lên sớm; bấm Dừng hoặc mất phiên thì bỏ các tháng còn lại */
    const ms=monList(s.everyMonths,s.everyMonth).reverse(),sq=stopSeq;
    (async()=>{for(let i=0;i<ms.length;i++){if(stopSeq!==sq)break;if(await runBatchMain(s.ids,'🔁 Tự động'+mTag(ms,i),{smart:true,month:ms[i]})===false)break}})().catch(e=>log('Tự động lấy đảng phí lỗi: '+(e&&e.message||e))).finally(()=>{schedBusy=false});return}
  if(!s.enabled||schedBusy||!s.ids.length)return;
  const now=new Date(),today=now.getFullYear()+'-'+(now.getMonth()+1)+'-'+now.getDate();
  const [h,mi]=s.time.split(':').map(Number);const due=new Date(now.getFullYear(),now.getMonth(),now.getDate(),h,mi);
  if(s.last===today||now<due||now-due>3*3600*1000)return; /* chỉ chạy trong 3 giờ sau giờ hẹn */
  schedBusy=true;s.last=today;writeSched(s);
  runBatchMain(s.ids,'⏰ Tự chạy').then(()=>reconcileS02('Đối chiếu sau lượt tự chạy')).catch(()=>{}).finally(()=>{schedBusy=false});
}
ipcMain.handle('sched:get',()=>readSched());
ipcMain.handle('sched:set',(e,o)=>{const old=readSched();const s=Object.assign({},old,{enabled:!!o.enabled,time:/^\d\d:\d\d$/.test(o.time)?o.time:'06:00',ids:Array.isArray(o.ids)?o.ids:[],openAtLogin:!!o.openAtLogin,everyOn:!!o.everyOn,everyMins:Math.min(1440,Math.max(5,parseInt(o.everyMins)||60)),everyMonth:'cur',everyMonths:monSel(o.everyMonths),every03On:!!o.every03On,every03Mins:Math.min(1440,Math.max(10,parseInt(o.every03Mins)||180)),every03Month:'cur',every03Months:monSel(o.every03Months),everyHsOn:!!o.everyHsOn,everyHsMins:Math.min(1440,Math.max(10,parseInt(o.everyHsMins)||60)),everyPbOn:!!o.everyPbOn,everyPbMins:Math.min(1440,Math.max(10,parseInt(o.everyPbMins)||180)),everyPbMonth:'cur',everyPbMonths:monSel(o.everyPbMonths),everyNoOn:!!o.everyNoOn,everyNoMins:Math.min(1440,Math.max(15,parseInt(o.everyNoMins)||60)),everyNoMonths:noSel(o.everyNoMonths)});if(!old.everyNoOn&&s.everyNoOn)s.lastEveryNo=0;if(!old.everyPbOn&&s.everyPbOn)s.lastEveryPb=0;if(!old.everyHsOn&&s.everyHsOn)s.lastEveryHs=0;if(!old.every03On&&s.every03On)s.lastEvery03=0;if(!old.everyOn&&s.everyOn)s.lastEvery=0;if((!old.enabled&&s.enabled)||old.time!==s.time)s.last='';writeSched(s);applySched();return s});
ipcMain.handle('sched:runnow',async()=>{const s=readSched();if(schedBusy||!s.ids.length)return false;schedBusy=true;try{await runBatchMain(s.ids,'⏰ Chạy thử')}finally{schedBusy=false}return true});
ipcMain.handle('log:add',(e,t)=>{log(String(t).slice(0,600));return true});
ipcMain.handle('sched:openlog',async()=>{const f=logFile();try{if(!fs.existsSync(f))fs.writeFileSync(f,'Nhật ký chạy ĐP (chưa có lần chạy nào)\n')}catch(err){}return await shell.openPath(f)||f});
ipcMain.handle('sched:log',()=>{try{return fs.readFileSync(logFile(),'utf8').split('\n').slice(-12).join('\n')}catch(e){return''}});
const REPO='laocai-cds/dp-app';
let latest=null;
let lastWhy='';
async function checkUpdate(){
  try{let j=null;
    /* 1) latest.json (tệp phát hành, không qua GitHub API nên không bị 403) */
    try{const rl=await nfetch('https://github.com/'+REPO+'/releases/latest/download/latest.json',{headers:{'User-Agent':'dp-dangphi'}});
      if(rl.ok){const lj=await rl.json();if(lj&&/^\d+\.\d+\.\d+$/.test(String(lj.ver||''))){
        const tag='v'+lj.ver,base='https://github.com/'+REPO+'/releases/download/'+tag+'/',ev=process.versions.electron;
        const names=['DP-DangPhi-win32-x64.zip','app-electron-'+ev+'.asar.bin','dp-config.json'];
        const ok=await Promise.all(names.map(async n=>{try{return (await nfetch(base+n,{method:'HEAD',headers:{'User-Agent':'dp-dangphi'}})).ok}catch(_){return false}}));
        j={tag_name:tag,html_url:'https://github.com/'+REPO+'/releases/tag/'+tag,assets:names.filter((n,i)=>ok[i]).map(n=>({name:n,browser_download_url:base+n}))};lastWhy=''}}}catch(_){}
    if(!j)try{const r=await nfetch('https://api.github.com/repos/'+REPO+'/releases/latest',{headers:{'User-Agent':'dp-dangphi'}});if(r.ok)j=await r.json();else lastWhy='GitHub API trả mã '+r.status}catch(e){lastWhy=String(e&&e.message||e).slice(0,50)}
    if(!j){/* API bị giới hạn (403/429) → dùng trang releases/latest (không bị giới hạn) */
      let tag='';
      for(const u of ['https://github.com/'+REPO+'/releases.atom','https://github.com/'+REPO+'/releases/latest']){
        try{const r2=await nfetch(u,{headers:{'User-Agent':'dp-dangphi'}});const fin=/\/releases\/tag\/(v[\d.]+)/.exec(r2.url||'');if(fin){tag=fin[1];break}
          const tx=await r2.text();const all=[...tx.matchAll(/\/releases\/tag\/(v\d+\.\d+\.\d+)/g)].map(z=>z[1]);
          if(all.length){all.sort((p,q)=>{const x=p.slice(1).split('.').map(Number),y=q.slice(1).split('.').map(Number);for(let i=0;i<3;i++)if(x[i]!==y[i])return y[i]-x[i];return 0});tag=all[0];break}
        }catch(e2){lastWhy=String(e2&&e2.message||e2).slice(0,50)}
      }
      const mm=tag?[0,tag]:null;if(!mm){try{win.webContents.send('latestver','')}catch(_){}return 'err'}
      const base='https://github.com/'+REPO+'/releases/download/'+mm[1]+'/',ev=process.versions.electron;
      const ex=async n=>{try{const h=await nfetch(base+n,{method:'HEAD',headers:{'User-Agent':'dp-dangphi'}});return h.ok}catch(_){return false}};
      const names=['DP-DangPhi-win32-x64.zip','app-electron-'+ev+'.asar.bin','dp-config.json'],ok=await Promise.all(names.map(ex));
      j={tag_name:mm[1],html_url:'https://github.com/'+REPO+'/releases/tag/'+mm[1],assets:names.filter((n,i)=>ok[i]).map(n=>({name:n,browser_download_url:base+n}))};lastWhy='';
    }
const nv=String(j.tag_name||'').replace(/^v/,''),cv=app.getVersion();try{win.webContents.send('latestver',nv)}catch(_){}
    const cmp=(a,b)=>{const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++){if((x[i]||0)!==(y[i]||0))return(x[i]||0)>(y[i]||0)?1:-1}return 0};
    const as=(j.assets||[]).find(a=>/DP-DangPhi-win32-x64\.zip$/i.test(a.name));
    const lt=(j.assets||[]).find(a=>{const k=/^app-electron-([\d.]+)\.asar\.bin$/.exec(a.name);return k&&k[1]===process.versions.electron});
    const cf=(j.assets||[]).find(a=>a.name==='dp-config.json');
    if(nv&&cmp(nv,cv)>0){latest={ver:nv,url:j.html_url,asset:as&&as.browser_download_url||'',light:lt&&lt.browser_download_url||'',cfg:cf&&cf.browser_download_url||''};win.webContents.send('update',latest);prefetch();maybeAuto();return 'new'}
    lastWhy='';return 'same'}catch(e){lastWhy=String(e&&e.message||e).slice(0,50);try{win.webContents.send('latestver','')}catch(_){}return 'err'}
}
const updFile=()=>path.join(app.getPath('userData'),'update.json');
const readUpd=()=>{try{return Object.assign({auto:true,mins:15},JSON.parse(fs.readFileSync(updFile(),'utf8')))}catch(e){return{auto:true,mins:15}}};
let updTimer=null;
function armUpd(){if(updTimer)clearInterval(updTimer);const u=readUpd();const mins=Math.min(1440,Math.max(5,+u.mins||30));updTimer=setInterval(checkUpdate,mins*60*1000)}
async function maybeAuto(){const u=readUpd();if(!u.auto||!latest)return;
  if(anyBusy()||Date.now()-lastActive<180000){log('Có bản '+latest.ver+' nhưng đang chạy lấy số liệu — hoãn cập nhật tự động');return}
  log('Tự động cập nhật lên bản '+latest.ver);say('🔄 Tự động cập nhật lên bản '+latest.ver+'…');const r=await installUpdate();if(r&&r.err){log('Tự cập nhật lỗi: '+r.err);say('✕ Tự cập nhật lỗi: '+r.err)}}
ipcMain.handle('upd:get',()=>readUpd());
ipcMain.handle('upd:set',(e,o)=>{const u={auto:!!o.auto,mins:Math.min(1440,Math.max(5,parseInt(o.mins)||30))};fs.writeFileSync(updFile(),JSON.stringify(u));armUpd();if(u.auto)checkUpdate();return u});
ipcMain.handle('update:check',async()=>{const r=await checkUpdate();return {r,cur:app.getVersion(),why:lastWhy}});
async function dl(url,file,label,silent){
  const r=await sfetch(url,{headers:{'User-Agent':'dp-dangphi'}});if(!r.ok)throw new Error('Không tải được ('+r.status+')');
  const total=+r.headers.get('content-length')||0;let got=0,last=0;const out=fs.createWriteStream(file);let werr=null;out.on('error',e=>{werr=e});
  const rd=r.body.getReader();for(;;){const {done,value}=await rd.read();if(done)break;out.write(Buffer.from(value));got+=value.length;if(total&&Date.now()-last>800){last=Date.now();try{win.webContents.send('updprog',Math.round(got*100/total))}catch(_){}if(!silent)say(label+': '+Math.round(got*100/total)+'% ('+(got/1048576).toFixed(1)+'/'+(total/1048576).toFixed(1)+' MB)')}}
  await new Promise(z=>out.end(z));if(werr)throw werr;try{win.webContents.send('updprog',100)}catch(_){}return got;
}
let pre={ver:'',file:'',cfg:'',done:false,busy:null};
const PRE_CFG=()=>path.join(os.tmpdir(),'dp-config-new.json');
async function prefetch(){
  if(!latest||!app.isPackaged||process.platform!=='win32'||(!latest.asset&&!latest.light))return;
  if(pre.ver===latest.ver&&(pre.busy||pre.done))return;
  const L=latest,light=!!L.light;pre={ver:L.ver,file:'',cfg:'',done:false,busy:null};const mine=pre;
  mine.busy=(async()=>{try{
    const f=path.join(os.tmpdir(),light?'dp-app-new.bin':'dp-update.zip');
    const n=await dl(light?L.light:L.asset,f,'',true);
    if(n<(light?20000:5e6))throw new Error('file tải về quá nhỏ ('+n+' byte)');
    if(light&&L.cfg){try{await dl(L.cfg,PRE_CFG(),'',true);mine.cfg=PRE_CFG()}catch(e){}}
    mine.file=f;mine.done=true;log('Đã tải sẵn bản '+L.ver+' (chạy ngầm), sẵn sàng cài');try{win.webContents.send('predl',L.ver)}catch(_){}
  }catch(e){log('Tải ngầm bản '+L.ver+' lỗi: '+String(e&&e.message||e).slice(0,80));mine.ver=''}finally{mine.busy=null}})();
  return mine.busy;
}
const PS_UI=['$ver=$args[0]','$f=$null;$lb=$null',
  'function W($s){$e=(Get-Date).AddSeconds($s);while((Get-Date) -lt $e){try{[System.Windows.Forms.Application]::DoEvents()}catch{};Start-Sleep -Milliseconds 80}}',
  'function T($m){try{if($lb){$lb.Text=$m;[System.Windows.Forms.Application]::DoEvents()}}catch{}}',
  'try{Add-Type -AssemblyName System.Windows.Forms;Add-Type -AssemblyName System.Drawing;$f=New-Object System.Windows.Forms.Form;$f.Text="ĐỒNG BỘ DVC LÀO CAI - Cập nhật";$f.ClientSize=New-Object System.Drawing.Size(420,90);$f.StartPosition="CenterScreen";$f.TopMost=$true;$f.ControlBox=$false;$f.FormBorderStyle="FixedDialog";$lb=New-Object System.Windows.Forms.Label;$lb.Location=New-Object System.Drawing.Point(14,12);$lb.Size=New-Object System.Drawing.Size(392,26);$lb.Font=New-Object System.Drawing.Font("Segoe UI",10);$lb.Text="Đang cài đặt bản mới…";$f.Controls.Add($lb);$pb=New-Object System.Windows.Forms.ProgressBar;$pb.Style="Marquee";$pb.MarqueeAnimationSpeed=25;$pb.Location=New-Object System.Drawing.Point(14,48);$pb.Size=New-Object System.Drawing.Size(392,22);$f.Controls.Add($pb);$f.Show();[System.Windows.Forms.Application]::DoEvents()}catch{$f=$null;$lb=$null}'];
async function installUpdate(){
  if(!latest||(!latest.asset&&!latest.light))return{err:'Chưa có file cập nhật trong Release (đợi GitHub Actions đóng gói xong hoặc tải tay từ trang Releases).'};
  if(!app.isPackaged||process.platform!=='win32')return{err:'Chỉ cập nhật tự động khi chạy bản .exe trên Windows.'};
  try{
    const ps=path.join(os.tmpdir(),'dp-update.ps1');
    let args,mode;
    if(latest.light){
      mode='nhẹ';
      const asar=path.join(os.tmpdir(),'dp-app-new.bin');
      if(pre.ver===latest.ver&&pre.busy){say('Đang hoàn tất tải ngầm bản '+latest.ver+'…');await pre.busy}
      if(pre.ver===latest.ver&&pre.done&&pre.file&&fs.existsSync(pre.file)){
        if(pre.file!==asar)fs.copyFileSync(pre.file,asar);
        if(pre.cfg&&fs.existsSync(pre.cfg)){try{fs.copyFileSync(pre.cfg,path.join(exeDir,'config.new.json'))}catch(e){}}
      }else{
        const n=await dl(latest.light,asar,'Đang tải bản '+latest.ver+' (cập nhật nhẹ)');
        if(n<20000)return{err:'File tải về quá nhỏ ('+n+' byte), có thể bị lỗi.'};
        if(latest.cfg){try{await dl(latest.cfg,path.join(exeDir,'config.new.json'),'Đang tải cấu hình')}catch(e){}}
      }
      fs.writeFileSync(ps,'\ufeff'+[
        'param($pid1,$asar,$dest,$exe)',
        ...PS_UI,
        '$log=Join-Path $env:TEMP "dp-update.log"',
        'function L($m){try{Add-Content -Path $log -Value ((Get-Date -Format "HH:mm:ss")+" "+$m)}catch{}}',
        'L ("bat dau; dich="+$dest)',
        'try{Wait-Process -Id $pid1 -Timeout 60 -ErrorAction SilentlyContinue}catch{}',
        'T "Đang cài đặt bản mới, vui lòng chờ…";W 2',
        '$t=Join-Path $dest "resources\\app.asar"',
        '$ok=$false',
        'for($i=1;$i -le 20 -and -not $ok;$i++){try{Copy-Item -LiteralPath $asar -Destination $t -Force -ErrorAction Stop;$ok=$true}catch{L ("lan "+$i+": "+$_.Exception.Message);T ("Đang chờ phần mềm cũ đóng hẳn… ("+$i+")");W 2}}',
        'if($ok){L "DA CHEP";T "Cài xong. Đang mở lại phần mềm…";W 1}else{L "THAT BAI: khong chep duoc app.asar";T "Không chép được file mới. Hãy cài đè bằng DongBo-DVCLaoCai-Setup.exe";W 5}',
        'Start-Process -FilePath $exe',
        'try{if($f){$f.Close()}}catch{}'
      ].join('\r\n'),'utf8');
      args=[String(process.pid),asar,exeDir,process.execPath];
    }else{
      mode='đầy đủ';
      const zip=path.join(os.tmpdir(),'dp-update.zip');
      if(pre.ver===latest.ver&&pre.busy){say('Đang hoàn tất tải ngầm bản '+latest.ver+'…');await pre.busy}
      if(pre.ver===latest.ver&&pre.done&&pre.file&&fs.existsSync(pre.file)){
        if(pre.file!==zip)fs.copyFileSync(pre.file,zip);
      }else{
        const n=await dl(latest.asset,zip,'Đang tải bản '+latest.ver);
        if(n<5e6)return{err:'File tải về quá nhỏ ('+n+' byte), có thể bị lỗi.'};
      }
      fs.writeFileSync(ps,'\ufeff'+[
        'param($pid1,$zip,$dest,$exe)',
        ...PS_UI,
        'try{Wait-Process -Id $pid1 -Timeout 60 -ErrorAction SilentlyContinue}catch{}',
        'T "Đang cài đặt bản mới, vui lòng chờ…";W 2',
        '$tmp=Join-Path $env:TEMP "dp-update-x"',
        'Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue',
        'Expand-Archive -Path $zip -DestinationPath $tmp -Force',
        '$src=Join-Path $tmp "DP-DangPhi-win32-x64"',
        'Copy-Item (Join-Path $src "config.json") (Join-Path $dest "config.new.json") -Force -ErrorAction SilentlyContinue',
        'robocopy $src $dest /E /XF config.json /NFL /NDL /NJH /NJS /NP | Out-Null',
        'Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue',
        'T "Cài xong. Đang mở lại phần mềm…";W 1',
        'Start-Process -FilePath $exe',
        'try{if($f){$f.Close()}}catch{}'
      ].join('\r\n'),'utf8');
      args=[String(process.pid),zip,exeDir,process.execPath];
    }
    spawn('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File',ps,...args],{detached:true,stdio:'ignore',windowsHide:true}).unref();
    say('Đã tải xong (cập nhật '+mode+'), ứng dụng sẽ tự khởi động lại bản mới…');setTimeout(()=>app.quit(),800);return{ok:true};
  }catch(e){return{err:String(e&&e.message||e)}}
}
ipcMain.handle('update:install',()=>installUpdate());
ipcMain.handle('open',(e,u)=>{if(/^https:\/\/github\.com\/laocai-cds\//.test(u))shell.openExternal(u)});
function announceUpdated(){try{const f=path.join(app.getPath('userData'),'lastver.txt');let old='';try{old=fs.readFileSync(f,'utf8').trim()}catch(_){}
  const cur=app.getVersion();if(old&&old!==cur){setTimeout(()=>{say('✅ Đã cập nhật xong: bản '+old+' → bản '+cur+'. Ứng dụng đã khởi động lại bằng phiên bản mới.');log('Đã cập nhật '+old+' → '+cur)},2500)}
  if(old!==cur)fs.writeFileSync(f,cur)}catch(e){}}
/* Biểu tượng (shortcut) cũ trỏ tới bản khác của ứng dụng → sửa lại cho trỏ đúng bản đang chạy (Desktop, Start, thanh tác vụ) */
function fixShortcuts(){
  if(!app.isPackaged||process.platform!=='win32')return;
  try{
    const exe=process.execPath,base=path.basename(exe).toLowerCase(),dirs=[];
    try{dirs.push(app.getPath('desktop'))}catch(_){}
    try{dirs.push(path.join(process.env.PUBLIC||'C:\\Users\\Public','Desktop'))}catch(_){}
    const ap=process.env.APPDATA||'';
    if(ap){dirs.push(path.join(ap,'Microsoft','Windows','Start Menu','Programs'));dirs.push(path.join(ap,'Microsoft','Internet Explorer','Quick Launch','User Pinned','TaskBar'))}
    const seen=new Set();let n=0;
    const walk=(d,depth)=>{let es=[];try{es=fs.readdirSync(d,{withFileTypes:true})}catch(_){return}
      for(const e of es){const p=path.join(d,e.name);
        if(e.isDirectory()){if(depth<1)walk(p,depth+1);continue}
        if(!/\.lnk$/i.test(e.name)||seen.has(p))continue;seen.add(p);
        try{const s=shell.readShortcutLink(p);const t=String(s.target||'');
          if(t&&path.basename(t).toLowerCase()===base&&t.toLowerCase()!==exe.toLowerCase()){
            shell.writeShortcutLink(p,'update',{target:exe,cwd:path.dirname(exe),icon:exe,iconIndex:0});n++;log('Sửa biểu tượng: '+p+' | '+t+' → '+exe)}}catch(_){}}};
    dirs.forEach(d=>walk(d,0));
    if(n)setTimeout(()=>say('✅ Đã sửa '+n+' biểu tượng cũ để mở đúng bản mới này.'),4000);
  }catch(e){}
}
function reportUpdLog(){try{const f=path.join(os.tmpdir(),'dp-update.log');if(!fs.existsSync(f))return;const t=fs.readFileSync(f,'utf8');fs.unlinkSync(f);log('Nhật ký cập nhật: '+t.replace(/\r?\n/g,' | ').slice(0,500));if(/THAT BAI/.test(t))setTimeout(()=>say('⚠ Cập nhật lần trước KHÔNG chép được file mới ('+(t.split('\n').filter(x=>/lan /.test(x)).pop()||'').slice(0,120)+'). Hãy cài đè bằng DongBo-DVCLaoCai-Setup.exe.'),3000)}catch(_){}}
if(!app.requestSingleInstanceLock()){app.quit()}else{app.on('second-instance',()=>showWin());
app.whenReady().then(()=>{createWindow();announceUpdated();reportUpdLog();fixShortcuts();applySched();watchToken();setInterval(tickGate,30000);armUpd();win.webContents.on('did-finish-load',()=>setTimeout(checkUpdate,1500))});
app.on('window-all-closed',()=>app.quit());
}
