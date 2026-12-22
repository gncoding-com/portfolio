// HTML 소스를 색 구분된 HTML 로 바꾼다 (관리 화면의 코드 뷰어용). 태그, 속성, 값, 주석만 구분하는 가벼운 버전.
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const span = (cls: string, s: string) => (s ? `<span class="hl-${cls}">${esc(s)}</span>` : '')

function tag(src: string) {
  const m = /^(<\/?)([^\s/>]+)([\s\S]*?)(\/?>)?$/.exec(src)
  if (!m) return esc(src)
  let attrs = '', last = 0
  const body = m[3] ?? ''
  const re = /([^\s=/"'<>]+)(\s*=\s*)?("[^"]*"?|'[^']*'?|[^\s"'>]+)?/g
  for (let a = re.exec(body); a; a = re.exec(body)) {
    if (!a[0]) { re.lastIndex++; continue }
    attrs += esc(body.slice(last, a.index)) + span('attr', a[1] ?? '') + span('punct', a[2] ?? '') + span('value', a[3] ?? '')
    last = a.index + a[0].length
  }
  attrs += esc(body.slice(last))
  return span('punct', m[1] ?? '') + span('tag', m[2] ?? '') + attrs + span('punct', m[4] ?? '')
}

export function highlightHtml(src: string) {
  let out = '', last = 0
  const re = /<!--[\s\S]*?(?:-->|$)|<\/?[a-zA-Z!][^<>]*>?/g
  for (let m = re.exec(src); m; m = re.exec(src)) {
    out += esc(src.slice(last, m.index))
    out += m[0].startsWith('<!--') ? span('comment', m[0]) : tag(m[0])
    last = m.index + m[0].length
  }
  return out + esc(src.slice(last))
}
