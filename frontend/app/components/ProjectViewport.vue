<script setup lang="ts">
import type { Project } from '~~/shared/types'

const props = defineProps<{ project: Project; active: boolean }>()
const t = useT()
const el = ref<HTMLElement>()
// iframe은 README가 접히거나 영역이 화면에 들어올 때 불러온다
const load = ref(props.active)
let io: IntersectionObserver | null = null
onMounted(() => {
  if (load.value || !el.value) return
  io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { load.value = true; io?.disconnect() } }, { threshold: 0.15 })
  io.observe(el.value)
})
watch(() => props.active, (c) => { if (c) load.value = true })
onBeforeUnmount(() => io?.disconnect())
const iframeLoaded = ref(false)
</script>

<template>
  <section ref="el" class="pf-viewport" :class="`is-${project.embed}`" aria-labelledby="viewport-title">
    <h2 id="viewport-title" class="sr-only" tabindex="-1">{{ project.title }} {{ t('live') }}</h2>
    <template v-if="project.embed === 'iframe' && project.links.demo">
      <iframe
        v-if="load" :src="project.links.demo" :title="`${project.title} ${t('live')}`"
        class="pf-viewport__frame" :class="{ 'is-loaded': iframeLoaded }"
        allow="fullscreen; autoplay; gamepad; clipboard-write" referrerpolicy="no-referrer-when-downgrade"
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-pointer-lock allow-downloads"
        @load="iframeLoaded = true"
      />
      <p class="pf-viewport__hint">{{ t('frameHint') }}</p>
    </template>

    <video v-else-if="project.embed === 'video' && project.video" class="pf-viewport__video" :src="project.video" :poster="project.screenshot ?? undefined" controls playsinline preload="metadata" />

    <div v-else-if="project.embed !== 'none'" class="pf-viewport__shot">
      <img :src="project.screenshot ?? project.thumbnail" :alt="`${project.title} ${t('thumbnail')}`">
    </div>

    <div v-else class="pf-viewport__none">
      <p>{{ t('noScreen') }}</p>
      <a v-if="project.links.github" :href="project.links.github" target="_blank" rel="noopener noreferrer" class="pf-btn"><Icon name="github" />{{ t('githubCode') }}</a>
    </div>
  </section>
</template>
