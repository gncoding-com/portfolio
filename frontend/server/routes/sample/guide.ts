import { asLang, guessLang } from '~~/shared/utils/lang'

// 카메라 40단계 조립 가이드. 사이트 화면과 따로 도는 HTML 한 장이고, 원본은 server/assets/sample-guide/<언어>.html 이다.
// 언어는 공개 화면(useLang)과 같은 순서로 정한다: 주소의 ?lang=, 전에 고른 언어(쿠키), 브라우저 언어
export default defineEventHandler(async (event) => {
  const lang = asLang(getQuery(event).lang) ?? asLang(getCookie(event, 'pf_lang')) ?? guessLang(getHeader(event, 'accept-language') ?? '')
  setHeaders(event, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', vary: 'Accept-Language, Cookie' })
  return await useStorage('assets:server').getItemRaw<Uint8Array>(`sample-guide:${lang}.html`)
})
