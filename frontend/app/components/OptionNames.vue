<script setup lang="ts">
// 관리 화면의 분류·기술 이름 번역. 선택지마다 한 번만 넣으면 그 선택지를 고른 모든 포트폴리오에 쓰인다.
// 비워 두면 영어, 그것도 없으면 원래 이름이 나오므로 Vue, Docker 같은 이름은 그대로 두면 된다.
import type { OptionKind, Options, TrLang } from '~~/shared/types'

const props = defineProps<{ options: Options; handleAuth: (e: unknown) => boolean }>()
const emit = defineEmits<{ changed: [] }>()
const { lockOf } = useTranslating()

type Names = Record<TrLang, Record<number, string>>
const blank = (): Names => ({ en: {}, de: {}, ja: {}, zh: {} })
const KINDS: { kind: OptionKind; label: string }[] = [{ kind: 'category', label: '분류' }, { kind: 'dev', label: '개발' }, { kind: 'design', label: '디자인' }, { kind: 'infra', label: '인프라' }]
const lang = ref<TrLang>('en')
const names = reactive(blank())
let saved = blank()
const state = reactive({ busy: false, saved: false, errors: [] as string[] })
const kinds = computed(() => KINDS.filter((k) => props.options[k.kind].length))
const all = computed(() => KINDS.flatMap((k) => props.options[k.kind]))
const states = computed(() => Object.fromEntries(TR_LANGS.map((l) => {
  const filled = (o: { id: number }) => !!names[l][o.id]?.trim()
  const need = all.value.filter((o) => needsTranslation(o.name))
  return [l, need.length && need.every(filled) ? 'done' : all.value.some(filled) ? 'part' : 'none']
})) as Record<TrLang, FillState>)

function fail(e: unknown) { if (!props.handleAuth(e)) state.errors = errorList(e) }
const read = async (): Promise<Names> => ({ ...blank(), ...await adminFetch<Partial<Names>>('/api/admin/options/names') })
onMounted(async () => {
  try {
    saved = await read()
    Object.assign(names, structuredClone(saved))
  } catch (e) { fail(e) }
})
/** 자동 번역이 저장한 이름을 빈 칸에 채운다. 쓰던 이름은 그대로 둔다 */
async function refill() {
  try {
    saved = await read()
    for (const l of TR_LANGS) for (const [id, name] of Object.entries(saved[l])) if (!names[l][Number(id)]?.trim()) names[l][Number(id)] = name
  } catch (e) { fail(e) }
}
defineExpose({ refill })
async function save() {
  state.busy = true; state.saved = false; state.errors = []
  try {
    for (const l of TR_LANGS) {
      // 바뀐 것만 보낸다
      const changed = Object.fromEntries(all.value.filter((o) => (names[l][o.id] ?? '').trim() !== (saved[l][o.id] ?? '')).map((o) => [o.id, (names[l][o.id] ?? '').trim()]))
      if (!Object.keys(changed).length) continue
      await adminFetch('/api/admin/options/names', { method: 'PUT', body: { lang: l, names: changed } })
      saved[l] = { ...saved[l], ...changed }
    }
    state.saved = true
    emit('changed')
  } catch (e) { fail(e) } finally { state.busy = false }
}
</script>

<template>
  <section class="ad-section" aria-labelledby="names-title">
    <h2 id="names-title">분류·기술 이름 번역</h2>
    <p v-if="!all.length" class="ad-trash__empty">포트폴리오 폼에서 분류나 기술을 추가하면 여기에서 번역할 수 있어요.</p>
    <form v-else class="ad-card ad-stack" v-bind="lockOf('option')" @submit.prevent="save" @input="state.saved = false">
      <div class="ad-langbar"><LangTabs v-model="lang" :langs="TR_LANGS" :states="states" label="번역할 언어" /><small class="ad-muted">비워 두면 영어, 그것도 없으면 원래 이름으로 보여요.</small></div>
      <fieldset v-for="k in kinds" :key="k.kind" class="ad-names">
        <legend>{{ k.label }}</legend>
        <label v-for="o in options[k.kind]" :key="o.id" class="ad-field"><span>{{ o.name }}</span><input v-model="names[lang][o.id]" maxlength="40" :placeholder="lang !== 'en' && names.en[o.id] || o.name" :lang="lang"></label>
      </fieldset>
      <ul v-if="state.errors.length" class="ad-errors" role="alert"><li v-for="e in state.errors" :key="e">{{ e }}</li></ul>
      <div class="ad-actions">
        <span v-if="state.saved" class="ad-ok" role="status">저장했어요</span>
        <button class="pf-btn pf-btn--primary ad-submit" :disabled="state.busy">{{ state.busy ? '저장하는 중…' : '이름 저장' }}</button>
      </div>
    </form>
  </section>
</template>

<style>
.ad-names { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 10px 16px; min-width: 0; margin: 0; padding: 0; border: 0; }
.ad-names legend { padding: 0; margin-bottom: 6px; font-weight: 600; font-size: 0.875rem; color: var(--ink-2); }
.ad-names .ad-field > span { font-weight: 400; color: var(--ink-3); overflow-wrap: anywhere; }
</style>
