import { check, limits } from './runtime.mjs'

export function cuesFor(input, duration) {
  check(Array.isArray(input) && input.length <= limits.cues, 'Tối đa 120 câu phụ đề.')
  let previous = 0,
    count = 0
  return input.map((c, index) => {
    const at = index + 1
    check(c && typeof c === 'object' && !Array.isArray(c), 'Câu phụ đề không hợp lệ.')
    const { start, end, text } = c
    check(
      typeof start === 'number' &&
        typeof end === 'number' &&
        Number.isFinite(start) &&
        Number.isFinite(end) &&
        start >= previous &&
        end - start >= 0.05 &&
        end <= duration + 0.04,
      'Kiểm tra thời gian hoặc câu chồng lấn tại dòng ' + at + '.',
    )
    check(
      typeof text === 'string' && text.trim() && text.length <= limits.cueText,
      'Câu phụ đề ' + at + ' phải có từ 1 đến 600 ký tự.',
    )
    previous = end
    count += text.length
    check(count <= limits.text, 'Tổng văn bản vượt 24.000 ký tự.')
    return { start, end, text: text.trim().replace(/\r\n?/g, '\n') }
  })
}
function stamp(sec, ass = false) {
  const scale = ass ? 100 : 1000,
    t = Math.round(sec * scale),
    whole = Math.floor(t / scale)
  const h = Math.floor(whole / 3600),
    m = Math.floor(whole / 60) % 60,
    s = whole % 60
  return (
    (ass ? String(h) : String(h).padStart(2, '0')) +
    ':' +
    String(m).padStart(2, '0') +
    ':' +
    String(s).padStart(2, '0') +
    (ass ? '.' : ',') +
    String(t % scale).padStart(ass ? 2 : 3, '0')
  )
}
export function srt(cues) {
  return cues
    .map((c, i) => i + 1 + '\n' + stamp(c.start) + ' --> ' + stamp(c.end) + '\n' + c.text + '\n')
    .join('\n')
}
export function ass(cues, width, height, cards = false) {
  const size = Math.max(14, Math.round(Math.min(height * 0.06, width * 0.075)))
  const margin = Math.max(10, Math.round(height * 0.06))
  const header = [
    '[Script Info]',
    'ScriptType: v4.00+',
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    'PlayResX: ' + width,
    'PlayResY: ' + height,
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    'Style: Caption,Noto Sans,' +
      size +
      ',&H00FFFFFF,&H00FFFFFF,&H00101010,&H60000000,-1,0,0,0,100,100,0,0,1,2,1,2,12,12,' +
      margin +
      ',1',
    ...(cards
      ? [
          'Style: Card,Noto Sans,44,&H00FFFFFF,&H00FFFFFF,&H10242424,&H50242424,-1,0,0,0,100,100,0,0,3,9,0,5,76,76,0,1',
        ]
      : []),
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ]
  const events = cues.map((c) => {
    const visible = c.text
      .replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ')
      .replaceAll('\\', '＼')
      .replaceAll('{', '｛')
      .replaceAll('}', '｝')
      .replaceAll('\n', '\\N')
    return (
      'Dialogue: 0,' +
      stamp(c.start, true) +
      ',' +
      stamp(c.end, true) +
      (cards ? ',Card,,0,0,0,,' + c.label + '\\N\\N' : ',Caption,,0,0,0,,') +
      visible
    )
  })
  return [...header, ...events, ''].join('\n')
}
