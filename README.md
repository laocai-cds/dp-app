# ĐP Đảng phí – ứng dụng đồng bộ gqtthc → Google Sheet

Ứng dụng Windows nhúng trang gqtthc.dcs.vn, có sẵn nút ĐP của các xã. Đăng nhập gqtthc, bấm nút (hoặc tích chọn nhiều xã) để lấy số liệu đảng phí và gửi lên Google Sheet của từng xã.

## Tải về
Vào mục **Releases**, tải file **`DongBo-DVCLaoCai-Setup.exe`** (một file duy nhất), bấm đôi để cài (không cần quyền admin), mở bằng biểu tượng ngoài Desktop. Bản zip `DP-DangPhi-win32-x64.zip` chỉ còn để máy đang dùng bản cũ (đến 1.1.237) tự lên bản mới lần cuối; từ 1.1.238 ứng dụng không tự cài nữa. Xem `HUONG-DAN.txt`.

## Phát hành bản mới (người quản trị)
Mỗi lần push lên `main`, GitHub Actions tự đóng gói và tạo/cập nhật Release có tag `v<version>` (lấy từ `package.json`). Muốn ra bản mới cho người dùng: tăng `version` trong `package.json` rồi push. Ứng dụng tự báo "Cập nhật lên bản …" khi Releases có phiên bản cao hơn bản đang chạy.

## Cấu hình
`config.json`: danh sách xã (mã gqtthc, địa chỉ Apps Script). `"only": "vanban"` để máy xã chỉ hiện nút xã mình. Mã đồng bộ không nằm trong repo, mỗi máy nhập một lần và lưu cục bộ.

Mã lấy số liệu từng xã nằm ở `bm/`.

## Khóa ký app Android
Khóa ký không nằm trong kho mã. Người quản lý chạy `tools/tao-khoa-apk.ps1` một lần trên máy Windows, rồi lưu hai mục bí mật `APK_KEYSTORE_B64` và `APK_KEYSTORE_PASS` ở Settings → Secrets and variables → Actions. Khóa cũ `android/dp.keystore` đã lộ công khai nên bỏ hẳn, không dùng lại.
