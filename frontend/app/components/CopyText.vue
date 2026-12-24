<script setup lang="ts">
// 메일이나 주소: 누르면 복사하고, 디지털 폭죽과 함께 "복사되었습니다." 말풍선을 잠깐 띄운다.
const props = defineProps<{ text: string; icon: 'mail' | 'link' }>()
const { lang } = useLang()
const t = useT()
const SHOW_MS = 1800
const note = ref('')
let timer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(timer))

async function copy(text: string) {
  try { await navigator.clipboard.writeText(text); return true } catch { /* https 가 아니거나 권한이 없으면 예전 방식으로 */ }
  const el = document.createElement('textarea')
  el.value = text
  el.readOnly = true
  el.style.cssText = 'position:fixed;top:0;opacity:0'
  const before = document.activeElement as HTMLElement | null
  document.body.appendChild(el)
  el.select()
  let done = false
  try { done = document.execCommand('copy') } catch { /* 복사할 수 없는 브라우저 */ }
  el.remove()
  before?.focus({ preventScroll: true })
  return done
}

async function onClick(e: MouseEvent) {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const done = await copy(props.text)
  note.value = done ? t('copied') : t('copyFailed')
  clearTimeout(timer)
  timer = setTimeout(() => { note.value = '' }, SHOW_MS)
  if (!done || prefersReducedMotion()) return
  // 키보드로 누르면 좌표가 없으므로 글자 가운데에서 터진다
  const fx = createPixelBurst(['#c9e2ff', '#64a8ff', '#3182f6', '#1b64da', ...FLAGS[lang.value].colors])
  if (e.detail) fx.burst(e.clientX, e.clientY)
  else fx.burst(r.left + r.width / 2, r.top + r.height / 2)
  fx.end()
}
</script>

<template>
  <span class="pf-mail">
    <button type="button" :aria-label="`${text}, ${t('copyMail')}`" @click="onClick"><Icon :name="icon" />{{ text }}</button>
    <span role="status"><Transition name="pf-copied"><span v-if="note" class="pf-copied">{{ note }}</span></Transition></span>
  </span>
</template>
