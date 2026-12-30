// Đóng gói bản zip Windows. CHỈ lấy đúng các tệp app cần (cùng danh sách build.files trong package.json);
// tham số --ignore của dòng lệnh bị cmd.exe trên Windows làm hỏng nên từng để lọt cả khóa ký vào gói.
import { packager } from '@electron/packager';
import { readFileSync } from 'node:fs';
const ds = JSON.parse(readFileSync('package.json', 'utf8')).build.files.map(f => '/' + f.replace(/\/\*\*$/, ''));
const giu = p => p === '' || ds.some(f => p === f || p.startsWith(f + '/') || f.startsWith(p + '/'));
const out = await packager({ dir: '.', name: 'DP-DangPhi', platform: process.argv[2] || 'win32', arch: 'x64', icon: 'build/icon.ico', out: 'dist', overwrite: true, prune: false,
  ignore: p => !giu(p.replace(/\\/g, '/')) });
console.log(out.join('\n'));
