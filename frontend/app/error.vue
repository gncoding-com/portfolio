<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()
const missing = computed(() => props.error.statusCode === 404)
const { lang } = useLang()
const t = useT()
useHead({ htmlAttrs: { lang } })
useSeoMeta({ title: () => t(missing.value ? 'notFound' : 'failed'), robots: 'noindex' })
</script>

<template>
  <main class="pf-error">
    <h1>{{ t(missing ? 'notFound' : 'failed') }}</h1>
    <p>{{ t(missing ? 'notFoundHint' : 'failedHint') }}</p>
  </main>
</template>

<style>
.pf-error { min-height: 100dvh; display: grid; align-content: center; justify-items: center; gap: 8px; padding: 24px; text-align: center; }
.pf-error h1 { margin: 0; font-size: 1.75rem; font-weight: 700; letter-spacing: -0.02em; }
.pf-error p { margin: 0; color: var(--ink-3); font-size: 0.9375rem; }
</style>
