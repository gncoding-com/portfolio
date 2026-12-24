<script setup lang="ts">
// 첨부파일을 받을지 묻는 창. 파일이 하나면 바로 받는 버튼 하나, 여러 개면 파일마다 버튼이 있다.
import type { ProjectFile } from '~~/shared/types'

const props = defineProps<{ files: ProjectFile[] }>()
const emit = defineEmits<{ close: [] }>()
const t = useT()
const uid = useId()
const first = ref<HTMLElement>()
const only = computed(() => (props.files.length === 1 ? props.files[0]! : null))
// 상세 화면의 Esc(메인으로 가기)보다 먼저 받아서 이 창만 닫는다
const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); emit('close') } }
onMounted(() => window.addEventListener('keydown', onKey, true))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true))
useModal(() => emit('close'), () => first.value?.focus())
</script>

<template>
  <Teleport to="body">
    <Transition name="pf-dl" appear>
      <div class="pf-dl" @click.self="emit('close')">
        <section class="pf-dl__box" role="dialog" aria-modal="true" :aria-labelledby="`${uid}-title`">
          <h2 :id="`${uid}-title`">{{ t('downloadAsk') }}</h2>
          <ul>
            <li v-for="f in files" :key="f.id">
              <Icon name="clip" /><span class="pf-dl__name">{{ f.name }}</span><small>{{ fileSize(f.size) }}</small>
              <a v-if="!only" class="pf-btn" :href="f.url" :download="f.name" :aria-label="`${f.name} ${t('download')}`">{{ t('download') }}</a>
            </li>
          </ul>
          <footer>
            <button ref="first" type="button" class="pf-btn" @click="emit('close')">{{ t(only ? 'cancel' : 'close') }}</button>
            <a v-if="only" class="pf-btn pf-btn--primary" :href="only.url" :download="only.name" @click="emit('close')">{{ t('download') }}</a>
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style>
.pf-dl { position: fixed; inset: 0; z-index: 1000; display: grid; place-items: center; padding: 16px; background: rgb(0 12 30 / 0.45); }
.pf-dl__box { display: flex; flex-direction: column; width: min(420px, 100%); max-height: 100%; min-height: 0; padding: 24px; border-radius: var(--r-lg); background: var(--surface); box-shadow: var(--shadow-2); }
.pf-dl h2 { margin: 0 0 16px; font-size: 1.0625rem; font-weight: 700; letter-spacing: -0.01em; }
.pf-dl ul { list-style: none; margin: 0; padding: 4px 0; min-height: 0; overflow-y: auto; border-radius: var(--r-md); background: var(--gray-50); }
.pf-dl li { display: flex; align-items: center; gap: 8px; min-height: 48px; padding: 4px 8px 4px 14px; font-size: 0.875rem; }
.pf-dl li .icon { flex: none; width: 16px; height: 16px; color: var(--blue-500); }
.pf-dl__name { flex: 1; min-width: 0; font-weight: 500; overflow-wrap: anywhere; }
.pf-dl li small { flex: none; margin-right: 6px; color: var(--ink-3); font-variant-numeric: tabular-nums; }
.pf-dl footer { display: flex; justify-content: flex-end; gap: 8px; margin-top: 20px; }
@media (prefers-reduced-motion: no-preference) {
  .pf-dl-enter-active { transition: opacity 0.2s var(--quint); }
  .pf-dl-enter-active .pf-dl__box { transition: transform 0.28s var(--quint); }
  .pf-dl-enter-from { opacity: 0; }
  .pf-dl-enter-from .pf-dl__box { transform: translateY(12px); }
}
</style>
