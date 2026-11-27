import { randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const file = fileURLToPath(new URL('.env', import.meta.url))
try {
  writeFileSync(file, 'APP_SECRET=' + randomBytes(40).toString('base64url') + '\n', {
    flag: 'wx',
    mode: 0o600,
  })
  console.log(
    'Đã tạo .env. Mở tệp này trên máy chủ để lấy mã khởi tạo tài khoản đầu tiên. Sao lưu riêng tệp này.',
  )
} catch (e) {
  if (e.code !== 'EEXIST') throw e
  console.log('Tệp .env đã tồn tại. Giữ nguyên khóa hiện tại.')
}
