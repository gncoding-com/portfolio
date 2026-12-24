<script setup lang="ts">
// 화면은 app.vue 의 PortfolioShell 이 그린다. 여기서는 메타만 정한다.
// /<닉네임>/insta 는 인스타그램에 붙이는 주소다. 같은 메인을 보여 주고, 방문을 따로 센 뒤(PortfolioShell) 메인 주소로 바꾼다. 그 주소를 남에게 보내도 인스타그램에서 온 것으로 세지 않게
definePageMeta({ alias: '/:user()/insta' })
const route = useRoute()
const fromInsta = /\/insta\/?$/i.test(route.path)
const t = useT()
const { data, error } = await usePortfolio(String(route.params.user))
if (!data.value) throw siteError(error.value, '없는 주소예요')
// 탭 제목: "<부제> · <제목>" (예: OO의 작업물 · 포트폴리오)
const name = computed(() => [data.value?.site.subTitle, data.value?.site.title || t('portfolio')].filter(Boolean).join(' · '))
useSeoMeta({
  title: () => name.value,
  description: () => data.value?.site.subTitle ?? '',
  ogTitle: () => name.value,
  ogDescription: () => data.value?.site.subTitle ?? '',
  ogImage: () => data.value?.projects[0]?.thumbnail,
  robots: fromInsta ? 'noindex' : undefined,
})
const { withLang } = useLang()
// 라우터는 별칭 주소를 같은 곳으로 보므로 force 가 있어야 주소가 바뀐다
if (fromInsta) onNuxtReady(() => navigateTo({ path: sitePath(String(route.params.user)), query: withLang(), force: true }, { replace: true }))
</script>

<template><div hidden /></template>
