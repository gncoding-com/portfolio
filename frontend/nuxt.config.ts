import { fileURLToPath } from 'node:url'

// NUXT_STATIC=1 이면 백엔드 없이 snapshot/ 의 내용만으로 정적 사이트를 만든다 (npm run generate:static)
const isStatic = process.env.NUXT_STATIC === '1'

export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  devtools: { enabled: false },
  css: ['pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css', '~/assets/css/main.css'],
  runtimeConfig: {
    // NUXT_BACKEND_URL 로 덮어쓴다 (docker compose 안에서는 http://backend:4000)
    backendUrl: 'http://localhost:4000',
    public: { staticSite: isStatic },
  },
  // 정적 사이트에는 관리 화면을 넣지 않는다 (백엔드가 없어 동작하지 않는다)
  hooks: {
    'pages:extend'(pages) {
      if (!isStatic) return
      for (let i = pages.length - 1; i >= 0; i--) if (pages[i]!.path.startsWith('/admin')) pages.splice(i, 1)
    },
  },
  nitro: isStatic
    ? {
        prerender: { crawlLinks: true, routes: ['/'] },
        publicAssets: [{ dir: fileURLToPath(new URL('./snapshot/media', import.meta.url)), baseURL: '/media', maxAge: 60 * 60 * 24 * 365 }],
      }
    : {},
  // Tailscale 이름(…ts.net)으로 개발 서버에 접속할 수 있게 허용한다
  vite: { server: { allowedHosts: ['.ts.net'] } },
  routeRules: isStatic ? {} : {
    '/admin/**': { ssr: false },
    '/admin': { ssr: false },
  },
  app: {
    head: {
      htmlAttrs: { lang: 'ko' },
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'theme-color', content: '#eef0f3' },
      ],
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    },
  },
  typescript: { strict: true },
})
