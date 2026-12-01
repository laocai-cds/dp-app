; Tiêu đề cửa sổ cài đặt: hiện "ĐỒNG BỘ DVC LÀO CAI" thay vì tên kỹ thuật "DP-DangPhi Setup" (không đổi thư mục cài, mã ứng dụng hay dữ liệu người dùng).
!macro customHeader
  Caption "ĐỒNG BỘ DVC LÀO CAI"
  BrandingText "ĐỒNG BỘ DVC LÀO CAI"
!macroend

; Tắt DP-DangPhi đang chạy (kể cả chạy nền ở khay hệ thống) trước khi cài, để bộ cài ghi đè được bản cũ.
!macro customInit
  nsExec::Exec 'taskkill /F /T /IM "DP-DangPhi.exe"'
  Pop $0
  Sleep 1500
!macroend

!macro customUnInit
  nsExec::Exec 'taskkill /F /T /IM "DP-DangPhi.exe"'
  Pop $0
  Sleep 800
!macroend

; Xóa lối tắt tên cũ (DP-DangPhi) để không bị trùng với lối tắt mới "Đồng bộ DVC Lào Cai".
!macro customInstall
  Delete "$DESKTOP\DP-DangPhi.lnk"
  Delete "$SMPROGRAMS\DP-DangPhi.lnk"
!macroend
