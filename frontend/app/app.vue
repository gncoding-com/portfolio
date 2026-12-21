<script setup lang="ts">
const route = useRoute()
const isAdmin = computed(() => route.path.startsWith('/admin'))
</script>

<template>
  <NuxtRouteAnnouncer />
  <PortfolioShell v-if="!isAdmin" />
  <NuxtPage />
</template>
