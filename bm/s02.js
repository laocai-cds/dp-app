/* Nút "Sổ S05": đọc báo cáo S02 của gqtthc (report/s02/danh-sach) của 103 đơn vị và mọi đảng bộ cấp dưới, cộng theo đơn vị
   → Apps Script "Input DangPhi" (type s02, tab S02) → sổ S05/ĐP trên trang tthc. Chỉ đọc gqtthc, không sửa gì.
   S02 mỗi lần chỉ trả chi bộ trực thuộc trực tiếp của một tổ chức, nên phải cộng thêm các đảng bộ cấp dưới.
   Thiếu bất kỳ tổ chức nào thì KHÔNG gửi (tránh số cộng thiếu). Quý lấy theo ô "Tháng" của app. */
async function runS02(API) {
var box = document.createElement('div');
box.style.cssText = 'position:fixed;top:14px;right:14px;left:14px;margin:0 auto;text-align:center;width:max-content;max-width:min(380px,calc(100vw - 28px));z-index:2147483647;max-width:360px;background:#12315f;color:#fff;padding:12px 14px;border-radius:12px;font:13px/1.45 system-ui,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.35);white-space:pre-wrap';
document.body.appendChild(box);
var T0 = Date.now(), tick = null, base = '';
var paint = function () { box.textContent = base + (tick ? '   ⏱ ' + Math.floor((Date.now() - T0) / 1000) + 's' : ''); };
var say = function (t, kind) { base = t; box.style.background = kind === 'bad' ? '#a3231b' : kind === 'ok' ? '#0f8a3c' : '#12315f'; if (kind) { if (tick) { clearInterval(tick); tick = null; } } else if (!tick) tick = setInterval(paint, 1000); paint(); };
var wait = function (ms) { return new Promise(function (z) { setTimeout(z, ms); }); };
try {
  if (location.hostname.indexOf('gqtthc.dcs.vn') < 0) throw new Error('Hãy mở trang gqtthc.dcs.vn (đã đăng nhập) rồi bấm lại.');
  if (!API) throw new Error('Chưa cấu hình địa chỉ Apps Script.');
  if (!localStorage.getItem('token')) throw new Error('Chưa đăng nhập gqtthc.dcs.vn.');
  var pw = localStorage.getItem('pb.token') || '';
  if (!pw) { pw = (prompt('Mật khẩu đồng bộ (Input DangPhi):') || '').trim(); if (!pw) { box.remove(); return; } }
  var G = 'https://gateway-gqtthc.dcs.vn';
  var call = async function (path, body) {
    var last = '';
    for (var a = 0; a < 3; a++) {
      var ac = new AbortController(), to = setTimeout(function () { ac.abort(); }, 60000);
      try {
        /* đọc token mỗi lần gọi: lượt chạy dài có thể được trang cấp token mới */
        var r = await fetch(G + path, { method: 'POST', signal: ac.signal, headers: { Authorization: 'Bearer ' + localStorage.getItem('token'), 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) });
        if (r.status === 401 || r.status === 403) throw Object.assign(new Error('gqtthc từ chối (HTTP ' + r.status + '): phiên hết hạn hoặc tài khoản không có quyền.'), { stop: true });
        if (r.ok) {
          var j = await r.json(), d = j.data;
          var list = Array.isArray(d) ? d : d && (d.content || d.data || d.items);
          if ((j.err_code === undefined || String(j.err_code) === '0') && (list || d === null)) return list || [];
          last = 'err_code ' + j.err_code;
        } else last = 'HTTP ' + r.status;
      } catch (e) { if (e.stop) throw e; last = e.name === 'AbortError' ? 'quá 60 giây' : e.message; }
      finally { clearTimeout(to); }
      await wait(1500 * (a + 1));
    }
    throw new Error('API gqtthc không trả dữ liệu (' + last + ').');
  };
  var all = async function (path, body) {
    var out = [];
    for (var p = 1; p <= 20; p++) {
      var l = await call(path, Object.assign({}, body, { page: p, size: 500 }));
      out = out.concat(l);
      if (l.length < 500) return out;
    }
    throw new Error('Danh sách quá dài, dừng để tránh thiếu số.');
  };

  var ROOT = 2122408;
  say('Đang đọc danh sách tổ chức đảng…');
  var orgs = await all('/category/v1/co-quan/get-all-by-current-user', { status: 1, key: 'Đảng bộ' });
  var byId = new Map(orgs.map(function (o) { return [o.id, o]; }));
  var tops = orgs.filter(function (o) { return o.parentId === ROOT; });
  if (tops.length < 100) throw new Error('Chỉ thấy ' + tops.length + ' đơn vị cấp trên cơ sở (cần tài khoản cấp tỉnh).');
  var topIds = new Set(tops.map(function (o) { return o.id; }));
  var rootOf = function (o) {
    for (var c = o, n = 0; c && n < 10; n++, c = byId.get(c.parentId)) if (topIds.has(c.id)) return c.id;
    return (String(o.path || '').match(/\d+/g) || []).map(Number).find(function (i) { return topIds.has(i); }) || 0;
  };
  var list = orgs.filter(function (o) { return o.id !== ROOT && rootOf(o); });

  var now = new Date(), y = now.getFullYear(), mo = now.getMonth() + 1;
  var mm = /^(\d{4})-(\d{1,2})$/.exec(String(window.__dpMonth || ''));
  if (mm && +mm[2] >= 1 && +mm[2] <= 12) { y = +mm[1]; mo = +mm[2]; }
  var q = Math.ceil(mo / 3), ky = y + '-Q' + q;
  var p2 = function (n) { return String(n).padStart(2, '0'); };
  var from = '01/' + p2(q * 3 - 2) + '/' + y, to = new Date(y, q * 3, 0).getDate() + '/' + p2(q * 3) + '/' + y;

  var FIELDS = ['tongSoDangVien', 'dangPhiDaThuCacChiBo', 'dangPhiTrichGiuLaiCacChiBo', 'dangPhiCapDuoiPhaiNop', 'dangPhiTrichGiuLai', 'dangPhiPhaiNopCapTren', 'dangPhiChuaNopCapTrenDauKyBaoCao', 'dangPhiDaNopCapTren', 'dangPhiChuaNopCapTrenCuoiKyBaoCao'];
  var num = function (v) { return Number(v && typeof v === 'object' ? v.kyBaoCao : v) || 0; };
  var sums = new Map(tops.map(function (o) { return [o.id, { name: o.name, chiBo: 0, v: FIELDS.map(function () { return 0; }), thuNam: 0, giuNam: 0, nopNam: 0 }]; }));
  var jobs = [];
  list.forEach(function (o) {
    jobs.push({ o: o, from: from, year: false });
    if (q > 1) jobs.push({ o: o, from: '01/01/' + y, year: true }); /* quý I thì lũy kế năm = kỳ báo cáo */
  });
  var next = 0, done = 0, err = null;
  var worker = async function () {
    while (!err && next < jobs.length) {
      if (window.__dpCancelled) return;
      var job = jobs[next++];
      try {
        var rows = await all('/report/s02/danh-sach', { donViId: job.o.id, fromDate: job.from, toDate: to });
        var s = sums.get(rootOf(job.o));
        rows.forEach(function (x) {
          if (job.year) { s.thuNam += num(x.dangPhiDaThuCacChiBo); s.giuNam += num(x.dangPhiTrichGiuLaiCacChiBo); s.nopNam += num(x.dangPhiPhaiNopCapTren); return; }
          FIELDS.forEach(function (f, i) { s.v[i] += num(x[f]); });
          s.chiBo++;
        });
        done++;
        if (done % 5 === 0) say('Đang lấy số S05 quý ' + q + '/' + y + ': ' + done + '/' + jobs.length + ' lượt…');
      } catch (e) { err = err || new Error((job.o.name || job.o.id) + ': ' + e.message); }
    }
  };
  say('Đang lấy số S05 quý ' + q + '/' + y + ' của ' + list.length + ' tổ chức đảng…');
  await Promise.all([worker(), worker(), worker()]);
  if (err) throw err;
  if (done < jobs.length) { box.remove(); return; }

  /* dòng gửi: tên, số chi bộ, 9 số của kỳ, rồi lũy kế từ đầu năm: đã thu, giữ lại ở chi bộ, phải nộp cấp trên */
  var out = tops.map(function (o) {
    var s = sums.get(o.id);
    return [s.name, s.chiBo].concat(s.v, q > 1 ? [s.thuNam, s.giuNam, s.nopNam] : [s.v[1], s.v[2], s.v[5]]);
  });
  var total = function (i) { return out.reduce(function (a, r) { return a + r[i]; }, 0); };
  if (!total(2)) throw new Error('Số đảng viên bằng 0, không gửi.');
  var syncId = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  say('Đang gửi ' + out.length + ' đơn vị (quý ' + q + '/' + y + ') lên Google Sheet…');
  var body = new URLSearchParams({ payload: JSON.stringify({ type: 's02', token: pw, syncId: syncId, ky: ky, rows: out }) });
  var resp = null;
  try { var rr = await fetch(API, { method: 'POST', body: body }); resp = await rr.json(); }
  catch (e) { try { await fetch(API, { method: 'POST', mode: 'no-cors', body: body }); } catch (e2) {} }
  if (resp && resp.ok === false) {
    if (/mật khẩu/i.test(String(resp.error || ''))) { try { localStorage.removeItem('pb.token'); } catch (e) {} throw new Error('Mật khẩu đồng bộ không đúng: ' + resp.error); }
    throw new Error('Apps Script báo lỗi: ' + (resp.error || 'không rõ'));
  }
  var ok = resp && resp.ok === true && resp.syncId === syncId ? resp : null;
  for (var k = 0; k < 15 && !ok; k++) {
    await wait(2000);
    ok = await new Promise(function (res) {
      var cb = '__s02st' + Date.now() + k, s = document.createElement('script');
      var t = setTimeout(function () { delete window[cb]; s.remove(); res(null); }, 9000);
      window[cb] = function (v) { clearTimeout(t); delete window[cb]; s.remove(); res(v && v.ok && v.syncId === syncId ? v : null); };
      s.onerror = function () { clearTimeout(t); res(null); };
      s.src = API + '?action=s02_status&callback=' + cb + '&_=' + Date.now(); document.head.appendChild(s);
    });
  }
  if (!ok) throw new Error('Đã gửi nhưng chưa xác nhận được việc lưu (Apps Script chưa cập nhật bản mới?).');
  try { localStorage.setItem('pb.token', pw); } catch (e) {}
  say('✅ Đã lưu số S05 quý ' + q + '/' + y + ': ' + out.length + ' đơn vị, đã thu ' + total(3).toLocaleString('vi-VN') + 'đ, lúc ' + ok.updatedAtText, 'ok');
} catch (e) {
  say('✕ ' + String(e && e.message || e), 'bad');
}
}
