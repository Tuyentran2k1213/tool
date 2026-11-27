import { hostName, publisherUrl, sourceError } from './network.mjs'

const MAX = Object.freeze({
  locator: 512,
  items: 50,
  week: 7,
  year: 365,
  douyinIds: 20,
  itemIdLength: 256,
  mediaHosts: 12,
})
const BOTH = ['latest', 'hot']
const yt = ['apiKey', 'accessToken']
const access = ['accessToken']
const feed = ['feedToken']
const define = (id, label, locatorLabel, secretKeys, ranking, guide) => ({
  id,
  label,
  locatorLabel,
  secretKeys,
  ranking,
  guide,
  available: true,
})
export const providerCatalog = [
  define(
    'publisher_rss',
    'RSS / Atom',
    'URL feed HTTPS',
    feed,
    BOTH,
    'Bài và enclosure do nhà xuất bản cung cấp. Hot cần điểm do nguồn khai báo.',
  ),
  define(
    'publisher_json',
    'Feed JSON của nhà xuất bản',
    'URL feed HTTPS',
    feed,
    BOTH,
    'Nhận bài, tệp gốc, transcript và stem từ manifest được cấp phép.',
  ),
  define(
    'youtube_channel',
    'YouTube · kênh',
    'Channel ID (UC…) hoặc @handle',
    yt,
    BOTH,
    'Danh sách video theo playlist uploads; hot so sánh lượt xem trong mẫu gần nhất.',
  ),
  define(
    'youtube_search',
    'YouTube · tìm kiếm',
    'Từ khóa',
    yt,
    BOTH,
    'Tìm video trong cửa sổ thời gian, sắp theo ngày hoặc lượt xem qua YouTube Data API.',
  ),
  define(
    'youtube_popular',
    'YouTube · video phổ biến',
    'Mã vùng 2 chữ cái, ví dụ VN',
    yt,
    ['hot'],
    'Bảng mostPopular do YouTube cung cấp theo khu vực.',
  ),
  define(
    'x_account',
    'X · tài khoản',
    '@username hoặc id:123',
    ['bearerToken', 'accessToken'],
    BOTH,
    'Đọc timeline bằng gói API có quyền; hot dựa trên tương tác trong mẫu.',
  ),
  define(
    'x_search',
    'X · tìm kiếm gần đây',
    'Truy vấn X',
    ['bearerToken', 'accessToken'],
    BOTH,
    'Recent Search; phạm vi và chi phí tùy gói API.',
  ),
  define(
    'facebook_page',
    'Facebook · Page',
    'Page ID dạng số',
    access,
    BOTH,
    'Page có quyền đọc. Hot xếp theo tổng bình luận, reactions và lượt chia sẻ trong mẫu.',
  ),
  define(
    'threads_account',
    'Threads · hồ sơ',
    'me hoặc @username',
    access,
    ['latest'],
    'Dùng threads_basic cho chủ token; đọc hồ sơ công khai cần quyền profile discovery.',
  ),
  define(
    'threads_search',
    'Threads · tìm kiếm',
    'Từ khóa',
    access,
    BOTH,
    'Dùng threads_keyword_search. TOP/RECENT theo xếp hạng gốc của Threads.',
  ),
  define(
    'tiktok_account',
    'TikTok · tài khoản đã cấp quyền',
    'me hoặc Open ID',
    access,
    BOTH,
    'Display API video.list của chủ token, không phải tìm toàn TikTok.',
  ),
  define(
    'douyin_items',
    'Douyin · video được chủ tài khoản cấp quyền',
    'Open ID của chủ video',
    access,
    BOTH,
    'Miniapp doanh nghiệp được duyệt ma.video.bind. Nhập itemIds do chủ tài khoản cấp.',
  ),
  define(
    'douyin_feed',
    'Douyin · feed từ chủ kênh',
    'URL feed JSON HTTPS của chủ kênh',
    feed,
    BOTH,
    'Đọc các bài Douyin từ danh sách nhà xuất bản chia sẻ, gồm bài mới và điểm hot do nguồn cung cấp.',
  ),
]
const publisherTypes = new Set(['publisher_rss', 'publisher_json', 'douyin_feed'])
export const isPublisherType = (type) => publisherTypes.has(type)
const pattern = {
  youtube_channel: /^(?:UC[\w-]{22}|@[\p{L}\p{N}_.·-]{1,50})$/u,
  youtube_popular: /^[A-Za-z]{2}$/,
  x_account: /^(?:@?[A-Za-z0-9_]{1,15}|id:\d{1,24})$/,
  facebook_page: /^\d{1,32}$/,
  threads_account: /^(?:me|@?[A-Za-z0-9_.]{1,30})$/,
  tiktok_account: /^[A-Za-z0-9_.-]{1,200}$/,
  douyin_items: /^[A-Za-z0-9_.-]{1,200}$/,
}
const list = (value) =>
  Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : []
const integer = (v, d, min, max) => {
  const n = v == null || v === '' ? d : Number(v)
  if (!Number.isSafeInteger(n) || n < min || n > max) sourceError('Giới hạn lấy nguồn không hợp lệ.')
  return n
}
export function validateSource(source) {
  const type = source?.type,
    p = providerCatalog.find((row) => row.id === type)
  if (!p) sourceError('Loại nguồn không được hỗ trợ.')
  const raw = source.settings || {}
  if (typeof raw !== 'object' || Array.isArray(raw)) sourceError('Thiết lập nguồn không hợp lệ.')
  let locator = String(source.locator || '').trim()
  if (isPublisherType(type)) locator = publisherUrl(locator).href
  else if (
    !locator ||
    locator.length > MAX.locator ||
    /[\r\n\0]/.test(locator) ||
    (pattern[type] && !pattern[type].test(locator))
  )
    sourceError('Địa chỉ, ID hoặc từ khóa nguồn không hợp lệ.')
  const order = raw.order || p.ranking[0]
  if (!p.ranking.includes(order)) sourceError('Nguồn chưa hỗ trợ thứ tự yêu cầu.')
  const settings = { limit: integer(raw.limit, 10, 1, MAX.items), order }
  if (type === 'youtube_search') settings.windowDays = integer(raw.windowDays, MAX.week, 1, MAX.year)
  if (type === 'youtube_popular') locator = locator.toUpperCase()
  if (type === 'youtube_search' && raw.regionCode) {
    if (!/^[a-z]{2}$/i.test(raw.regionCode)) sourceError('Mã vùng YouTube không hợp lệ.')
    settings.regionCode = String(raw.regionCode).toUpperCase()
  }
  if (type === 'facebook_page') {
    settings.apiVersion = raw.apiVersion || 'v27.0'
    if (!/^v\d{1,3}\.\d{1,2}$/.test(settings.apiVersion))
      sourceError('Phiên bản Graph API không hợp lệ.')
  }
  if (type === 'douyin_items') {
    const ids = list(raw.itemIds)
    if (
      !ids.length ||
      ids.length > MAX.douyinIds ||
      ids.some((id) => typeof id !== 'string' || !id || id.length > MAX.itemIdLength)
    )
      sourceError('Nhập từ 1 đến 20 item ID Douyin đã được cấp quyền.')
    settings.itemIds = [...new Set(ids)]
  }
  if (isPublisherType(type)) {
    const hosts = list(raw.allowedMediaHosts)
    if (hosts.length > MAX.mediaHosts) sourceError('Tối đa 12 host media cho một nguồn.')
    settings.allowedMediaHosts = [...new Set(hosts.map(hostName))]
  }
  return { type, locator, settings }
}
