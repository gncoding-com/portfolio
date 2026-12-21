<script setup lang="ts">
import type { Project } from '~~/shared/types'

const props = defineProps<{ project: Project; readmeClosed: boolean }>()
const el = ref<HTMLElement>()
// iframe은 README가 접히거나 영역이 화면에 들어올 때 불러온다
const load = ref(props.readmeClosed)
let io: IntersectionObserver | null = null
onMounted(() => {
  if (load.value || !el.value) return
  io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { load.value = true; io?.disconnect() } }, { threshold: 0.15 })
  io.observe(el.value)
})
watch(() => props.readmeClosed, (c) => { if (c) load.value = true })
onBeforeUnmount(() => io?.disconnect())
const iframeLoaded = ref(false)
</script>

<template>
  <section ref="el" class="pf-viewport" :class="`is-${project.embed}`" aria-labelledby="viewport-title">
    <h2 id="viewport-title" class="sr-only" tabindex="-1">{{ project.title }} 실행 화면</h2>
    <div class="pf-viewport__tools">
      <a v-if="project.links.demo" :href="project.links.demo" target="_blank" rel="noopener noreferrer" class="pf-btn pf-btn--float"><Icon name="external" />새 탭에서 열기</a>
      <a v-if="project.links.github" :href="project.links.github" target="_blank" rel="noopener noreferrer" class="pf-btn pf-btn--float"><Icon name="github" />GitHub</a>
    </div>

    <template v-if="project.embed === 'iframe' && project.links.demo">
      <iframe
        v-if="load" :src="project.links.demo" :title="`${project.title} 실행 화면`"
        class="pf-viewport__frame" :class="{ 'is-loaded': iframeLoaded }"
        allow="fullscreen; autoplay; gamepad; clipboard-write" referrerpolicy="no-referrer-when-downgrade"
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-pointer-lock allow-downloads"
        @load="iframeLoaded = true"
      />
      <p class="pf-viewport__hint">화면이 비어 있으면 이 사이트가 다른 사이트 안에서 열리는 것을 막아 둔 거예요. 위의 새 탭에서 열기를 눌러 주세요.</p>
    </template>

    <video v-else-if="project.embed === 'video' && project.video" class="pf-viewport__video" :src="project.video" :poster="project.screenshot ?? undefined" controls playsinline preload="metadata" />

    <div v-else-if="project.embed !== 'none'" class="pf-viewport__shot">
      <img :src="project.screenshot ?? project.thumbnail" :alt="`${project.title} 화면`" loading="lazy">
    </div>

    <div v-else class="pf-viewport__none">
      <p>이 프로젝트는 띄워 볼 화면이 없어요.</p>
      <a v-if="project.links.github" :href="project.links.github" target="_blank" rel="noopener noreferrer" class="pf-btn"><Icon name="github" />GitHub에서 코드 보기</a>
    </div>
  </section>
</template>
