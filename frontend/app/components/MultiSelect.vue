<script setup lang="ts">
// 여러 개를 고르는 칸 (분류, 기술). 고른 항목은 태그로 쌓이고, + 버튼으로 선택지를 바로 추가한다.
// 선택지의 추가와 삭제는 부모가 서버에 저장한다 (add, remove). 고른 결과는 v-model 로만 바뀌고 폼을 저장할 때 반영된다.
import type { Option } from '~~/shared/types'

const props = defineProps<{
  modelValue: Option[]
  options: Option[]
  label: string
  required?: boolean
  add: (name: string) => Promise<Option>
  remove: (option: Option) => Promise<void>
}>()
const emit = defineEmits<{ 'update:modelValue': [value: Option[]] }>()

const id = useId()
const root = ref<HTMLElement>()
const toggleEl = ref<HTMLButtonElement>()
const nameEl = ref<HTMLInputElement>()
const open = ref(false)
const adding = ref(false)
const name = ref('')
const busy = ref(false)
const error = ref('')

const isOn = (o: Option) => props.modelValue.some((v) => v.id === o.id)
const unpick = (o: Option) => emit('update:modelValue', props.modelValue.filter((v) => v.id !== o.id))
const pick = (o: Option) => { if (!isOn(o)) emit('update:modelValue', [...props.modelValue, o]) }

function show() { open.value = true; error.value = '' }
function close(focus = false) {
  open.value = false; adding.value = false; name.value = ''; error.value = ''
  if (focus) toggleEl.value?.focus()
}
async function startAdd() {
  show()
  adding.value = true
  await nextTick()
  nameEl.value?.focus()
}
async function submit() {
  const v = name.value.trim()
  if (!v || busy.value) return
  busy.value = true; error.value = ''
  try {
    pick(await props.add(v))
    name.value = ''
  } catch (e) { error.value = errorList(e)[0] ?? '' } finally { busy.value = false }
  await nextTick()
  nameEl.value?.focus()
}
// 한글을 조합하는 중의 Enter 는 글자를 확정하는 것이므로 추가로 보지 않는다
function onNameEnter(e: KeyboardEvent) { if (!e.isComposing) submit() }
async function removeOption(o: Option) {
  if (busy.value) return
  busy.value = true; error.value = ''
  try { await props.remove(o); unpick(o) } catch (e) { error.value = errorList(e)[0] ?? '' } finally { busy.value = false }
}

// 위아래 화살표로 목록의 체크 칸을 오간다 (Space 로 선택)
function move(d: number) {
  const boxes = [...(root.value?.querySelectorAll<HTMLInputElement>('.ad-ms__row input') ?? [])]
  if (!boxes.length) return
  const i = boxes.indexOf(document.activeElement as HTMLInputElement)
  boxes[i < 0 ? 0 : Math.min(Math.max(i + d, 0), boxes.length - 1)]!.focus()
}
async function onArrow(d: number) {
  if (!open.value) { show(); await nextTick() }
  move(d)
}
const onOutside = (e: Event) => { if (open.value && !root.value?.contains(e.target as Node)) close() }
onMounted(() => { document.addEventListener('pointerdown', onOutside); document.addEventListener('focusin', onOutside) })
onBeforeUnmount(() => { document.removeEventListener('pointerdown', onOutside); document.removeEventListener('focusin', onOutside) })
</script>

<template>
  <div ref="root" class="ad-ms" role="group" :aria-labelledby="`${id}-label`" @keydown.esc.stop="close(true)" @keydown.down.prevent="onArrow(1)" @keydown.up.prevent="onArrow(-1)">
    <span :id="`${id}-label`" class="ad-ms__label">{{ label }} <em v-if="required">필수</em></span>
    <div class="ad-ms__line">
      <div class="ad-ms__box" :class="{ 'is-open': open }">
        <!-- 칸 전체가 여닫는 버튼이고, 태그는 그 위에 놓인다 -->
        <button ref="toggleEl" type="button" class="ad-ms__toggle" :aria-expanded="open" :aria-controls="`${id}-panel`" :aria-label="`${label} 목록 ${open ? '닫기' : '열기'}`" @click="open ? close() : show()">
          <Icon name="collapse" />
        </button>
        <span v-if="!modelValue.length" class="ad-ms__empty">골라 주세요</span>
        <span v-for="o in modelValue" :key="o.id" class="ad-ms__tag">{{ o.name }}<button type="button" :aria-label="`${o.name} 빼기`" @click="unpick(o)"><Icon name="close" /></button></span>
      </div>
      <button type="button" class="ad-ms__plus" :aria-label="`${label} 선택지 추가`" @click="startAdd"><Icon name="plus" /></button>
    </div>

    <div v-if="open" :id="`${id}-panel`" class="ad-ms__panel">
      <ul v-if="options.length" class="ad-ms__list">
        <li v-for="o in options" :key="o.id" class="ad-ms__row">
          <label><input type="checkbox" :checked="isOn(o)" @change="isOn(o) ? unpick(o) : pick(o)" @keydown.enter.prevent="isOn(o) ? unpick(o) : pick(o)"><span>{{ o.name }}</span></label>
          <button type="button" class="ad-ms__del" :disabled="busy" :aria-label="`${o.name} 선택지 삭제`" title="목록에서 삭제" @click="removeOption(o)"><Icon name="close" /></button>
        </li>
      </ul>
      <p v-else-if="!adding" class="ad-ms__none">선택지가 없어요. + 버튼으로 추가해 주세요.</p>
      <div v-if="adding" class="ad-ms__add">
        <input ref="nameEl" v-model="name" type="text" maxlength="40" :aria-label="`새 ${label} 이름`" placeholder="새 이름" @keydown.enter.prevent="onNameEnter">
        <button type="button" class="pf-btn" :disabled="busy || !name.trim()" @click="submit"><Icon name="plus" />추가</button>
      </div>
      <p v-if="error" class="ad-ms__error" role="alert">{{ error }}</p>
    </div>
  </div>
</template>

<style>
.ad-ms { position: relative; display: grid; gap: 6px; align-content: start; min-width: 0; }
.ad-ms__label { font-weight: 600; font-size: 0.8125rem; color: var(--ink-2); }
.ad-ms__label em { font-style: normal; color: var(--blue-700); font-size: 0.75rem; margin-left: 6px; }
.ad-ms__line { display: flex; gap: 8px; align-items: flex-start; }
.ad-ms__box { position: relative; flex: 1; min-width: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 4px; min-height: 38px; padding: 5px 34px 5px 6px; border: 1px solid var(--gray-300); border-radius: var(--r-sm); background: var(--surface); transition: border-color 0.2s var(--quint), box-shadow 0.2s var(--quint); }
.ad-ms__box:hover { border-color: var(--gray-400); }
.ad-ms__box.is-open, .ad-ms__box:has(.ad-ms__toggle:focus-visible) { border-color: var(--blue-500); box-shadow: 0 0 0 3px var(--blue-100); }
.ad-ms__toggle { position: absolute; inset: 0; border: 0; border-radius: inherit; background: none; color: var(--gray-500); cursor: pointer; outline: none; }
.ad-ms__toggle .icon { position: absolute; right: 10px; top: 10px; width: 16px; height: 16px; rotate: 180deg; transition: rotate 0.2s var(--quint); }
.ad-ms__box.is-open .ad-ms__toggle .icon { rotate: 0deg; }
.ad-ms__empty { padding-left: 6px; font-size: 0.875rem; color: var(--gray-500); pointer-events: none; }
.ad-ms__tag { position: relative; display: inline-flex; align-items: center; max-width: 100%; padding: 0 2px 0 8px; min-height: 26px; border-radius: var(--r-sm); background: var(--gray-100); color: var(--gray-700); font-size: 0.8125rem; font-weight: 500; overflow-wrap: anywhere; }
.ad-ms__tag button, .ad-ms__del { display: grid; place-items: center; flex: none; width: 24px; height: 24px; padding: 0; border: 0; border-radius: var(--r-sm); background: none; color: var(--gray-500); cursor: pointer; transition: color 0.2s var(--quint); }
.ad-ms__tag button:hover, .ad-ms__del:hover { color: var(--red-500); }
.ad-ms__tag .icon, .ad-ms__del .icon { width: 13px; height: 13px; }
.ad-ms__plus { display: grid; place-items: center; flex: none; width: 38px; height: 38px; padding: 0; border: 1px solid var(--gray-300); border-radius: var(--r-sm); background: var(--surface); color: var(--blue-500); cursor: pointer; transition: border-color 0.2s var(--quint), background-color 0.2s var(--quint); }
.ad-ms__plus:hover { border-color: var(--blue-500); background: var(--blue-50); }
.ad-ms__plus .icon { width: 17px; height: 17px; }
.ad-ms__panel { position: absolute; z-index: 20; top: calc(100% + 6px); left: 0; right: 0; padding: 6px; border-radius: var(--r-md); background: var(--surface); box-shadow: 0 0 0 1px var(--line), var(--shadow-2); }
.ad-ms__list { list-style: none; margin: 0; padding: 0; max-height: 228px; overflow-y: auto; }
.ad-ms__row { display: flex; align-items: center; border-radius: var(--r-sm); }
.ad-ms__row:hover, .ad-ms__row:focus-within { background: var(--gray-50); }
.ad-ms__row label { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; padding: 8px; font-size: 0.875rem; color: var(--ink); cursor: pointer; overflow-wrap: anywhere; }
.ad-ms__row input { flex: none; width: 16px; height: 16px; margin: 0; accent-color: var(--blue-500); cursor: pointer; }
.ad-ms__del { width: 32px; height: 32px; }
.ad-ms__none { margin: 0; padding: 8px; font-size: 0.8125rem; color: var(--ink-3); }
.ad-ms__add { display: flex; gap: 6px; align-items: center; padding: 6px 2px 2px; }
.ad-ms__list + .ad-ms__add { margin-top: 6px; border-top: 1px solid var(--line); padding-top: 8px; }
.ad-ms__add input { flex: 1; min-width: 0; height: 34px; padding: 0 10px; font: inherit; font-size: 0.875rem; color: var(--ink); background: var(--surface); border: 1px solid var(--gray-300); border-radius: var(--r-sm); }
.ad-ms__add input:focus { outline: none; border-color: var(--blue-500); box-shadow: 0 0 0 3px var(--blue-100); }
.ad-ms__error { margin: 6px 2px 2px; font-size: 0.8125rem; font-weight: 500; color: var(--red-500); }
</style>
