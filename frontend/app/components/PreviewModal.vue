<script setup lang="ts">
// 관리 화면의 게시물 미리보기 모달. 프로젝트와 작업일지를 공개 화면과 같은 컴포넌트로 그린다.
// 브라우저의 <dialog> 는 맨 위 층에 떠서 직접 그리는 포인터(plugins/cursor-trail)를 가리므로,
// body 로 옮긴 창 + 뒤 화면 inert 로 만든다.
import type { Project, ProjectLog } from '~~/shared/types'

export type PreviewPost = { kind: 'project'; project: Project } | { kind: 'log'; log: ProjectLog }
const props = defineProps<{ kind: 'project' | 'log'; post: PreviewPost | null; draft: boolean; error: string }>()
const emit = defineEmits<{ close: [] }>()

const NAMES = { project: '프로젝트', log: '작업 일지' } as const
const isEmpty = computed(() => !!props.post && !(props.post.kind === 'project' ? props.post.project.html : props.post.log.html))
const body = ref<HTMLElement>()
const closeBtn = ref<HTMLButtonElement>()
// README 의 구성도는 ReadmePanel 이 직접 그린다
watch(() => props.post, (p) => { if (p?.kind === 'log' && p.log.hasMermaid) nextTick(() => drawMermaidIn(body.value)) })

const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); emit('close') } }
let opener: HTMLElement | null = null
let app: HTMLElement | null = null
onMounted(() => {
  opener = document.activeElement as HTMLElement | null
  app = document.getElementById('__nuxt')
  const root = document.documentElement
  // 스크롤바가 사라지면서 뒤 화면이 옆으로 밀리지 않게 그 폭만큼 채운다
  root.style.paddingRight = `${window.innerWidth - root.clientWidth}px`
  root.style.overflow = 'hidden'
  app?.setAttribute('inert', '')
  window.addEventListener('keydown', onKey)
  closeBtn.value?.focus()
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  document.documentElement.style.paddingRight = ''
  document.documentElement.style.overflow = ''
  app?.removeAttribute('inert')
  opener?.focus({ preventScroll: true })
})
</script>

<template>
  <Teleport to="body">
    <Transition name="pv" appear>
      <div class="pv" @click.self="emit('close')">
        <section class="pv__box" role="dialog" aria-modal="true" aria-labelledby="preview-title">
          <header class="pv__head">
            <h2 id="preview-title">{{ NAMES[props.kind] }} 미리보기</h2>
            <span v-if="props.draft" class="pv__note">아직 저장하지 않은 내용이에요</span>
            <button ref="closeBtn" type="button" class="pv__close" aria-label="미리보기 닫기" title="닫기" @click="emit('close')"><Icon name="close" /></button>
          </header>
          <div ref="body" class="pv__body" :class="`is-${props.kind}`" tabindex="0" :aria-busy="!props.post && !props.error">
            <p v-if="props.error" class="pv__msg is-error" role="alert">{{ props.error }}</p>
            <p v-else-if="!props.post" class="pv__msg" role="status">불러오는 중…</p>
            <template v-else>
              <ReadmePanel v-if="props.post.kind === 'project'" :project="props.post.project" />
              <LogPanel v-else :log="props.post.log" />
              <p v-if="isEmpty" class="pv__msg">아직 본문이 없어요.</p>
            </template>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style>
.pv { position: fixed; inset: 0; z-index: 1000; display: grid; place-items: center; padding: clamp(12px, 4vh, 40px) clamp(12px, 3vw, 40px); background: rgb(0 12 30 / 0.45); }
.pv__box { display: flex; flex-direction: column; width: min(960px, 100%); height: 100%; min-height: 0; border-radius: var(--r-lg); background: var(--surface); box-shadow: var(--shadow-2); overflow: hidden; }
.pv__head { flex: none; display: flex; align-items: center; gap: 4px 12px; padding: 10px 10px 10px 20px; border-bottom: 1px solid var(--line); }
.pv__head h2 { margin: 0; font-size: 0.9375rem; font-weight: 700; white-space: nowrap; }
.pv__note { min-width: 0; font-size: 0.8125rem; color: var(--ink-3); }
.pv__close { flex: none; display: grid; place-items: center; width: 36px; height: 36px; margin-left: auto; padding: 0; border: 0; border-radius: var(--r-sm); background: none; color: var(--gray-700); cursor: pointer; transition: color 0.2s var(--quint), background-color 0.2s var(--quint); }
.pv__close:hover { background: var(--blue-50); color: var(--blue-700); }
.pv__close .icon { width: 18px; height: 18px; }
.pv__body { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.pv__body:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
/* 상세 화면에서 배지와 겹치지 않으려고 비워 둔 자리는 여기서는 필요 없다 */
.pv__body .pf-readme__body { padding-top: clamp(24px, 3vw, 40px); }
.pv__body .pf-rd-head { padding-right: 0; }
.pv__body.is-log .pf-rd-sec { max-width: none; }
.pv__msg { margin: 0; padding: 24px clamp(20px, 3.2vw, 48px); color: var(--ink-3); font-size: 0.875rem; }
.pv__msg.is-error { color: var(--red-500); font-weight: 500; }
.pf-readme__body + .pv__msg { padding-top: 0; }
@media (prefers-reduced-motion: no-preference) {
  .pv-enter-active { transition: opacity 0.2s var(--quint); }
  .pv-enter-active .pv__box { transition: transform 0.28s var(--quint); }
  .pv-enter-from { opacity: 0; }
  .pv-enter-from .pv__box { transform: translateY(12px); }
}
</style>
