# Tạo khóa ký APK mới cho app Android ĐỒNG BỘ DVC LÀO CAI. Chạy MỘT lần trên máy Windows của người quản lý app.
# Khóa và mật khẩu chỉ nằm trên máy này và trong GitHub Secrets. KHÔNG đưa tệp .pfx lên GitHub, Zalo hay gửi cho ai.
$ErrorActionPreference = 'Stop'
$noi = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Khoa-ky-APK-DVC'
$tep = Join-Path $noi 'dvc-laocai-apk.pfx'
if (Test-Path $tep) { Write-Host "Đã có khóa tại $tep. Dừng lại để không ghi đè." -ForegroundColor Yellow; Read-Host 'Nhấn Enter để đóng'; exit }
do {
  $p1 = Read-Host 'Đặt mật khẩu cho khóa (từ 12 ký tự, chỉ dùng chữ không dấu và số)' -AsSecureString
  $p2 = Read-Host 'Nhập lại mật khẩu' -AsSecureString
  $a = [Net.NetworkCredential]::new('', $p1).Password; $b = [Net.NetworkCredential]::new('', $p2).Password
  $ok = ($a -ceq $b) -and ($a -cmatch '^[A-Za-z0-9]{12,}$')
  if (-not $ok) { Write-Host 'Mật khẩu chưa đúng yêu cầu hoặc hai lần nhập khác nhau.' -ForegroundColor Yellow }
} until ($ok)
$a = $null; $b = $null
New-Item -ItemType Directory -Force -Path $noi | Out-Null
$c = New-SelfSignedCertificate -Type Custom -Subject 'CN=DONG BO DVC LAO CAI, O=Van phong Tinh uy Lao Cai, C=VN' -FriendlyName 'dvc' `
  -KeyAlgorithm RSA -KeyLength 3072 -HashAlgorithm SHA256 -KeyExportPolicy Exportable -NotAfter (Get-Date).AddYears(30) -CertStoreLocation 'Cert:\CurrentUser\My'
try { Export-PfxCertificate -Cert $c -FilePath $tep -Password $p1 | Out-Null }
finally { Remove-Item -LiteralPath ('Cert:\CurrentUser\My\' + $c.Thumbprint) -DeleteKey -ErrorAction SilentlyContinue }
[Convert]::ToBase64String([IO.File]::ReadAllBytes($tep)) | Set-Clipboard
Write-Host ''
Write-Host "XONG. Khóa nằm tại: $tep" -ForegroundColor Green
Write-Host 'Nội dung khóa đã được chép sẵn vào bộ nhớ tạm. Làm tiếp ngay:'
Write-Host '1) Mở https://github.com/laocai-cds/dp-app/settings/secrets/actions'
Write-Host '2) New repository secret: tên APK_KEYSTORE_B64, ô Secret nhấn Ctrl+V, lưu.'
Write-Host '3) New repository secret: tên APK_KEYSTORE_PASS, ô Secret gõ mật khẩu vừa đặt, lưu.'
Write-Host '4) Chép tệp .pfx vào USB cất riêng và ghi lại mật khẩu. Mất khóa thì mọi điện thoại phải gỡ app cài lại.'
Read-Host 'Làm xong bước 2 thì nhấn Enter để xóa bộ nhớ tạm và đóng'
Set-Clipboard -Value ' '
