<script setup lang="ts">
const route = useRoute()
const t = useT()
const { data, error } = await usePortfolio(String(route.params.user))
const project = computed(() => data.value?.projects.find((p) => p.slug === route.params.slug))
if (!project.value) throw siteError(error.value, '프로젝트를 찾을 수 없어요')
useSeoMeta({
  title: () => `${project.value?.title} · ${data.value?.site.title || t('portfolio')}`,
  description: () => project.value?.summary,
  ogTitle: () => project.value?.title,
  ogDescription: () => project.value?.summary,
  ogImage: () => project.value?.thumbnail,
})
</script>

<template><div hidden /></template>
