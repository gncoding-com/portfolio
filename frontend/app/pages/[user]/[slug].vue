<script setup lang="ts">
const route = useRoute()
const { data } = await usePortfolio(String(route.params.user))
const project = computed(() => data.value?.projects.find((p) => p.slug === route.params.slug))
if (!project.value) throw createError({ statusCode: 404, statusMessage: '프로젝트를 찾을 수 없어요', fatal: true })
useSeoMeta({
  title: () => `${project.value?.title} · ${data.value?.site.title || '포트폴리오'}`,
  description: () => project.value?.summary,
  ogTitle: () => project.value?.title,
  ogDescription: () => project.value?.summary,
  ogImage: () => project.value?.thumbnail,
})
</script>

<template><div hidden /></template>
