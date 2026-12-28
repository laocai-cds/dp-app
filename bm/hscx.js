/* Đồng bộ Hồ sơ chờ xử lý (gqtthc → Apps Script "Hồ sơ chờ xử lý gqtthc" → Sheet). Chỉ lấy các trường cho phép, không lấy họ tên.
   Dùng cho cảnh báo hồ sơ tồn trên laocai-cds.github.io/tthc. Mã đồng bộ lưu ở localStorage 'hscx.token' (app tự điền). */
async function runHscx(API) {
var box = document.createElement('div');
box.style.cssText = 'position:fixed;top:14px;right:14px;left:14px;margin:0 auto;text-align:center;width:max-content;max-width:min(380px,calc(100vw - 28px));z-index:2147483647;max-width:340px;background:#12315f;color:#fff;padding:12px 14px;border-radius:12px;font:13px/1.45 system-ui,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.35);white-space:pre-wrap';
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
  /* Nguồn: báo cáo chi tiết hồ sơ của 103 đảng bộ (đã gồm đơn vị trực thuộc), tháng hiện tại và 3 tháng trước (từ 10/2026), cùng phạm vi với bảng "Cảnh báo hồ sơ tồn".
     Trạng thái: 4 đang xử lý, 5 yêu cầu bổ sung giấy tờ, 15 chờ xác nhận rút hồ sơ. KHÔNG lấy họ tên người nộp, chủ hồ sơ. */
  var G = 'https://gateway-gqtthc.dcs.vn/report/api/v1/thong-ke-ho-so/', PROV = 2122408, TT = ['4', '5', '15'], SIZE = 500;
  var TEN = { 10002: 'Chuyển sinh hoạt chính thức', 10003: 'Chuyển sinh hoạt tạm thời', 10001: 'Nhận xét nơi cư trú' };
  var LOST = 'Phiên gqtthc đã hết hạn, hãy đăng nhập lại rồi bấm lại.', stop = null;
  var d0 = new Date(), a0 = new Date(d0.getFullYear(), d0.getMonth() - 3, 1), m0 = new Date(2026, 9, 1); if (a0 < m0) a0 = m0;
  var mm = function (d) { return ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear(); }, TU = mm(a0), DEN = mm(d0);
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  /* đọc token mới nhất cho từng lệnh (trang có thể vừa tự làm mới); 401 hai lần liền với cùng một token là hết phiên */
  var api = async function (path, body) {
    var bad = '', err;
    for (var a = 0; a < 4; a++) {
      if (stop) throw stop;
      var t = localStorage.getItem('token') || tk, ac = new AbortController(), tm = setTimeout(function () { ac.abort(); }, 30000);
      try {
        var r = await fetch(G + path, { method: 'POST', signal: ac.signal, headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) });
        if (r.status === 401) { if (bad === t) throw (stop = new Error(LOST)); bad = t; throw new Error(LOST); }
        if (r.status === 403) throw (stop = new Error('Tài khoản gqtthc này không xem được báo cáo toàn tỉnh.'));
        if (!r.ok) throw new Error('API gqtthc trả về HTTP ' + r.status);
        var d = (await r.json()).data;
        if (!d || !Array.isArray(d.data)) throw new Error('gqtthc trả dữ liệu không đúng dạng.');
        return d;
      } catch (e1) { err = e1; if (stop) throw stop; if (a < 3) await wait(800 + 1500 * a * a); }
      finally { clearTimeout(tm); }
    }
    throw err;
  };
  var ofUnit = async function (uid) {
    var out = [], total = 0;
    for (var p = 0; p < 20; p++) {
      var d = await api('chi-tiet', { tuThang: TU, denThang: DEN, dvcId: null, coQuanId: uid, baoGomCapCon: true, tuKhoa: null, maTrangThai: TT, page: p, size: SIZE });
      total = Number(d.totalElements) || 0; out = out.concat(d.data);
      if (out.length >= total || !d.data.length) break;
    }
    if (out.length < total) throw new Error('gqtthc trả thiếu hồ sơ.');
    return out;
  };
  say('Đang lấy danh sách đơn vị…');
  var seenU = {}, units = (await api('theo-co-quan', { dvcId: 10002, coQuanId: PROV, page: 0, size: 300, tuThang: DEN, denThang: DEN })).data.filter(function (x) {
    var n = String(x.coQuanTen || '').trim(), k = n.toLowerCase();
    if (Number(x.coQuanId) === PROV || !/^đảng bộ\s/i.test(n) || seenU[k]) return false;
    return (seenU[k] = true);
  });
  if (units.length < 100) throw new Error('gqtthc chỉ trả ' + units.length + ' đơn vị. Hãy dùng tài khoản xem được toàn tỉnh.');
  var rows = [], idx = 0, done = 0, late = 0, cnt = {}, seen = {}, now = Date.now();
  var ts = function (v) { var m = /^(\d+)\/(\d+)\/(\d+)(?: (\d+):(\d+))?/.exec(v || ''); return m ? new Date(+m[3], m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)).getTime() : 0; };
  var worker = async function () {
    while (!stop && idx < units.length) {
      var u = units[idx++];
      var got; try { got = await ofUnit(u.coQuanId); } catch (e2) { stop = stop || e2; throw stop; }
      if (stop) return;
      got.forEach(function (x) {
        if (!TEN[x.dvcId] || seen[x.id]) return; seen[x.id] = true;
        cnt[x.dvcId] = (cnt[x.dvcId] || 0) + 1; if (ts(x.hanXuLy) && ts(x.hanXuLy) < now) late++;
        rows.push({ ma: x.maHoSo, tthc: TEN[x.dvcId], linhVuc: '', coQuan: String(u.coQuanTen).trim(), ngayNop: x.ngayNop || x.ngayTiepNhan, han: x.hanXuLy, hen: '', tt: x.tenTrangThai, buoc: x.tenTrangThai + (x.coQuanXuLyTen ? ' · ' + x.coQuanXuLyTen : ''), ht: '', bs: String(x.maTrangThai) === '5' ? 1 : 0 });
      });
      done++; say('Đang lấy hồ sơ chưa xử lý xong: ' + done + '/' + units.length + ' đơn vị, ' + rows.length + ' hồ sơ…');
    }
  };
  /* một đơn vị lỗi là dừng, không gửi danh sách thiếu */
  await Promise.all([1, 2, 3, 4, 5, 6].map(worker));
  var prov = Number((await api('chi-tiet', { tuThang: TU, denThang: DEN, dvcId: null, coQuanId: PROV, baoGomCapCon: true, tuKhoa: null, maTrangThai: TT, page: 0, size: 1 })).totalElements) || 0;
  var distTxt = [10002, 10003, 10001].map(function (k) { return TEN[k] + ' ' + (cnt[k] || 0); }).join(' · ') + '\nQuá hạn: ' + late + ' hồ sơ · Từ tháng ' + TU + ' đến ' + DEN + (prov !== rows.length ? '\n⚠ Toàn tỉnh báo ' + prov + ' hồ sơ, lệch ' + (prov - rows.length) + ' (có thể vừa phát sinh).' : '');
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
  say(ok ? '✅ Đã đồng bộ ' + ok.last.rowCount + ' hồ sơ chưa xử lý xong lúc ' + ok.last.updatedAtText + '.\n' + distTxt
         : '✅ Đã gửi ' + rows.length + ' hồ sơ. Chưa xác nhận được kết quả, hãy mở lại cửa sổ Hồ sơ chờ xử lý trên trang quản trị để kiểm tra.');
  setTimeout(function () { box.remove(); }, 20000);
} catch (e) {
  if (/mật khẩu|token|không hợp lệ/i.test(String(e && e.message))) { try { localStorage.removeItem('hscx.token'); } catch (x) {} }
  say('✕ ' + (e && e.message || e), true);
  setTimeout(function () { box.remove(); }, 15000);
}
}
