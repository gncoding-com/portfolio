<script setup lang="ts">
// 화면은 app.vue 의 PortfolioShell 이 그린다. 여기서는 메타만 정한다.
const route = useRoute()
const t = useT()
const { data } = await usePortfolio(String(route.params.user))
if (!data.value) throw createError({ statusCode: 404, statusMessage: '없는 주소예요', fatal: true })
// 탭 제목: "<부제> · <제목>" (예: OO의 작업물 · 포트폴리오)
const name = computed(() => [data.value?.site.subTitle, data.value?.site.title || t('portfolio')].filter(Boolean).join(' · '))
useSeoMeta({
  title: () => name.value,
  description: () => data.value?.site.subTitle ?? '',
  ogTitle: () => name.value,
  ogDescription: () => data.value?.site.subTitle ?? '',
  ogImage: () => data.value?.projects[0]?.thumbnail,
})
</script>

<template><div hidden /></template>
