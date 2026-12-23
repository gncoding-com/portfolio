<script setup lang="ts" generic="T extends string">
// 글자와 아이콘만으로 된 둘 중 하나 고르기 토글 (메인의 리스트/그리드, 상세의 사이트(썸네일)/블로그).
// 켜진 쪽 글자가 커지고, 바꾸는 순간 파란색이 두 글자 전체를 한 번 가로지른다:
// 왼쪽 항목 → 오른쪽 항목이면 왼쪽 끝에서 오른쪽 끝으로(ltr), 반대면 오른쪽 끝에서 왼쪽 끝으로(rtl). 움직임은 CSS animation.
type IconName = InstanceType<typeof import('./Icon.vue').default>['$props']['name']
const props = defineProps<{ modelValue: T; options: readonly { value: T; label: string; icon?: IconName }[]; label: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: T] }>()

// 물결 순서에서 각 항목의 첫 칸 번호 (아이콘 1칸 + 글자 수)
const starts = computed(() => { let n = 0; return props.options.map((o) => { const s = n; n += (o.icon ? 1 : 0) + o.label.length; return s }) })
const last = computed(() => props.options.reduce((n, o) => n + (o.icon ? 1 : 0) + o.label.length, 0) - 1)
const wave = ref<'ltr' | 'rtl' | null>(null)
function pick(value: T) {
  if (value === props.modelValue) return
  const from = props.options.findIndex((o) => o.value === props.modelValue), to = props.options.findIndex((o) => o.value === value)
  wave.value = to > from ? 'ltr' : 'rtl'
  emit('update:modelValue', value)
}
</script>

<template>
  <div class="pf-view" role="group" :aria-label="props.label" :class="wave ? `is-wave-${wave}` : ''" :style="{ '--n': last }">
    <button v-for="(o, k) in props.options" :key="o.value" type="button" :aria-pressed="props.modelValue === o.value" :aria-label="o.label" @click="pick(o.value)">
      <span v-if="o.icon" class="pf-view__ch" :style="{ '--i': starts[k] }" aria-hidden="true"><Icon :name="o.icon" /></span>
      <span class="pf-view__label" aria-hidden="true"><span v-for="(ch, i) in o.label" :key="i" class="pf-view__ch" :style="{ '--i': starts[k]! + i + (o.icon ? 1 : 0) }">{{ ch }}</span></span>
    </button>
  </div>
</template>
