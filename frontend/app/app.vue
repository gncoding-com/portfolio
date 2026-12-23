<script setup lang="ts">
// 공개 화면은 /<닉네임> 아래에만 있다. 첫 주소(/), 관리 화면(/admin)과 없는 주소에는 그리지 않는다.
const route = useRoute()
const user = computed(() => String(route.params.user ?? ''))
// 관리 화면과 첫 주소는 한국어로만 있다
const { lang, fixed } = useLang()
useHead({ htmlAttrs: { lang: () => (user.value ? lang.value : 'ko') } })
</script>

<template>
  <NuxtRouteAnnouncer />
  <LangBar v-if="user && !fixed" />
  <PortfolioShell v-if="user" :key="user" :user="user" />
  <NuxtPage />
</template>
