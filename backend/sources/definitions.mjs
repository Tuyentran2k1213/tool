import { hostName, publisherUrl, sourceError } from './network.mjs'

import { isLink, isImport, linkPlatforms, parsePostLink, platformOf } from './conversation-links.mjs'
import { parseReplies, commentLimit } from './thread-script.mjs'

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
const HTML_FIELDS = {
  cardSelector: 'Khối bài, ví dụ .post-card',
  linkSelector: 'Liên kết bài, ví dụ .post-link',
  dateSelector: 'Ngày đăng, ví dụ time',
  bodySelector: 'Nội dung, ví dụ .excerpt',
}
export const providerCatalog = [
  define(
    'youtube_download',
    'YouTube · video hoặc Short (yt-dlp)',
    'Liên kết video YouTube HTTPS',
    [],
    ['latest'],
    'Một video được phép tải. Studio đọc tiêu đề qua oEmbed và lấy MP4 khi bật biên tập tệp nguồn. Chạy không cần AI hoặc YouTube Data API key.',
  ),
  define(
    'publisher_rss',
    'RSS / Atom',
    'URL feed HTTPS',
    feed,
    BOTH,
    'Bài và enclosure do nhà xuất bản cung cấp. Hot cần điểm do nguồn khai báo.',
  ),
  {
    ...define(
      'public_html',
      'Trang web công khai (crawl HTML)',
      'URL trang danh sách hoặc hồ sơ HTTPS',
      [],
      ['latest'],
      'Đọc bài từ HTML và liên kết bài chi tiết. Dùng cho trang công khai có nội dung đọc được từ máy chủ. Có thể lọc đường dẫn bài bằng tiền tố như /news/.',
    ),
    fields: [
      { key: 'pathPrefix', label: 'Tiền tố đường dẫn bài (tùy chọn)' },
      ...Object.entries(HTML_FIELDS).map(([key, label]) => ({ key, label })),
    ],
  },
  define(
    'publisher_json',
    'Feed JSON của nhà xuất bản',
    'URL feed HTTPS',
    feed,
    BOTH,
    'Nhận bài, tệp gốc, transcript và stem từ manifest được cấp phép.',
  ),
  ...Object.entries(linkPlatforms).map(([platform, label]) =>
    define(
      platform + '_link',
      label + ' · dán liên kết bài',
      'Liên kết HTTPS đầy đủ',
      platform === 'youtube'
        ? yt
        : platform === 'x'
          ? ['bearerToken', 'accessToken']
          : platform === 'tiktok'
            ? ['businessToken']
            : access,
      ['latest'],
      platform === 'tiktok'
        ? 'Video công khai dùng liên kết @tác_giả/video/ID. Đọc bình luận cần Business ID và token Organic của chủ video.'
        : 'Dán liên kết bài rồi lưu khóa đọc của nền tảng. Chỉ lấy nội dung tài khoản được phép xem.',
    ),
  ),
  define(
    'reddit_hot',
    'Reddit · bài hot trong cộng đồng',
    'Tên subreddit (ví dụ gaming)',
    access,
    ['hot'],
    'Dùng OAuth có quyền read. Thứ tự hot do Reddit xếp trong cộng đồng đã chọn.',
  ),
  define(
    'google_trends',
    'Google Trends · tìm kiếm đang tăng',
    'Mã thị trường (VN, US, GB...)',
    [],
    BOTH,
    'Xếp theo thời điểm hoặc lượng tìm kiếm ước tính. Bản nháp kèm liên kết nguồn để người duyệt kiểm tra.',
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
    ['accessToken', 'infominerKey'],
    ['latest'],
    'Meta dùng accessToken để đọc bài mới. Để dựng Reel theo lượt tim của hồ sơ công khai, nhập @username và khóa infominerKey của InfoMiner.',
  ),
  {
    ...define(
      'threads_selection',
      'Threads · bài tự chọn',
      'Liên kết bài trên Threads',
      [],
      ['latest'],
      'Dán nguyên văn chủ đề và mỗi bình luận một dòng theo thứ tự muốn đọc. Có thể nhập số tương tác thực tế ở dạng 12 | Nội dung.',
    ),
    fields: [
      { key: 'topic', label: 'Nội dung nguyên văn của bài' },
      { key: 'comments', label: 'Bình luận · mỗi dòng một bình luận' },
    ],
  },
  define(
    'threads_post',
    'Threads · bài theo ID',
    'ID số của bài Threads',
    access,
    ['latest'],
    'Lấy nguyên văn một bài đã chọn và đọc trả lời theo quyền của token.',
  ),
  define(
    'threads_search',
    'Threads · tìm kiếm',
    'Từ khóa',
    ['accessToken', 'infominerKey'],
    BOTH,
    'Meta dùng accessToken và threads_keyword_search. Với mẫu Reel theo lượt tim, điền infominerKey của InfoMiner cho từ khóa này.',
  ),
  define(
    'threads_feed',
    'Threads · feed có lượt tim',
    'URL HTTPS của feed JSON do nguồn cung cấp',
    feed,
    BOTH,
    'Mỗi bài cần url Threads, publishedAt, text, likes hoặc score, và replies gồm id, text, author, likes. Nguồn công khai không cần khóa. Có ví dụ trong mẫu Reel Threads hằng ngày.',
  ),
  define(
    'tiktok_account',
    'TikTok · tài khoản đã cấp quyền',
    'me hoặc Open ID',
    ['accessToken', 'businessToken'],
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
const originalImport = providerCatalog.find((p) => p.id === 'threads_selection')
providerCatalog.push({
  ...originalImport,
  id: 'conversation_import',
  label: 'Hội thoại · nhập nguyên văn',
  locatorLabel: 'Liên kết bài trên nền tảng nguồn',
})
const publisherTypes = new Set(['publisher_rss', 'publisher_json', 'douyin_feed'])
export const isPublisherType = (type) => publisherTypes.has(type)
const pattern = {
  reddit_hot: /^[a-zA-Z0-9_]{2,21}$/,
  threads_post: /^\d{1,32}$/,
  threads_selection: /^https:\/\/(?:www\.)?threads\.(?:net|com)\/@[\w.]+\/post\/[\w-]+\/?$/i,
  google_trends: /^[A-Za-z]{2}$/,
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
  if (isLink(type) || type === 'youtube_download')
    locator = parsePostLink(locator, platformOf(type)).url
  if (type === 'conversation_import') locator = parsePostLink(locator, undefined, true).url
  if (type === 'threads_selection') locator = locator.split(/[?#]/)[0].replace(/\/$/, '')
  if (isPublisherType(type) || ['threads_feed', 'public_html'].includes(type))
    locator = publisherUrl(locator).href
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
  if (
    ['public_html', 'threads_feed'].includes(type) &&
    [...new URL(locator).searchParams.keys()].some((k) =>
      /token|signature|password|credential|secret|api.?key/i.test(k),
    )
  )
    sourceError('Nhập URL công khai không chứa khóa truy cập.')
  if (isImport(type)) {
    for (const key of ['topic', 'comments']) {
      if (typeof raw[key] !== 'string' || !raw[key].trim() || raw[key].length > commentLimit.text)
        sourceError('Điền chủ đề và các bình luận, tối đa 24.000 ký tự mỗi ô.')
      settings[key] = raw[key].trim()
    }
    if (parseReplies(settings.comments).length > commentLimit.candidates)
      sourceError('Nhập tối đa 100 bình luận mỗi bài.')
  }
  if (type === 'public_html') {
    for (const key of Object.keys(HTML_FIELDS)) {
      const value = String(raw[key] || '').trim()
      if (!value) continue
      if (!/^[.#]?[A-Za-z_][A-Za-z0-9_-]{0,79}$/.test(value))
        sourceError('Bộ chọn cần là tên thẻ HTML, .class hoặc #id.')
      settings[key] = value
    }
    if (
      !settings.cardSelector &&
      (settings.linkSelector || settings.dateSelector || settings.bodySelector)
    )
      sourceError('Chọn khối bài trước khi tùy chỉnh các trường bên trong.')
  }
  if (type === 'public_html' && raw.pathPrefix) {
    const prefix = String(raw.pathPrefix).trim()
    if (
      !prefix.startsWith('/') ||
      prefix.startsWith('//') ||
      /[?#\\\s]/.test(prefix) ||
      prefix.length > MAX.locator
    )
      sourceError('Tiền tố cần là đường dẫn trong cùng website, ví dụ /news/.')
    settings.pathPrefix = prefix
  }
  if (type === 'youtube_search') settings.windowDays = integer(raw.windowDays, MAX.week, 1, MAX.year)
  if (['youtube_popular', 'google_trends'].includes(type)) locator = locator.toUpperCase()
  if (type === 'youtube_search' && raw.regionCode) {
    if (!/^[a-z]{2}$/i.test(raw.regionCode)) sourceError('Mã vùng YouTube không hợp lệ.')
    settings.regionCode = String(raw.regionCode).toUpperCase()
  }
  if (platformOf(type) === 'tiktok' && raw.businessId) {
    if (!/^[a-zA-Z0-9_.-]{1,200}$/.test(raw.businessId)) sourceError('Business ID TikTok không hợp lệ.')
    settings.businessId = raw.businessId
  }
  if (platformOf(type) === 'facebook') {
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
