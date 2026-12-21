// /api, /media 는 백엔드 컨테이너로 넘긴다 (브라우저와 SSR 모두 같은 주소를 쓴다)
export default defineEventHandler((event) => {
  const path = event.path
  if (path.startsWith('/api/') || path.startsWith('/media/')) {
    return proxyRequest(event, useRuntimeConfig().backendUrl.replace(/\/$/, '') + path)
  }
})
