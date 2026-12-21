export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  devtools: { enabled: false },
  css: ['pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css', '~/assets/css/main.css'],
  runtimeConfig: {
    // NUXT_BACKEND_URL 로 덮어쓴다 (docker compose 안에서는 http://backend:4000)
    backendUrl: 'http://localhost:4000',
  },
  routeRules: {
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
