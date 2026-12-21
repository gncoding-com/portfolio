<script setup lang="ts">
// 화면은 app.vue 의 PortfolioShell 이 그린다. 여기서는 메타만 정한다.
const { data } = await usePortfolio()
const name = computed(() => data.value?.profile.name || '포트폴리오')
useSeoMeta({
  title: () => `${name.value} · 포트폴리오`,
  description: () => data.value?.profile.intro ?? '',
  ogTitle: () => `${name.value} · 포트폴리오`,
  ogDescription: () => data.value?.profile.intro ?? '',
  ogImage: () => data.value?.projects[0]?.thumbnail,
})
</script>

<template><div hidden /></template>
