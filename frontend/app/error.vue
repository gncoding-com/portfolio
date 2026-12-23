<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()
const missing = computed(() => props.error.statusCode === 404)
useSeoMeta({ title: () => (missing.value ? '없는 주소예요' : '문제가 생겼어요'), robots: 'noindex' })
</script>

<template>
  <main class="pf-error">
    <h1>{{ missing ? '없는 주소예요' : '문제가 생겼어요' }}</h1>
    <p>{{ missing ? '받은 주소를 다시 확인해 주세요. 포트폴리오는 닉네임이 들어간 주소로 열려요.' : '잠시 후 새로 고쳐 주세요.' }}</p>
  </main>
</template>

<style>
.pf-error { min-height: 100dvh; display: grid; align-content: center; justify-items: center; gap: 8px; padding: 24px; text-align: center; }
.pf-error h1 { margin: 0; font-size: 1.75rem; font-weight: 700; letter-spacing: -0.02em; }
.pf-error p { margin: 0; color: var(--ink-3); font-size: 0.9375rem; word-break: keep-all; }
</style>
