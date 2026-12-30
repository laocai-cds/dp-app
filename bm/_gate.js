/* Cửa chung cho MỌI lệnh gọi tới gateway gqtthc (1.1.237). Chèn vào trước từng bộ lấy số: biến fetch bên dưới che fetch của trang trong phạm vi bộ lấy số,
   không đụng tới lệnh gọi của chính trang gqtthc. Mục đích: giảm tải cho máy chủ.
   - Tối đa SLOTS lệnh cùng lúc, tính chung mọi cửa sổ của ứng dụng (Web Locks); nghỉ GAP giữa hai lệnh trên một luồng.
   - Tối đa DAY lệnh mỗi ngày trên một máy (đếm trong localStorage).
   - Máy chủ báo quá tải (429, 503) hoặc lỗi 5xx liên tiếp ERRS lần: nghỉ hẳn PAUSE phút. */
var __dpGate = function (native) {
  var SLOTS = 3, GAP = 250, DAY = 3000, ERRS = 5, PAUSE = 30, HOST = /^https:\/\/gateway-gqtthc\.dcs\.vn\//;
  var get = function (k) { try { return JSON.parse(localStorage.getItem(k) || 'null') || {}; } catch (e) { return {}; } };
  var set = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  var today = function () { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var check = function () {
    var b = get('dpgq.nghi');
    if (b.den > Date.now()) throw new Error('Tạm nghỉ gọi gqtthc đến ' + new Date(b.den).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) + ' vì máy chủ báo ' + b.ly);
    var c = get('dpgq.dem');
    if (c.ngay === today() && c.n >= DAY) throw new Error('Đã đủ giới hạn ' + DAY + ' lệnh gọi gqtthc trong ngày của máy này, mai chạy tiếp');
  };
  var count = function () { var c = get('dpgq.dem'), t = today(); set('dpgq.dem', { ngay: t, n: (c.ngay === t ? c.n : 0) + 1 }); };
  var after = function (st) {
    var e = st >= 500 ? (get('dpgq.loi').n || 0) + 1 : 0; set('dpgq.loi', { n: e });
    if (st === 429 || st === 503 || e >= ERRS) { set('dpgq.nghi', { den: Date.now() + PAUSE * 60000, ly: 'HTTP ' + st }); set('dpgq.loi', { n: 0 }); }
  };
  /* dự phòng khi trình duyệt không có Web Locks: hàng đợi trong một trang */
  var act = 0, q = [];
  var local = function (fn) {
    return new Promise(function (r) { if (act < SLOTS) { act++; r(); } else q.push(r); })
      .then(fn).finally(function () { var n = q.shift(); if (n) n(); else act--; });
  };
  var turn = Math.floor(Math.random() * SLOTS);
  var slot = function (fn) {
    if (!(navigator.locks && navigator.locks.request)) return local(fn);
    /* giữ thứ tự trong trang trước, rồi mới xin luồng chung của mọi cửa sổ */
    return local(function () {
      var k = turn++ % SLOTS, tryAt = function (i) {
        if (i === SLOTS) return navigator.locks.request('dpgq' + k, fn);
        return navigator.locks.request('dpgq' + (k + i) % SLOTS, { ifAvailable: true }, function (l) { return l ? Promise.resolve(fn()).then(function (v) { return { v: v }; }) : null; })
          .then(function (r) { return r ? r.v : tryAt(i + 1); });
      };
      return tryAt(0);
    });
  };
  return function (url, opt) {
    if (!HOST.test(String(url))) return native(url, opt);
    return slot(function () {
      if (window.__dpCancelled) throw new Error('Đã hủy');
      check(); count();
      /* thời gian xếp hàng không tính vào hạn chờ của bộ lấy số: hết hạn lúc còn xếp hàng thì vẫn gọi, với hạn chờ mới 60 giây */
      var o = Object.assign({}, opt), s = o.signal, ac = new AbortController(), t = 0;
      if (s && s.aborted) t = setTimeout(function () { ac.abort(); }, 60000);
      else if (s) s.addEventListener('abort', function () { ac.abort(); });
      o.signal = ac.signal;
      return native(url, o).then(function (r) { after(r.status); return wait(GAP).then(function () { return r; }); }).finally(function () { clearTimeout(t); });
    });
  };
};
