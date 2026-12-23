<script setup lang="ts">
// 공개 화면은 /<닉네임> 아래에만 있다. 첫 주소(/), 관리 화면(/admin)과 없는 주소에는 그리지 않는다.
const route = useRoute()
const user = computed(() => String(route.params.user ?? ''))
</script>

<template>
  <NuxtRouteAnnouncer />
  <PortfolioShell v-if="user" :key="user" :user="user" />
  <NuxtPage />
</template>
