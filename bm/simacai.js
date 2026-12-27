function apiBookmarklet(C){
  let AM=0;
  /* Nhãn góc trái dưới: đang tự động lặp, lần cuối lúc nào; bấm để tắt */
  const badge=t=>{let b=document.getElementById('__dpBmBadge');if(!window.__dpBmTimer){if(b)b.remove();return}
    if(!b){b=document.createElement('div');b.id='__dpBmBadge';b.title='Bấm để tắt tự động đồng bộ';b.style.cssText='position:fixed;z-index:2147483646;left:14px;bottom:14px;padding:8px 14px;border-radius:20px;background:#0f8a3c;color:#fff;font:700 13px system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.35);cursor:pointer';
      b.onclick=()=>{if(confirm('Tắt tự động đồng bộ đảng phí?')){clearInterval(window.__dpBmTimer);window.__dpBmTimer=0;window.__dpBmAM=0;b.remove()}};document.body.appendChild(b)}
    b.dataset.am=b.dataset.am||AM;b.textContent='⏱ Tự động mỗi '+b.dataset.am+' phút'+(t?' · lần cuối '+t:' · đang chờ lần đầu')};
  const hm=()=>{const d=new Date();return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};
  const go=async(auto)=>{
    const box=document.createElement('div');
    box.style.cssText='position:fixed;z-index:2147483647;top:14px;right:14px;left:14px;margin:0 auto;text-align:center;width:max-content;max-width:min(380px,calc(100vw - 28px));max-width:380px;padding:12px 16px;border-radius:12px;background:#27487b;color:#fff;font:600 14px/1.45 system-ui,sans-serif;white-space:pre-line;box-shadow:0 8px 28px rgba(0,0,0,.35)';
    let T0=performance.now(),curMsg='',curBad=false,curOk=false,tick=null,dead=false;const acs=new Set();
    const f1=ms=>(ms/1000).toFixed(1).replace('.',',')+'s';
    const paint=()=>{if(dead)return;box.textContent=curMsg+(tick?'   ⏱ '+f1(performance.now()-T0):'');box.style.background=curBad?'#a50d26':curOk?'#0f8a3c':'#27487b';if(!box.parentNode)document.body.appendChild(box)};
    const say=(m,bad,run,good)=>{curMsg=m;curBad=!!bad;curOk=!!good;if(run){if(!tick)tick=setInterval(paint,100)}else if(tick){clearInterval(tick);tick=null}paint()};
    const jp=(u,ms)=>new Promise(res=>{const cb='__apibm'+Date.now()+Math.random().toString(36).slice(2),sc=document.createElement('script');const t=setTimeout(()=>{delete window[cb];sc.remove();res(null)},ms||9000);window[cb]=v=>{clearTimeout(t);delete window[cb];sc.remove();res(v)};sc.onerror=()=>{clearTimeout(t);res(null)};sc.src=u+(u.includes('?')?'&':'?')+'callback='+cb+'&t='+Date.now();document.head.appendChild(sc)});
    /* gửi lên Google Sheet: chờ phản hồi tối đa 30 giây; quá giờ trả false (Google có thể vẫn đang ghi), lỗi khác vẫn báo lỗi */
    const slow=[];
    const send=async(u,o,nm)=>{const ac=new AbortController();let late=false;const t=setTimeout(()=>{late=true;ac.abort()},30000);
      try{await fetch(u,Object.assign({},o,{signal:ac.signal}));return true}catch(e){if(!late)throw e;if(nm)slow.push(nm);return false}finally{clearTimeout(t)}};
    try{
      if(!/gqtthc\.dcs\.vn$/.test(location.hostname)){alert('Hãy bấm dấu trang này khi đang mở trang gqtthc.dcs.vn (đã đăng nhập).');return}
      const tk=localStorage.getItem('token');
      if(!tk){if(auto){say('⏱ Tự động: chưa đăng nhập gqtthc.dcs.vn — hãy đăng nhập lại.',true);setTimeout(()=>box.remove(),15000)}else alert('Chưa đăng nhập gqtthc.dcs.vn.');return}
      if(!C.ep){alert('Chưa có địa chỉ Google Sheet trên trang đồng bộ.');return}
      let pw=localStorage.getItem(C.k)||'';
      if(!pw&&auto)return;
      if(!pw){pw=(prompt('Mã đồng bộ ('+C.name+'):')||'').trim();if(!pw)return}
      /* chọn tháng: chỉ các tháng của năm hiện tại (sheet Thang1…Thang12 không phân biệt năm) */
      const now=new Date();
      const PK=auto?(now.getFullYear()+'-'+(now.getMonth()+1)):await new Promise(res=>{
        const ov=document.createElement('div');
        ov.style.cssText='position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;font:14px/1.45 system-ui,sans-serif';
        let o='';for(let i=0;i<12;i++){const d=new Date(now.getFullYear(),now.getMonth()-i,1),y=d.getFullYear(),m=d.getMonth()+1;o+='<option value="'+y+'-'+m+'"'+(i?'':' selected')+'>Tháng '+m+'/'+y+(i?'':' (hiện tại)')+'</option>'}
        ov.innerHTML='<div style="background:#fff;color:#27487b;padding:20px 24px;border-radius:12px;min-width:300px;box-shadow:0 8px 28px rgba(0,0,0,.35)"><div style="font-weight:700;font-size:16px">Lấy số liệu đảng phí</div><div data-n style="font-size:13px;color:#555;margin-top:2px"></div><select style="width:100%;margin:14px 0;padding:8px;font-size:14px;border:1px solid #bbb;border-radius:8px">'+o+'</select><div data-amst style="font-size:13px;font-weight:700;margin:0 0 8px;color:#6b7280"></div><div style="font-size:13px;color:#12315f;margin:0 0 6px">Tự động lặp lại (tháng hiện tại)</div><select data-am style="width:100%;margin:0 0 14px;padding:8px;font-size:14px;border:1px solid #bbb;border-radius:8px"><option value="0" selected>Không — chỉ lấy một lần</option><option value="2">Mỗi 2 phút</option><option value="5">Mỗi 5 phút</option><option value="10">Mỗi 10 phút</option><option value="15">Mỗi 15 phút</option><option value="30">Mỗi 30 phút</option></select><div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" data-x style="padding:7px 14px;border:1px solid #bbb;background:#fff;border-radius:8px;cursor:pointer">Hủy</button><button type="button" data-ok style="padding:7px 16px;border:0;background:#b3261e;color:#fff;font-weight:700;border-radius:8px;cursor:pointer">Lấy dữ liệu</button></div></div>';
        ov.querySelector('[data-n]').textContent=C.name;
        {const st=ov.querySelector('[data-amst]'),am=ov.querySelector('[data-am]');if(window.__dpBmTimer&&window.__dpBmAM){am.value=String(window.__dpBmAM);st.textContent='⏱ Đang chạy tự động: '+window.__dpBmAM+' phút';st.style.color='#0f8a3c'}else st.textContent='Hiện chưa chạy tự động'}
        const sel=ov.querySelector('select'),done=v=>{if(v)AM=+ov.querySelector('[data-am]').value||0;ov.remove();document.removeEventListener('keydown',kd,true);res(v)};
        const kd=e=>{if(e.key==='Escape'){e.preventDefault();done(0)}else if(e.key==='Enter'){e.preventDefault();done(sel.value)}};
        ov.querySelector('[data-x]').onclick=()=>done(0);ov.querySelector('[data-ok]').onclick=()=>done(sel.value);
        ov.onclick=e=>{if(e.target===ov)done(0)};document.addEventListener('keydown',kd,true);
        document.body.appendChild(ov);sel.focus();
      });
      if(!PK)return;
      if(!auto){if(window.__dpBmTimer){clearInterval(window.__dpBmTimer);window.__dpBmTimer=0}if(AM>0)window.__dpBmTimer=setInterval(()=>{if(window.__dpBmBusy)return;window.__dpBmBusy=true;go(true).finally(()=>{window.__dpBmBusy=false;badge(hm())})},AM*60000);window.__dpBmAM=window.__dpBmTimer?AM:0;const ob=document.getElementById('__dpBmBadge');if(ob)ob.remove();badge()}
      const cy=+PK.split('-')[0],SM=+PK.split('-')[1];
      T0=performance.now();
      if(navigator.onLine===false)throw new Error('Máy đang mất kết nối mạng. Kiểm tra mạng rồi bấm lại.');
      say('Đang lấy số liệu tháng '+SM+'/'+cy+' từ API…',false,true);
      const T=C.m?('Thang'+SM+(cy===2026?'':'-'+cy)):''/* năm 2026: Thang10; năm khác: Thang1-2027 */,rd=C.ep+'?action=read'+(T?'&tab='+encodeURIComponent(T):'');
      const b0P=jp(rd);/* đọc trước lastSync + làm nóng Apps Script song song với lúc chờ API */
      const tA=performance.now();
      const p2=n=>String(n).padStart(2,'0'),mm=p2(SM),yy=cy;
      const kS='01/'+mm+'/'+yy,kE=new Date(yy,SM,0).getDate()+'/'+mm+'/'+yy;
      let HD={Authorization:'Bearer '+tk,'Content-Type':'application/json',Accept:'application/json'};
      /* khi gateway trả 401: chờ người dùng bấm "Tìm kiếm" một lần trên trang, bắt đúng header mà chính trang gqtthc gửi rồi dùng lại */
      const capHd=()=>new Promise(res=>{
        const GW=/gateway-gqtthc\.dcs\.vn/,of=window.fetch,xo=XMLHttpRequest.prototype.open,xs=XMLHttpRequest.prototype.setRequestHeader;
        let fin=false;const done=h=>{if(fin)return;fin=true;window.fetch=of;XMLHttpRequest.prototype.open=xo;XMLHttpRequest.prototype.setRequestHeader=xs;clearTimeout(to);res(h)};
        const to=setTimeout(()=>done(null),90000);
        const take=h=>{const o={};h.forEach((v,k)=>{o[k]=v});if(o.authorization||o.Authorization)done(o)};
        window.fetch=function(u,o){try{if(GW.test(String(u&&u.url||u)))take(new Headers((o&&o.headers)||(u&&u.headers)||{}))}catch(e){}return of.apply(this,arguments)};
        XMLHttpRequest.prototype.open=function(m,u){this.__gw=GW.test(String(u));this.__h=new Headers();return xo.apply(this,arguments)};
        XMLHttpRequest.prototype.setRequestHeader=function(k,v){try{if(this.__gw){this.__h.set(k,v);if(/^authorization$/i.test(k))take(this.__h)}}catch(e){}return xs.apply(this,arguments)};
      });
      let capTried=false;
      const getL=async(pid,fast)=>{
        let r;const MAXA=fast?1:3;
        for(let a=1;a<=MAXA;a++){
          const ac=new AbortController(),to=setTimeout(()=>ac.abort(),fast?30000:60000);
          try{
            r=await fetch('https://gateway-gqtthc.dcs.vn/report/dashboard/danh-sach-theo-doi-dang-phi',{signal:ac.signal,method:'POST',headers:HD,body:JSON.stringify({kyNopStart:kS,kyNopEnd:kE,parentId:pid,hasChildren:true,page:1,size:1000})});
            clearTimeout(to);
            if(r.status>=500&&a<MAXA){say('Máy chủ gqtthc đang bận (lỗi '+r.status+'), tự thử lại lần '+(a+1)+' sau 5 giây…',false,true);await new Promise(z=>setTimeout(z,5000));continue}
            if(r.status===401&&!capTried){
              capTried=true;
              say('API từ chối mã đăng nhập (401).\nHãy bấm nút TÌM KIẾM trên trang gqtthc MỘT LẦN, nút sẽ tự lấy phiên đang dùng và chạy tiếp (chờ tối đa 90 giây).',false,true);
              const h=await capHd();
              if(h){HD=Object.assign({},h,{'content-type':'application/json'});say('Đã lấy phiên của trang, đang thử lại…',false,true);a--;continue}
            }
            break;
          }catch(e){clearTimeout(to);if(a===MAXA)throw e;say('API chậm, đang thử lại lần '+(a+1)+'/3…',false,true)}
        }
        if(!r.ok)throw new Error('API trả lỗi '+r.status+(r.status===401?' — hãy đăng xuất, đăng nhập lại gqtthc rồi bấm lại.':''));
        const raw=await r.text();let J=null;try{J=JSON.parse(raw)}catch(e){}return{raw,st:r.status,list:(J&&J.data)||[]};
      };
      /* đã từng lấy được mã của chính đơn vị: gọi thẳng danh sách con, bỏ qua truy vấn cấp tỉnh (rất chậm) */
      let R=null;const ck=(C.k||'dp')+'_cid';
      try{const sv=localStorage.getItem(ck)||C.cid;if(sv){say('Đang lấy số liệu tháng '+SM+'/'+cy+' (đường nhanh)…',false,true);const X0=await getL(sv);
        if(X0.list.length&&!X0.list.some(x=>/tỉnh Lào Cai/i.test(String(x.tenDonVi||''))||String(x.tenDonVi||'').trim()===C.name))R=X0}}catch(e){}
      if(!R){R=await getL(C.pid);
      if(!R.list.length){/* trả rỗng: chờ 2 giây thử lại 1 lần (có thể do máy chủ vừa làm mới phiên) */
        await new Promise(r2=>setTimeout(r2,2000));R=await getL(C.pid)}}
      const tB=performance.now();
      if(!R.list.length)throw new Error('API không trả đơn vị nào cho '+C.name+' (HTTP '+R.st+', kỳ '+kS+' – '+kE+', parentId '+C.pid+').\nPhản hồi: '+String(R.raw).slice(0,180)+'\nNếu tài khoản đang đăng nhập không quản lý đơn vị này, hãy đăng nhập đúng tài khoản.');
      /* C.pid là mã cấp tỉnh: tìm đúng dòng đơn vị cần lấy rồi đọc mã của nó, lấy danh sách con của chính nó */
      const me=R.list.find(x=>String(x.tenDonVi||'').trim()===C.name);
      if(me){
        /* thu mọi giá trị có thể là mã (kể cả lồng bên trong donVi), thử lần lượt cho tới khi ra đúng danh sách con */
        const cand=[],seen=new Set(),add=v=>{if(v==null||typeof v==='object')return;const t=String(v).trim();if(t&&!seen.has(t)&&(/^\d{5,}$/.test(t)||/^[A-Za-z0-9._-]{3,}$/.test(t))){seen.add(t);cand.push(/^\d+$/.test(t)?Number(t):t)}};
        const walk=(o,d)=>{if(!o||typeof o!=='object'||d>2)return;for(const k in o){const v=o[k];if(v&&typeof v==='object')walk(v,d+1);else if(/id|ma|donVi|code/i.test(k)&&!/soLuong|tongSo|tien|ty|muc|ky/i.test(k))add(v)}};
        if(me.donVi&&typeof me.donVi==='object')walk(me.donVi,0);else add(me.donVi);
        walk(me,0);
        let found=null;
        for(const c of cand.slice(0,8)){if(String(c)===String(C.pid))continue;let X;try{X=await getL(c)}catch(e){continue}
          if(X.list.length&&!X.list.some(x=>/tỉnh Lào Cai/i.test(String(x.tenDonVi||''))||String(x.tenDonVi||'').trim()===C.name)){found=X;try{localStorage.setItem(ck,String(c))}catch(e){}break}}
        if(!found)throw new Error('Không lấy được danh sách con của '+C.name+'. donVi='+JSON.stringify(me.donVi)+'; đã thử: '+cand.join(', '));
        R=found;
      }
      const raw=R.raw,tC=performance.now(),j=null,list=(C.max?R.list.slice(0,C.max):R.list).filter(x=>!C.skip0||Number(x.tongSoLuongDangVien)||Number(x.tongSoHoSoDaDuyetDaNop)||Number(x.tongSoTienDaNop)||Number(x.tongSoTienDaKhaiBao));/* bỏ đơn vị 0/0 *//* C.max=0: lấy hết */
      if(!list.length)throw new Error('API không trả đơn vị nào.');
      if(list.some(x=>/tỉnh Lào Cai/i.test(String(x.tenDonVi||''))||String(x.tenDonVi||'').trim()===C.name))throw new Error('Dữ liệu KHÔNG phải của các chi bộ/đảng bộ trực thuộc '+C.name+' (nhận '+list.length+' đơn vị, đầu tiên: '+(list[0]&&list[0].tenDonVi)+'). Đã dừng, chưa ghi vào Google Sheet.');
      const n=x=>Number(x)||0;
      const h1=['STT','Tên đơn vị','Đảng viên','','','','','Hồ sơ đảng phí','','','','Số tiền','',''];
      const h2=['','','Tổng sl đảng viên (1)','Số lượng ĐV sinh hoạt chính thức (2)','Số lượng ĐV sinh hoạt tạm thời (3)','Số lượng ĐV đã chuyển sinh hoạt đảng tạm thời (4)','Số lượng được miễn giảm ĐP (5)','Chưa duyệt (6)','Đã duyệt, chưa nộp (7)','Đã duyệt, đã nộp (8)','Số đảng viên chưa có hồ sơ (9)','Tổng tiền theo hồ sơ đã khai báo','Tổng tiền đã nộp','Tỷ lệ hoàn thành\n đảng phí thực tế'];
      const rows=[h2].concat(list.map((x,i)=>[i+1,x.tenDonVi,n(x.tongSoLuongDangVien),n(x.soLuongDangVienChinhThuc),n(x.soLuongDangVienTamThoi),n(x.soLuongChuyenTamThoi),n(x.soLuongDangVienMienGiam),n(x.tongSoHoSoChuaDuyet),n(x.tongSoHoSoDaDuyetChuaNop),n(x.tongSoHoSoDaDuyetDaNop),n(x.soLuongHoSoChuaKhaiBao),n(x.tongSoTienDaKhaiBao),n(x.tongSoTienDaNop),Math.round(n(x.mucDoThucHien)*100)/10000]));
      if(dead)throw new Error('Đã hủy');say('Đang gửi '+list.length+' đơn vị lên Google Sheet…',false,true);
      const tD=performance.now();
      const b0=await b0P,before=b0&&b0.ok?(b0.lastSync||''):null;
      const sent=await send(C.chung||C.ep,{method:'POST',mode:'no-cors',redirect:'follow',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(Object.assign(T?{tab:T}:{},{headers:h1,rows:rows,token:pw,source:C.src,sentAt:new Date().toISOString()}))},'');
      const tE=performance.now();
      say('Đang xác nhận kết quả trên Google Sheet…',false,true);
      let ok=null;
      const sigRows=a=>{let n=0,s=0,p=0;(a||[]).forEach(r=>{if(r&&/^\d+$/.test(String(r[0]==null?'':r[0]).trim())){n++;s+=Number(String(r[2]).replace(/[^\d]/g,''))||0;p+=Number(String(r[12]).replace(/[^\d]/g,''))||0}});return n+'|'+s+'|'+p},want=sigRows(rows);
      for(let k=0;k<12&&!ok;k++){await new Promise(r2=>setTimeout(r2,1000));const x=await jp(rd,9000);if(x&&x.ok&&((x.lastSync||'')!==before||sigRows(x.rows)===want))ok=x}
      const tF=performance.now();
      let subMsg='';
      if(ok&&C.sub){try{
        const schools=list.filter(x=>new RegExp(C.sub,'i').test(String(x.tenDonVi||'').trim()));
        let done=0,nSub=0,nSch=0;const subRows=[],errs=[];
        const candIds=x=>{const cand=[],seen=new Set(),add=vv=>{if(vv==null||typeof vv==='object')return;const t=String(vv).trim();if(t&&!seen.has(t)&&(/^\d{5,}$/.test(t)||/^[A-Za-z0-9._-]{3,}$/.test(t))){seen.add(t);cand.push(/^\d+$/.test(t)?Number(t):t)}};
          const w2=(o,d)=>{if(!o||typeof o!=='object'||d>2)return;for(const k in o){const vv=o[k];if(vv&&typeof vv==='object')w2(vv,d+1);else if(/id|ma|donVi|code/i.test(k)&&!/soLuong|tongSo|tien|ty|muc|ky/i.test(k))add(vv)}};
          if(x.donVi&&typeof x.donVi==='object')w2(x.donVi,0);else add(x.donVi);w2(x,0);return cand.filter(c=>String(c)!==String(C.pid)&&String(c)!==String(C.cid)).slice(0,6)};
        const one=async x=>{const nmx=String(x.tenDonVi||'').trim();let got=null;
          const sck='dp_sc_'+(C.k||'dp')+'_'+nmx;let svc=null;try{svc=localStorage.getItem(sck)}catch(e){}
          const cands=candIds(x);if(svc){const sv=/^\d+$/.test(svc)?Number(svc):svc;const ix=cands.findIndex(z=>String(z)===String(sv));if(ix>0)cands.splice(ix,1);if(ix!==0)cands.unshift(sv)}/* mã đã dùng được lần trước: thử trước, khỏi dò lần lượt */
          for(const c of cands){let X;try{X=await getL(c,!(svc&&String(c)===String(svc)))}catch(e){continue}
            if(X.list.length&&!X.list.some(y=>/tỉnh Lào Cai/i.test(String(y.tenDonVi||''))||String(y.tenDonVi||'').trim()===C.name||String(y.tenDonVi||'').trim()===nmx)){got=X.list;try{localStorage.setItem(sck,String(c))}catch(e){}break}}
          done++;say('Đang lấy chi bộ trực thuộc đảng bộ trường… '+done+'/'+schools.length+'\n'+nmx.replace(/^đảng bộ\s*/i,''),false,true);
          if(got){nSch++;const seenN=new Set();got.filter(y=>{const t=String(y.tenDonVi||'').trim().toLowerCase();if(!t||seenN.has(t)||!(+y.tongSoLuongDangVien>0))return false;seenN.add(t);return true}).forEach(y=>{nSub++;subRows.push([nmx,cy+'-'+p2(SM),subRows.length+1,y.tenDonVi,n(y.tongSoLuongDangVien),n(y.soLuongDangVienChinhThuc),n(y.soLuongDangVienTamThoi),n(y.soLuongChuyenTamThoi),n(y.soLuongDangVienMienGiam),n(y.tongSoHoSoChuaDuyet),n(y.tongSoHoSoDaDuyetChuaNop),n(y.tongSoHoSoDaDuyetDaNop),n(y.soLuongHoSoChuaKhaiBao),n(y.tongSoTienDaKhaiBao),n(y.tongSoTienDaNop),Math.round(n(y.mucDoThucHien)*100)/10000])})}
          else errs.push(nmx)};
        let qi=0;await Promise.all(Array.from({length:5},async()=>{while(qi<schools.length){if(dead)return;await one(schools[qi++])}}));
        if(subRows.length&&!dead){
          const hd=['Đảng bộ cha','Kỳ','STT','Tên đơn vị'].concat(h2.slice(2));
          await send(C.chung||C.ep,{method:'POST',mode:'no-cors',redirect:'follow',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({tab:'Chi bộ trường',headers:hd,rows:subRows,token:pw,source:C.src,sentAt:new Date().toISOString()})},'Chi bộ trường');
          subMsg='\nChi bộ trực thuộc đảng bộ trường: '+nSub+' chi bộ của '+nSch+'/'+schools.length+' đảng bộ'+(errs.length?' (chưa thấy chi bộ con: '+errs.length+' đảng bộ)':'');
        }else subMsg='\nChi bộ trực thuộc đảng bộ trường: chưa lấy được chi bộ con nào ('+schools.length+' đảng bộ trường)';
      }catch(e3){subMsg='\n⚠ Chưa lấy được chi bộ con của đảng bộ trường ('+(e3&&e3.message||e3)+') — đồng bộ chính vẫn xong.'}}
      if(ok&&C.tt){try{/* đẩy luôn hàng của chính đơn vị sang Sheet tthc để bảng xếp hạng tthc khớp ngay */
        const tt0=m=>{const b=document.createElement('div');b.style.cssText='position:fixed;z-index:2147483647;left:14px;bottom:14px;max-width:360px;padding:10px 14px;border-radius:10px;background:'+(/^⚠/.test(m)?'#a50d26':'#0f8a3c')+';color:#fff;font:600 13px/1.45 system-ui,sans-serif;box-shadow:0 6px 22px rgba(0,0,0,.35)';b.textContent=m;document.body.appendChild(b);setTimeout(()=>b.remove(),auto?8000:20000)};
        let tpw='',fresh=false;try{tpw=localStorage.getItem('dangphi.token')||''}catch(e){}
        if(!tpw&&!auto){tpw=(prompt('Mã đồng bộ của site TTHC (để cập nhật bảng xếp hạng tthc). Bỏ trống nếu chưa cần:')||'').trim();fresh=!!tpw}
        if(tpw){
          const tm2=String(SM).padStart(2,'0'),tm=cy+'-'+tm2;
          const pr=await fetch('https://gateway-gqtthc.dcs.vn/report/dashboard/danh-sach-theo-doi-dang-phi',{method:'POST',headers:{Authorization:'Bearer '+tk,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({kyNopStart:'01/'+tm2+'/'+cy,kyNopEnd:new Date(cy,SM,0).getDate()+'/'+tm2+'/'+cy,parentId:2122408,hasChildren:true,page:1,size:1000})});
          const pj=await pr.json().catch(()=>null),me2=((pj&&pj.data)||[]).find(x=>String(x.tenDonVi||'').trim()===C.name);
          if(!me2)tt0('⚠ TTHC: không thấy '+C.name+' trong danh sách cấp tỉnh (HTTP '+pr.status+').');
          else{
            const pr2=[me2.tongSoLuongDangVien,me2.soLuongDangVienChinhThuc,me2.soLuongDangVienTamThoi,me2.soLuongChuyenTamThoi,me2.soLuongDangVienMienGiam,me2.tongSoHoSoChuaDuyet,me2.tongSoHoSoDaDuyetChuaNop,me2.tongSoHoSoDaDuyetDaNop,me2.soLuongHoSoChuaKhaiBao,me2.tongSoTienDaKhaiBao,me2.tongSoTienDaNop].map(n),vis=pr2.map(()=>0),seenV=new Set();
            rows.slice(1).forEach(r=>{const k=String(r[1]||'').normalize('NFC').replace(/\s+/g,' ').trim().toLowerCase();if(!k||seenV.has(k))return;seenV.add(k);for(let q=0;q<11;q++)vis[q]+=n(r[2+q])});/* số các đơn vị hiển thị trên site xã */
            const needV=Math.max(0,vis[1]+vis[2]-vis[3]-vis[4]),trow=[0,String(me2.tenDonVi).trim()].concat(vis,[needV?Math.round(vis[7]/needV*10000)/100:0]),dlt=pr2.map((x,q)=>x-vis[q]);
            await send(C.tt,{method:'POST',mode:'no-cors',redirect:'follow',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({token:tpw,source:'unit-row',month:tm,syncId:'unit-'+Date.now(),unit:{row:trow,delta:dlt}})},'TTHC');
            let tok=null;
            for(let k=0;k<8&&!tok;k++){await new Promise(r2=>setTimeout(r2,1000));const x=await jp(C.tt+'?action=unit&month='+tm+'&name='+encodeURIComponent(C.name),9000);if(x&&x.ok&&x.row&&Number(x.row[9])===trow[9]&&Number(x.row[12])===trow[12])tok=x}
            if(tok){tt0('TTHC: đã cập nhật hàng '+C.name+' ('+trow[9]+' đã nộp / '+Math.max(0,trow[3]+trow[4]-trow[5]-trow[6])+' phải nộp).');if(fresh){try{localStorage.setItem('dangphi.token',tpw)}catch(e){}}}
            else tt0('⚠ TTHC: chưa xác nhận được (sai mã đồng bộ TTHC, hoặc Apps Script TTHC chưa triển khai bản mới).')
          }
        }
      }catch(e4){try{console.warn('TTHC',e4)}catch(e5){}}}
      if(ok&&C.m)try{say('Đang cập nhật tab “Thu theo tháng”…',false,true);
        const MK=cy+'-'+String(SM).padStart(2,'0'),paid=rows.slice(1).reduce((a,r)=>a+(Number(r[12])||0),0);
        const x=await jp(C.ep+'?action=read&tab='+encodeURIComponent('Thu theo tháng'),9000);
        if(x&&x.ok){const map={};(x.rows||[]).forEach(r=>{const k=String(r&&r[0]||'').trim();if(/^\d{4}-\d{2}$/.test(k))map[k]=[k,Number(String(r[1]).replace(/[^\d]/g,''))||0,r[2]||'']});
          map[MK]=[MK,paid,'Nút API lúc '+new Date().toLocaleString('vi-VN',{hour12:false})];
          await send(C.chung||C.ep,{method:'POST',mode:'no-cors',redirect:'follow',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({tab:'Thu theo tháng',headers:['Tháng','Đã nộp trong kỳ (₫)','Ghi nhận'],rows:Object.keys(map).sort().map(k=>map[k]),token:pw,source:C.src+'-monthly',sentAt:new Date().toISOString()})},'Thu theo tháng')}}catch(e6){if(dead||window.__dpCancelled)throw e6;slow.push('Thu theo tháng')}
      if(ok){try{localStorage.setItem(C.k,pw)}catch(e){}}else if(sent){try{localStorage.removeItem(C.k)}catch(e){}}
      const apiT=tC-tA,nc=navigator.connection||{};
      const speed=apiT<2500?'🟢 Nhanh':apiT<6000?'🟡 Bình thường':'🔴 Chậm';
      const detail=(ok&&slow.length?'\n⚠ Google phản hồi chậm, chưa xác nhận được bước phụ: '+slow.join(', ')+'. Số liệu chính đã lên Sheet.':'')+subMsg+(window.__dpBmTimer?'\n⏱ Tự động lặp mỗi '+AM+' phút — giữ tab này mở; tải lại trang sẽ dừng.':'')+'\n⏱ Tổng '+f1(tF-T0)+' · Kết nối '+speed+'\nAPI '+f1(apiT)+' (chờ '+f1(tB-tA)+', tải '+Math.max(1,Math.round(raw.length/1024))+' KB) · Gửi Sheet '+f1(tE-tD)+' · Xác nhận '+f1(tF-tE)+(nc.effectiveType?'\nMạng: '+nc.effectiveType+(nc.rtt?' · rtt '+nc.rtt+' ms':''):'');
      say(ok?'✅ HOÀN THÀNH — đã đồng bộ '+list.length+' đơn vị tháng '+SM+'/'+cy+' lên Google Sheet ('+T+').'+detail:!sent?'✕ Google Sheet phản hồi quá chậm (quá 30 giây) và chưa thấy số liệu mới. Hãy bấm lại sau ít phút.'+detail:'Đã gửi '+list.length+' đơn vị nhưng chưa thấy Google Sheet cập nhật. Kiểm tra mã đồng bộ rồi bấm lại (sẽ hỏi lại mã).'+detail,!ok,false,!!ok);
      setTimeout(()=>box.remove(),auto?6000:ok?25000:30000);
    }catch(e){say('✕ '+(e&&e.name==='AbortError'?'API phản hồi quá chậm (đã thử 3 lần, mỗi lần 60 giây). Tải lại trang gqtthc, đăng nhập lại rồi bấm lại.':e.message)+'   (sau '+f1(performance.now()-T0)+')',true);setTimeout(()=>box.remove(),auto?15000:20000)}
  };
  window.__dpBmBusy=true;
  go(false).finally(()=>{window.__dpBmBusy=false;badge(hm())});
}
