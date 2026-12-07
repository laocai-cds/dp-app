/* Nút "Biểu B02": đọc báo cáo B03 CẢ QUÝ của gqtthc (report/b03/danh-sach, giống "Theo Quý") → Apps Script "Input DangPhi"
   (type b02, tab B02) → biểu B02/ĐP trên trang tthc. Chỉ đọc gqtthc, không sửa gì. Quý lấy theo ô "Tháng" của app. */
async function runB02(API) {
var box = document.createElement('div');
box.style.cssText = 'position:fixed;top:14px;right:14px;left:14px;margin:0 auto;text-align:center;width:max-content;max-width:min(380px,calc(100vw - 28px));z-index:2147483647;max-width:360px;background:#12315f;color:#fff;padding:12px 14px;border-radius:12px;font:13px/1.45 system-ui,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.35);white-space:pre-wrap';
document.body.appendChild(box);
var say = function (t, kind) { box.textContent = t; box.style.background = kind === 'bad' ? '#a3231b' : kind === 'ok' ? '#0f8a3c' : '#12315f'; };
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
  var q = Math.ceil(mo / 3), ky = y + '-Q' + q;
  var p2 = function (n) { return String(n).padStart(2, '0'); };
  var body = { fromDate: '01/' + p2(q * 3 - 2) + '/' + y, toDate: new Date(y, q * 3, 0).getDate() + '/' + p2(q * 3) + '/' + y };
  say('Đang lấy biểu B02 quý ' + q + '/' + y + '…');
  var ac = new AbortController(), to = setTimeout(function () { ac.abort(); }, 120000), j;
  try {
    var r = await fetch('https://gateway-gqtthc.dcs.vn/report/b03/danh-sach', { method: 'POST', signal: ac.signal, headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) });
    if (r.status === 401 || r.status === 403) throw new Error('gqtthc từ chối (HTTP ' + r.status + '): phiên hết hạn hoặc tài khoản không có quyền.');
    if (!r.ok) throw new Error('API gqtthc trả lỗi ' + r.status + '.');
    j = await r.json();
  } catch (e) { throw e.name === 'AbortError' ? new Error('API gqtthc phản hồi quá 120 giây.') : e; }
  finally { clearTimeout(to); }
  var list = String(j.err_code) === '0' && j.data || [];
  var rows = Array.from({ length: 18 }, function (_, i) { return list.find(function (x) { return Number(x.maSo) === i + 1; }); });
  if (rows.some(function (x) { return !x; })) throw new Error('Báo cáo B03 thiếu mã số, không gửi.');
  rows = rows.map(function (x) { return [Number(x.dangBoXaPhuongThiTran) || 0, Number(x.dangBoDoanhNghiep) || 0, Number(x.dangBoKhac) || 0]; });
  if (!rows[0].some(Boolean)) throw new Error('Số đảng viên bằng 0, không gửi.');
  say('Đang gửi biểu B02 quý ' + q + '/' + y + ' lên Google Sheet…');
  var res = await fetch(API, { method: 'POST', body: new URLSearchParams({ payload: JSON.stringify({ type: 'b02', token: pw, months: [{ month: ky, rows: rows }] }) }) });
  var out = await res.json().catch(function () { return null; });
  if (!out || out.ok !== true || (out.months || []).indexOf(ky) < 0) {
    var err = String(out && out.error || 'không rõ');
    if (/mật khẩu/i.test(err)) { try { localStorage.removeItem('pb.token'); } catch (e) {} throw new Error('Mật khẩu đồng bộ không đúng.'); }
    throw new Error('Apps Script chưa lưu được: ' + err);
  }
  try { localStorage.setItem('pb.token', pw); } catch (e) {}
  say('✅ Đã lưu biểu B02 quý ' + q + '/' + y + ': ' + (rows[0][0] + rows[0][1] + rows[0][2]).toLocaleString('vi-VN') + ' đảng viên, thu trong quý ' + (rows[1][0] + rows[1][1] + rows[1][2]).toLocaleString('vi-VN') + 'đ, lúc ' + out.updatedAtText, 'ok');
} catch (e) {
  say('✕ ' + String(e && e.message || e), 'bad');
}
}
