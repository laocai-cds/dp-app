/* Đồng bộ Hồ sơ chờ xử lý (gqtthc → Apps Script "Hồ sơ chờ xử lý gqtthc" → Sheet). Chỉ lấy các trường cho phép, không lấy họ tên.
   Dùng cho cảnh báo hồ sơ tồn trên laocai-cds.github.io/tthc. Mã đồng bộ lưu ở localStorage 'hscx.token' (app tự điền). */
async function runHscx(API) {
var box = document.createElement('div');
box.style.cssText = 'position:fixed;top:14px;right:14px;z-index:2147483647;max-width:340px;background:#12315f;color:#fff;padding:12px 14px;border-radius:12px;font:13px/1.45 system-ui,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.35);white-space:pre-wrap';
document.body.appendChild(box);
var say = function (t, bad) { box.style.background = bad ? '#a3231b' : '#12315f'; box.textContent = t; };
try {
  if (location.hostname.indexOf('gqtthc.dcs.vn') < 0) throw new Error('Hãy mở trang gqtthc.dcs.vn (đã đăng nhập) rồi bấm lại.');
  if (!API) throw new Error('Chưa cấu hình địa chỉ Apps Script.');
  var tk = localStorage.getItem('token');
  if (!tk) throw new Error('Chưa đăng nhập gqtthc.dcs.vn.');
  var pw = localStorage.getItem('hscx.token') || '';
  if (!pw) {
    pw = (prompt('Mật khẩu đồng bộ hồ sơ chờ xử lý:') || '').trim();
    if (!pw) { box.remove(); return; }
  }
  say('Đang lấy danh sách hồ sơ chờ xử lý…');
  var rows = [], ids = [], dist = {}, all = 0, page = 1, total = Infinity, SIZE = 200;
  var EPS = ['ho-so-xu-ly', 'ho-so-da-xu-ly'], ei = 0;
  while (ei < EPS.length) {
  if (ei > 0) { if (all) break; page = 1; total = Infinity; }
  while (all < total && page <= 50) {
    var r = await fetch('https://gateway-gqtthc.dcs.vn/xulytthc/v1/ho-so/' + EPS[ei], {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ page: page, size: SIZE, textSearch: '', dvcId: null, linhVucId: null, thuTucId: null, tinhId: null, xaId: null, tiepNhanTuNgay: null, tiepNhanDenNgay: null, thoiHan: null, trangThai: null, hinhThucTiepNhan: null })
    });
    if (r.status === 401 || r.status === 403) throw new Error('Phiên gqtthc đã hết hạn, hãy đăng nhập lại rồi bấm lại.');
    if (!r.ok) throw new Error('API gqtthc trả về HTTP ' + r.status);
    var j = await r.json(), d = j.data || [];
    total = j.total != null ? j.total : (j.totalElements != null ? j.totalElements : d.length);
    d.forEach(function (x) {
      var st = String(x.trangThai == null ? '' : x.trangThai), bw = String(x.trangThaiBuocXuLy == null ? '' : x.trangThaiBuocXuLy);
      if (ei > 0 && !st && !bw) { /* 'Tra cứu hồ sơ' đặt tên trường khác: gom mọi trường dạng trạng thái/tình trạng */
        var gk = [];
        Object.keys(x).forEach(function (k) { var v = x[k]; if (/trang.?thai|tinh.?trang|status|buoc/i.test(k) && v != null && typeof v !== 'object') gk.push(String(v)); });
        st = gk.join(' / ');
        if (!st && !window.__hkeys) window.__hkeys = Object.keys(x).join(',');
      }
      var key = st + (bw ? ' / ' + bw : '');
      dist[key] = (dist[key] || 0) + 1; all++;
      var numeric = /^\d+$/.test(st);
      var fin = /hoàn thành|đã trả|trả kết quả|từ chối|xử lý xong|đã hủy|hủy|kết thúc|rút hồ sơ/i.test(st + ' ' + bw);
      if (ei > 0 ? (fin || !/đang|chờ/i.test(st + ' ' + bw)) : (numeric ? st !== '4' : fin)) return; /* màn 'Hồ sơ chờ xử lý' trống thì lấy từ 'Tra cứu hồ sơ': chỉ hồ sơ đang xử lý */
      ids.push(x.mongoId);
      rows.push({
        ma: x.maHoSo, tthc: x.thuTuc, linhVuc: x.linhVuc, coQuan: '',
        ngayNop: x.ngayNop || x.ngayTiepNhan, han: x.hanXuLyToanQuyTrinh, hen: x.ngayHenTra,
        tt: x.trangThai, buoc: x.trangThaiBuocXuLy, ht: x.hinhThucTiepNhan, bs: x.boSungHoSo ? 1 : 0
      });
    });
    if (!d.length) break;
    page++;
  }
  ei++;
  }
  if (window.__hkeys) all += 0;
  var distTxt = (window.__hkeys ? 'Các trường: ' + window.__hkeys.slice(0, 300) + '\n' : '') + 'Tổng ' + all + ' hồ sơ theo trạng thái: ' + Object.keys(dist).sort(function (a, b) { return dist[b] - dist[a]; }).slice(0, 8).map(function (k) { return (k || '(trống)') + ' ' + dist[k]; }).join('; ');
  if (!rows.length && !all) {
    /* Màn 'Hồ sơ chờ xử lý' của tài khoản này trống: học lại cách màn 'Tra cứu hồ sơ' gọi API (chỉ đọc cấu trúc, không gửi dữ liệu đi đâu) */
    var caps = [], oF = window.fetch, oS = XMLHttpRequest.prototype.send, oO = XMLHttpRequest.prototype.open;
    var hit = function (m, u, b) { if (/gateway-gqtthc\.dcs\.vn/.test(u) && !/ho-so-xu-ly/.test(u) && /^(GET|POST)$/.test(m)) caps.push({ m: m, u: u, b: typeof b === 'string' ? b : '' }); };
    window.fetch = function (i, o) { try { hit(((o && o.method) || (i && i.method) || 'GET').toUpperCase(), String((i && i.url) || i), o && o.body); } catch (e) {} return oF.apply(this, arguments); };
    XMLHttpRequest.prototype.open = function (m, u) { this.__hm = String(m).toUpperCase(); this.__hu = String(u); return oO.apply(this, arguments); };
    XMLHttpRequest.prototype.send = function (b) { try { hit(this.__hm, this.__hu, b); } catch (e) {} return oS.apply(this, arguments); };
    say('Dò API: hãy mở màn cần dò (vd Theo dõi phân bổ Đảng phí) rồi bấm "Tìm kiếm" trong 60 giây.', false);
    var pri = function (c) { return /phan-bo/.test(c.u) ? 4 : /theo-doi|dang-phi/.test(c.u) ? 3 : /\/report\/|search/.test(c.u) && c.m === 'POST' ? 2 : /ho-so|tra-cuu/.test(c.u) ? 1 : 0; };
    for (var w = 0; w < 120 && !caps.some(function (c) { return pri(c) > 0; }); w++) await new Promise(function (r) { setTimeout(r, 500); });
    await new Promise(function (r) { setTimeout(r, 1500); });
    window.fetch = oF; XMLHttpRequest.prototype.send = oS; XMLHttpRequest.prototype.open = oO;
    var seen = caps.map(function (c) { return c.m + ' ' + c.u.replace('https://gateway-gqtthc.dcs.vn', '').slice(0, 90); });
    var cap = caps.slice().sort(function (a, b) { return pri(b) - pri(a); })[0];
    if (!cap || !pri(cap)) { say('✕ Chưa thấy thao tác tìm kiếm. Đã thấy: ' + (seen.slice(-6).join(' | ') || 'không có'), true); setTimeout(function () { box.remove(); }, 120000); return; }
    var rr0 = await fetch(cap.u, { method: cap.m, headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json', Accept: 'application/json' }, body: cap.m === 'GET' ? undefined : cap.b });
    var jj = await rr0.json().catch(function () { return {}; });
    var dd = jj.data || jj.content || jj.items || (Array.isArray(jj) ? jj : []);
    if (!Array.isArray(dd)) dd = (dd && (dd.content || dd.items || dd.rows || dd.data)) || [];
    var d1 = dd[0] || {}, dd2 = {};
    dd.forEach(function (x) { var k = String(x.trangThai != null ? x.trangThai : (x.hieuLuc != null ? x.hieuLuc : '')) + (x.trangThaiBuocXuLy ? ' / ' + x.trangThaiBuocXuLy : ''); dd2[k] = (dd2[k] || 0) + 1; });
    var sample = {}; Object.keys(d1).forEach(function (k) { var v = d1[k]; if (typeof v === 'number' || (typeof v === 'string' && v.length < 24 && !/ten|name|nguoi/i.test(k))) sample[k] = v; });
    say('✅ 🔎 ' + cap.m + ' ' + cap.u.replace('https://gateway-gqtthc.dcs.vn', '') + '\nBody: ' + String(cap.b).slice(0, 400) + '\nHTTP ' + rr0.status + ' · ' + dd.length + ' dòng · gốc: ' + Object.keys(jj).join(',').slice(0, 80) + '\nTrường: ' + Object.keys(d1).join(',').slice(0, 500) + '\nMẫu: ' + JSON.stringify(sample).slice(0, 400) + '\nTrạng thái: ' + Object.keys(dd2).slice(0, 8).map(function (k) { return k + ' ' + dd2[k]; }).join('; '), false);
    setTimeout(function () { box.remove(); }, 300000); return;
  }
  if (!rows.length) { say('⚠ Không có hồ sơ nào đang chờ xử lý trong ' + all + ' hồ sơ. ' + distTxt, true); setTimeout(function () { box.remove(); }, 90000); return; }
  var pick = function (j) {
    var d0 = (j && j.data) || {}, f = {};
    try { f = typeof d0.detail === 'string' ? JSON.parse(d0.detail) : (d0.detail || {}); } catch (e0) { f = {}; }
    return f.tokhaiDangBoCapTrenCoSoName || f.donViCapTrenName || f.tokhaiDangBoChiBoCoSoName || (d0.coquanTiepnhanData && d0.coquanTiepnhanData.name) || '';
  };
  var idx = 0, done = 0, miss = 0;
  var worker = async function () {
    while (idx < rows.length) {
      var i = idx++;
      try {
        var rr = await fetch('https://gateway-gqtthc.dcs.vn/xulytthc/v1/ho-so/' + ids[i], { headers: { Authorization: 'Bearer ' + tk, Accept: 'application/json' } });
        if (rr.status === 401 || rr.status === 403) throw new Error('Phiên gqtthc đã hết hạn, hãy đăng nhập lại rồi bấm lại.');
        if (!rr.ok) throw new Error('HTTP ' + rr.status);
        rows[i].coQuan = String(pick(await rr.json())).slice(0, 200);
      } catch (e2) {
        if (/hết hạn/.test(String(e2 && e2.message))) throw e2;
        miss++;
      }
      done++;
      if (done % 3 === 0 || done === rows.length) say('Đang lấy đơn vị đảng bộ xã, phường: ' + done + '/' + rows.length + '…');
    }
  };
  say('Đang lấy đơn vị đảng bộ xã, phường của ' + rows.length + ' hồ sơ…');
  await Promise.all([worker(), worker(), worker(), worker()]);
  var syncId = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  say('Đang gửi ' + rows.length + ' hồ sơ lên Google Sheet…');
  await fetch(API, { method: 'POST', mode: 'no-cors', body: new URLSearchParams({ payload: JSON.stringify({ type: 'hoso', token: pw, syncId: syncId, rows: rows }) }) });
  var ok = null;
  for (var k = 0; k < 12 && !ok; k++) {
    ok = await new Promise(function (res) {
      var cb = '__hscx' + Date.now() + k, s = document.createElement('script');
      var t = setTimeout(function () { delete window[cb]; s.remove(); res(null); }, 9000);
      window[cb] = function (v) { clearTimeout(t); delete window[cb]; s.remove(); res(v); };
      s.onerror = function () { clearTimeout(t); res(null); };
      s.src = API + '?action=hoso_status&callback=' + cb + '&_=' + Date.now();
      document.head.appendChild(s);
    });
    if (ok && ok.lastError && ok.lastError.syncId === syncId) throw new Error(ok.lastError.error);
    if (!(ok && ok.last && ok.last.syncId === syncId)) { ok = null; await new Promise(function (r2) { setTimeout(r2, 1000); }); }
  }
  try { localStorage.setItem('hscx.token', pw); } catch (e) {}
  say(ok ? '✅ Đã đồng bộ ' + ok.last.rowCount + ' hồ sơ chờ xử lý lúc ' + ok.last.updatedAtText + '.\n' + distTxt + (miss ? '\n⚠ ' + miss + ' hồ sơ chưa lấy được đơn vị xã, phường.' : '')
         : '✅ Đã gửi ' + rows.length + ' hồ sơ. Chưa xác nhận được kết quả, hãy mở lại cửa sổ Hồ sơ chờ xử lý trên trang quản trị để kiểm tra.');
  setTimeout(function () { box.remove(); }, 20000);
} catch (e) {
  if (/mật khẩu|token|không hợp lệ/i.test(String(e && e.message))) { try { localStorage.removeItem('hscx.token'); } catch (x) {} }
  say('✕ ' + (e && e.message || e), true);
  setTimeout(function () { box.remove(); }, 15000);
}
}
