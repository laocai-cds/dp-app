/* Nút "Theo dõi phân bổ": lấy bảng "Quản lý theo dõi phân bổ Đảng phí tổ chức Đảng" của gqtthc (kèm TẤT CẢ đơn vị con các cấp)
   → Apps Script "Input DangPhi" (type phanbo, tab PhanBo) → popup "Theo dõi phân bổ đảng phí" trên trang tthc.
   Bỏ đơn vị hết hiệu lực; đơn vị con không có số liệu nào (toàn 0) bỏ cho nhẹ. Tháng lấy theo ô "Tháng" của app. */
async function runPhanBo(API) {
var box = document.createElement('div');
box.style.cssText = 'position:fixed;top:14px;right:14px;left:14px;margin:0 auto;text-align:center;width:max-content;max-width:min(380px,calc(100vw - 28px));z-index:2147483647;max-width:360px;background:#12315f;color:#fff;padding:12px 14px;border-radius:12px;font:13px/1.45 system-ui,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.35);white-space:pre-wrap';
document.body.appendChild(box);
var T0 = Date.now(), tick = null, base = '';
var paint = function () { box.textContent = base + (tick ? '   ⏱ ' + Math.floor((Date.now() - T0) / 1000) + 's' : ''); };
var say = function (t, kind) { base = t; box.style.background = kind === 'bad' ? '#a3231b' : kind === 'ok' ? '#0f8a3c' : '#12315f'; if (kind) { if (tick) { clearInterval(tick); tick = null; } } else if (!tick) tick = setInterval(paint, 1000); paint(); };
try {
  if (location.hostname.indexOf('gqtthc.dcs.vn') < 0) throw new Error('Hãy mở trang gqtthc.dcs.vn (đã đăng nhập) rồi bấm lại.');
  if (!API) throw new Error('Chưa cấu hình địa chỉ Apps Script.');
  var tk = localStorage.getItem('token');
  if (!tk) throw new Error('Chưa đăng nhập gqtthc.dcs.vn.');
  var pw = localStorage.getItem('pb.token') || '';
  if (!pw) { pw = (prompt('Mật khẩu đồng bộ (Input DangPhi):') || '').trim(); if (!pw) { box.remove(); return; } }
  var now = new Date(), y = now.getFullYear(), mo = now.getMonth() + 1;
  var mm = /^(\d{4})-(\d{1,2})$/.exec(String(window.__dpMonth || ''));
  if (mm && +mm[2] >= 1 && +mm[2] <= 12) { y = +mm[1]; mo = +mm[2]; }
  var p2 = function (n) { return String(n).padStart(2, '0'); };
  var last = new Date(y, mo, 0).getDate(), ky = p2(mo) + '/' + y;
  var FROM = y + '-' + p2(mo) + '-01 00:00:00', TO = y + '-' + p2(mo) + '-' + p2(last) + ' 23:59:59';
  var G = 'https://gateway-gqtthc.dcs.vn/report/theo-doi-thu-nop/search';
  var H = { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json', Accept: 'application/json' };
  var call = async function (donViId, parentId) {
    for (var a = 0; a < 3; a++) {
      var r = await fetch(G, { method: 'POST', headers: H, body: JSON.stringify({ page: 1, size: 500, donViId: donViId, trangThaiDonVi: null, tyLeHoanThanh: null, parentId: parentId, kyDangPhiFrom: FROM, kyDangPhiTo: TO }) });
      if (r.status === 401 || r.status === 403) throw new Error('Phiên gqtthc đã hết hạn, hãy đăng nhập lại rồi bấm lại.');
      if (r.ok) { var j = await r.json(); if (String(j.err_code) === '0' || j.data) return j.data || []; }
      await new Promise(function (z) { setTimeout(z, 800 * (a + 1)); });
    }
    throw new Error('API gqtthc không trả dữ liệu (parentId ' + parentId + ').');
  };
  /* đơn vị gốc: lấy từ chính trang (tổ chức đảng đang chọn), mặc định Đảng bộ tỉnh Lào Cai */
  var ROOT = 2122408;
  say('Đang lấy phân bổ đảng phí kỳ ' + ky + ' (cả đơn vị con)…');
  var kids = {}, order = [], queue = [{ id: ROOT, lv: 0 }], active = 0, done = 0, err = null;
  var later = [], need = null, left = 0, fails = 0, full = false; /* later: đơn vị cha không phát sinh tiền, chỉ dò khi còn đơn vị thiếu chưa rõ chỗ */
  var money = function (x) { return Math.round(Number(x) || 0); };
  /* Đơn vị chưa có tài khoản ngân hàng / chưa xác nhận tỉ lệ phân bổ (màn "Thống kê tài khoản ngân hàng đã khai báo").
     Chỉ giữ mã, tên đơn vị; không lấy tên, CCCD người cập nhật hay số tài khoản. Lỗi phần này không làm hỏng lượt phân bổ. */
  var flagErr = '', dead = {};
  var getFlags = async function () {
    var D = 'https://gateway-gqtthc.dcs.vn/report/dashboard/';
    var per = { from: y + '-' + p2(mo) + '-01', to: y + '-' + p2(mo) + '-' + p2(last) };
    var post = async function (ep, body) {
      var r = await fetch(D + ep, { method: 'POST', headers: H, body: JSON.stringify(body) });
      if (!r.ok) throw new Error(ep + ' HTTP ' + r.status);
      var j = await r.json(); if (String(j.err_code) !== '0' || !j.data) throw new Error(ep + ' không trả dữ liệu');
      return j.data;
    };
    var pages = async function (ep, body) {
      var out = [], p = 1, tp = 1, total = 0;
      do { var d = await post(ep, Object.assign({ page: p, size: 500 }, body)); out = out.concat(d.content || []); tp = d.totalPages || 0; total = d.totalElements || 0; p++; } while (p <= tp && p <= 60);
      if (out.length < total) throw new Error(ep + ' thiếu dòng (' + out.length + '/' + total + ')');
      return out;
    };
    var F = { tk: {}, xn: {}, info: {} };
    var lv = await post('get-data-tknh', per);
    if (!lv.length) throw new Error('không có cấp đơn vị nào');
    for (var i = 0; i < lv.length; i++) {
      var L = lv[i].loaicoquanId;
      (await pages('get-data-unexist-tknh', { loaiCoQuanId: L })).forEach(function (u) {
        F.tk[u.coQuanId] = 1; F.info[u.coQuanId] = F.info[u.coQuanId] || { name: u.coQuanName || '', code: '', parent: '' };
      });
      for (var st = 2; st <= 3; st++) {
        (await pages('get-detail-phan-bo-confirm', Object.assign({ loaiCoQuanId: L, status: st }, per))).forEach(function (u) {
          F.xn[u.coquanId] = st; F.info[u.coquanId] = { name: u.coquanName || '', code: u.maCoQuan || '', parent: u.parentName || '' };
        });
      }
    }
    return F;
  };
  var flagsP = getFlags().catch(function (e) { flagErr = String(e && e.message || e).slice(0, 90); return null; });
  var worker = async function () {
    while (!err) {
      if (need && !left) return;
      var n = queue.shift();
      if (!n) { if (active === 0) return; await new Promise(function (z) { setTimeout(z, 250); }); continue; }
      active++;
      try {
        var d = await call(ROOT, n.id);
        d.forEach(function (x) { if (x.trangThaiDonVi !== 1) dead[x.donViId] = 1; });
        kids[n.id] = d.filter(function (x) { return x.trangThaiDonVi === 1; }).map(function (x) { return { id: x.donViId, lv: n.lv + 1, p: n.id, x: x }; });
        kids[n.id].forEach(function (c) {
          var x = c.x, any = money(x.soTienThuNop) || money(x.soTienDaHoanVaChoHoan) || money(x.soTienDaPhanBo) || money(x.soTienChuaPhanBo);
          c.keep = c.lv === 1 || !!any;
          if (need && need[c.id]) { delete need[c.id]; left--; }
          if (x.coCapCon) (any || need || full ? queue : later).push({ id: c.id, lv: c.lv });
        });
        done++; say(need ? 'Đang dò đơn vị chưa có tài khoản ngân hàng · còn ' + left + ' đơn vị chưa rõ chỗ · đã đọc ' + done + ' đơn vị cha…' : 'Đang lấy phân bổ đảng phí kỳ ' + ky + ' · đã đọc ' + done + ' đơn vị cha…');
      } catch (e) { if (need || full) fails++; else err = e; }
      active--;
    }
  };
  var crawl = function () { return Promise.all(Array.from({ length: 12 }, function () { return worker(); })); };
  await crawl();
  if (err) throw err;
  say('Đang lấy danh sách chưa có tài khoản ngân hàng, chưa xác nhận tỉ lệ…');
  var F = await flagsP, seen = {};
  /* đơn vị thiếu tài khoản chỉ có tên (không mã) và nằm dưới đơn vị không phát sinh tiền: dò tiếp cây đến khi tìm đủ */
  if (F) {
    var known = {}; Object.keys(kids).forEach(function (k) { kids[k].forEach(function (c) { known[c.id] = 1; }); });
    var miss = Object.keys(F.info).filter(function (id) { return !F.info[id].code && !known[id] && !dead[id] && +id !== ROOT; });
    if (miss.length && later.length) {
      need = {}; miss.forEach(function (id) { need[id] = 1; }); left = miss.length;
      queue = later; later = [];
      await crawl();
    }
  }
  /* Kiểu chữ tên chủ tài khoản đang "Sử dụng" (đúng khi viết HOA toàn bộ). Phải đi hết cây đơn vị.
     Chỉ gửi đi kết quả HOA/thường, KHÔNG gửi tên chủ tài khoản hay số tài khoản (trang tthc công khai). */
  /* TẠM KHÓA từ 30/12/2026 (1.1.236): bước này gọi API get-info-tknh riêng cho từng đơn vị (khoảng 5.000 lần mỗi lượt), gqtthc phản ánh gọi quá nhiều.
     Chỉ đổi thành true khi bên quản trị gqtthc đồng ý và đã giảm được số lần gọi. */
  var KIEM_TEN_TK = false;
  var NM = {}, nmFail = 0;
  if (KIEM_TEN_TK) {
  full = true; need = null; queue = later; later = [];
  await crawl();
  var ids = {};
  Object.keys(kids).forEach(function (k) { kids[k].forEach(function (c) { ids[c.id] = 1; }); });
  if (F) Object.keys(F.info).forEach(function (id) { if (!dead[id] && +id !== ROOT) ids[id] = 1; });
  var todo = Object.keys(ids), total = todo.length;
  var nameWorker = async function () {
    var id;
    while ((id = todo.pop())) {
      var got = false;
      for (var a = 0; a < 3 && !got; a++) {
        try {
          var r = await fetch('https://gateway-gqtthc.dcs.vn/admin/dm-coquan/get-info-tknh?coQuanId=' + id, { headers: H });
          if (r.ok) {
            var j = await r.json();
            if (String(j.err_code) === '0' && j.data) {
              var acc = (j.data.taiKhoanNganHangList || []).filter(function (x) { return x.issued; })[0];
              var nm = String(acc && acc.chuTaiKhoan || '').trim();
              if (nm) NM[id] = nm === nm.toLocaleUpperCase('vi') ? 'HOA' : 'thường';
              got = true;
            }
          }
        } catch (e) {}
        if (!got) await new Promise(function (z) { setTimeout(z, 800 * (a + 1)); });
      }
      if (!got) nmFail++;
      if (todo.length % 50 === 0) say('Đang kiểm tra tên chủ tài khoản · còn ' + todo.length + '/' + total + ' đơn vị…');
    }
  };
  await Promise.all(Array.from({ length: 8 }, function () { return nameWorker(); }));
  }
  /* sắp theo cây: đơn vị cha rồi các đơn vị con ngay sau */
  var rows = [], name = {};
  var fmt = function (n) { return money(n).toLocaleString('vi-VN'); };
  var flagged = function (id) { return !!(F && (F.tk[id] || F.xn[id])) || NM[id] === 'thường'; };
  /* đơn vị không phát sinh tiền vẫn giữ nếu bên dưới có đơn vị cần báo, để còn đúng cây cha - con */
  var below = function (id) { return (kids[id] || []).some(function (c) { return flagged(c.id) || below(c.id); }); };
  var status = function (id, base) {
    var ten = KIEM_TEN_TK ? ' · Tên: ' + (NM[id] || '—') : '';
    if (!F) return base + ten;
    return base + ' · TK: ' + (F.tk[id] ? 'chưa có' : 'có') + ' · XN: ' + (F.xn[id] === 2 ? 'chưa' : F.xn[id] === 3 ? 'chờ' : 'đã') + ten;
  };
  var walk = function (pid) {
    (kids[pid] || []).forEach(function (c) {
      if (!c.keep && !flagged(c.id) && !below(c.id)) return;
      seen[c.id] = 1;
      var x = c.x; name[c.id] = x.tenDonVi;
      var rate = Number(x.tiLePhanBoHoanThanh) || 0;
      rows.push([String(c.lv), c.lv === 1 ? '' : (name[c.p] || ''), x.maDonVi || '', x.tenDonVi || '',
        fmt(x.soTienThuNop), fmt(x.soTienDaHoanVaChoHoan), fmt(x.soTienDuocGiuLai), fmt(x.soTienPhanBo), fmt(x.soTienDaPhanBo), fmt(x.soTienGiuLai), fmt(x.soTienDaPhanBoThanhCong),
        c.keep ? rate.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%' : '—', fmt(x.soTienChuaPhanBo), status(c.id, x.tenTrangThaiDonVi || 'Còn hiệu lực')]);
      walk(c.id);
    });
  };
  walk(ROOT);
  /* đơn vị trong danh sách thiếu nhưng không phát sinh đảng phí (không nằm trong cây): thêm cuối, tỉ lệ để trống */
  if (F && rows.length) Object.keys(F.info).forEach(function (id) {
    if (seen[id] || dead[id] || +id === ROOT) return;
    var u = F.info[id], lvl = u.code ? Math.max(1, u.code.split('.').length - 1) : 2;
    rows.push([String(lvl), lvl === 1 ? '' : u.parent, u.code, u.name, '0', '0', '0', '0', '0', '0', '0', '—', '0', status(id, 'Còn hiệu lực')]);
  });
  if (!rows.length) throw new Error('Không có đơn vị nào.');
  var cols = ['Cấp', 'Đơn vị cấp trên', 'Mã đơn vị', 'Tên đơn vị', 'Số tiền đảng phí thu (1)', 'Số tiền đã hoàn/chờ hoàn (2)', 'Cần phân bổ: số tiền được giữ lại', 'Cần phân bổ: số tiền lên cấp trên', 'Số tiền đã phân bổ (3)', 'Đã phân bổ: số tiền đã giữ lại', 'Đã phân bổ: số tiền lên cấp trên', 'Tỉ lệ phân bổ hoàn thành (4)', 'Số tiền chưa phân bổ (5)', 'Trạng thái'];
  var syncId = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  say('Đang gửi ' + rows.length + ' đơn vị (kỳ ' + ky + ') lên Google Sheet…');
  var body = new URLSearchParams({ payload: JSON.stringify({ type: 'phanbo', token: pw, syncId: syncId, ky: ky, cols: cols, rows: rows }) });
  var resp = null;
  try { var rr = await fetch(API, { method: 'POST', body: body }); resp = await rr.json(); }
  catch (e) { try { await fetch(API, { method: 'POST', mode: 'no-cors', body: body }); } catch (e2) {} }
  if (resp && resp.ok === false) {
    if (/mật khẩu/i.test(String(resp.error || ''))) { try { localStorage.removeItem('pb.token'); } catch (e) {} throw new Error('Mật khẩu đồng bộ không đúng: ' + resp.error); }
    throw new Error('Apps Script báo lỗi: ' + (resp.error || 'không rõ'));
  }
  var ok = resp && resp.ok === true ? resp : null;
  for (var k = 0; k < 15 && !ok; k++) {
    await new Promise(function (z) { setTimeout(z, 2000); });
    ok = await new Promise(function (res) {
      var cb = '__pbst' + Date.now() + k, s = document.createElement('script');
      var t = setTimeout(function () { delete window[cb]; s.remove(); res(null); }, 9000);
      window[cb] = function (v) { clearTimeout(t); delete window[cb]; s.remove(); res(v && v.ok && v.syncId === syncId ? v : null); };
      s.onerror = function () { clearTimeout(t); res(null); };
      s.src = API + '?action=phanbo_status&callback=' + cb + '&_=' + Date.now(); document.head.appendChild(s);
    });
  }
  if (!ok) throw new Error('Đã gửi nhưng chưa xác nhận được việc lưu (sai mật khẩu hoặc Apps Script chưa cập nhật bản có "phanbo_status").');
  try { localStorage.setItem('pb.token', pw); } catch (e) {}
  /* Phân bổ treo (trang "Quản lý Đảng phí bị treo"): lô treo + đơn vị/chi bộ bị treo của kỳ → Apps Script (type treo). Lỗi ở bước này không làm hỏng phần trên. */
  var treoMsg = '';
  try {
    say('Đang lấy phân bổ treo kỳ ' + ky + '…');
    var RT = 'https://gateway-gqtthc.dcs.vn/payment/phan-bo/retry/danh-sach';
    var fd = '01/' + p2(mo) + '/' + y, td = p2(last) + '/' + p2(mo) + '/' + y;
    var lots = [], tot = 0;
    for (var pg = 1; pg <= 40; pg++) {
      var rr2 = await fetch(RT, { method: 'POST', headers: H, body: JSON.stringify({ donViId: null, maPhanBo: '', maPhanBoGoc: '', kyPhanBoFrom: fd, kyPhanBoTo: td, maGiaoDich: '', maHoSo: '', trangThaiPhanBo: null, page: pg, size: 100 }) });
      var j2 = await rr2.json(); if (!j2 || j2.err_code !== undefined && String(j2.err_code) !== '0' && !Array.isArray(j2.data)) throw new Error('gqtthc: ' + (j2 && j2.message || 'lỗi'));
      var dd = j2.data || []; tot = j2.total || dd.length;
      dd.forEach(function (x) { lots.push(x); });
      if (!dd.length || lots.length >= tot) break;
    }
    var cnt = {}, loRows = [];
    lots.forEach(function (x) {
      (x.maHoSoPhanBo || []).forEach(function (h) { var m = String(h).split('-')[0]; if (m) cnt[m] = (cnt[m] || 0) + 1; });
      loRows.push([String(x.ngayPhanBoGoc || x.kyPhanBo || ''), String((x.maGiaoDichPhanBo || []).length), String(money(x.soTien)), String(x.lyDoChuaPhanBo || ''), String(x.tenTrangThai || '')]);
    });
    var codes = Object.keys(cnt);
    if (!codes.length) { treoMsg = ' · phân bổ treo: không có'; }
    if (codes.length) {
      /* tra tên đơn vị theo mã: mã con = mã cha + '.' + đoạn → chỉ mở các nhánh có chứa mã cần tìm */
      var info = {}, q = [{ id: ROOT, code: '' }];
      var lead = function (code) { return codes.some(function (c) { return code ? c.indexOf(code + '.') === 0 : true; }); };
      var tw = async function () {
        while (true) {
          var n = q.shift();
          if (!n) { if (!tAct) return; await new Promise(function (z) { setTimeout(z, 200); }); continue; }
          tAct++;
          try {
            var d2 = await call(ROOT, n.id);
            d2.forEach(function (x2) {
              var cd = x2.maDonVi || ''; if (!cd) return;
              info[cd] = { n: x2.tenDonVi || '', p: n.name || '' };
              if (x2.coCapCon && lead(cd)) q.push({ id: x2.donViId, code: cd, name: x2.tenDonVi || '' });
            });
          } catch (e) { treoFail++; }
          tAct--;
        }
      };
      var tAct = 0, treoFail = 0;
      await Promise.all(Array.from({ length: 8 }, function () { return tw(); }));
      var c1n = {}; Object.keys(info).forEach(function (cd) { if (cd.split('.').length === 2) c1n[cd] = info[cd].n; });
      var tr = codes.map(function (cd) {
        var pre = cd.split('.').slice(0, 2).join('.'), i = info[cd] || {};
        return [cd, i.n || '', i.p || '', c1n[pre] || '', String(cnt[cd])];
      }).sort(function (a, b) { return (a[3] + a[0]).localeCompare(b[3] + b[0]); });
      var tbody = new URLSearchParams({ payload: JSON.stringify({ type: 'treo', token: pw, syncId: syncId + 't', ky: ky, lo: loRows, rows: tr }) });
      var tresp = null;
      try { var tr2 = await fetch(API, { method: 'POST', body: tbody }); tresp = await tr2.json(); }
      catch (e3) { try { await fetch(API, { method: 'POST', mode: 'no-cors', body: tbody }); } catch (e4) {} }
      if (tresp && tresp.ok === false) throw new Error(tresp.error || 'Apps Script báo lỗi');
      treoMsg = ' · phân bổ treo: ' + loRows.length + ' lô, ' + tr.length + ' đơn vị' + (tresp && tresp.ok ? '' : ' (chưa xác nhận được việc lưu — cần Apps Script bản có "treo")') + (treoFail ? ' (lỗi mạng ' + treoFail + ' lượt)' : '');
    }
  } catch (et) { treoMsg = ' · phân bổ treo: lỗi (' + String(et && et.message || et).slice(0, 80) + ')'; }
  var c1 = rows.filter(function (r) { return r[0] === '1'; }).length;
  var nmBad = Object.keys(NM).filter(function (id) { return NM[id] === 'thường'; }).length;
  say('✅ Đã lưu phân bổ đảng phí kỳ ' + ky + (KIEM_TEN_TK ? ' (tên chủ TK chưa viết HOA: ' + nmBad + (nmFail ? ', chưa đọc được ' + nmFail + ' đơn vị' : '') + ')' : '') + ': ' + rows.length + ' đơn vị (' + c1 + ' đơn vị cấp 1, ' + (rows.length - c1) + ' đơn vị con) lúc ' + ok.updatedAtText + (F ? ' · chưa có TK ngân hàng: ' + Object.keys(F.tk).length + ' · chưa/chờ xác nhận tỉ lệ: ' + Object.keys(F.xn).length + (Object.keys(F.info).some(function (id) { return !seen[id] && !dead[id] && !F.info[id].code; }) ? ' · còn ' + Object.keys(F.info).filter(function (id) { return !seen[id] && !dead[id] && !F.info[id].code; }).length + ' đơn vị chưa xếp được vào cây' + (fails ? ' (lỗi mạng ' + fails + ' lượt, bấm lại để dò tiếp)' : '') : '') : ' · CHƯA lấy được tài khoản/xác nhận (' + flagErr + ')') + treoMsg, 'ok');
} catch (e) {
  say('✕ ' + String(e && e.message || e), 'bad');
}
}
