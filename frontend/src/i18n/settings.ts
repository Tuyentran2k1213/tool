export const settingsText = {
  invalidKey:
    'Tên thông số bắt đầu bằng chữ, dài tối đa 64 ký tự và chỉ dùng chữ, số, dấu chấm, gạch dưới hoặc gạch ngang.',
  duplicateKey: 'Tên thông số đã được sử dụng.',
  missingValue: 'Hãy nhập giá trị cho thông số bổ sung.',
  tooLong: 'Giá trị vượt giới hạn cho phép.',
  needFormat: 'Chọn ít nhất một định dạng.',
  genericSetting: 'Thêm thông số',
  discardRow: 'Bỏ dòng',
  webhook: 'Webhook tự trả lời',
  webhookHelp:
    'Lưu bot token, chat ID, lệnh kích hoạt, nội dung trả lời và webhook secret ở tài khoản. Sau đó đăng ký địa chỉ máy chủ với Telegram.',
  registerWebhook: 'Đăng ký webhook',
  webhookConfirm: 'Thay webhook hiện tại của bot bằng địa chỉ máy chủ này?',
  webhookSaved: 'Telegram đã nhận cấu hình webhook.',
  cancelSource: 'Dừng nhập những bài còn lại của nguồn này?',
  activeRule: 'Đã đặt lệnh',
  unsetRule: 'Chưa đặt lệnh',
  invalidReplyKeyword: 'Lệnh Telegram phải bắt đầu bằng /, sau đó là 1–32 chữ, số hoặc dấu gạch dưới.',
  invalidWebhookSecret: 'Webhook secret Telegram cần 16–256 chữ, số, dấu gạch ngang hoặc gạch dưới.',
  tooManyKeys: 'Mỗi cấu hình nhận tối đa 64 thông số.',
  invalidRole: 'Vai trò không hợp lệ.',
  accountOnlySecret: 'Lưu token tài khoản ở phần thiết lập từng tài khoản.',
  protectedField: 'Thông số này do hệ thống quản lý.',
  requiresHttps: 'Địa chỉ webhook cần HTTPS công khai.',
  roleHint: 'Quản trị viên có thể thay đổi khóa ứng dụng và kết nối tài khoản.',
  publicSecret:
    'Thông số có tên chứa token, secret, apiKey hoặc password cần lưu trong phần khóa bí mật.',
} as const
