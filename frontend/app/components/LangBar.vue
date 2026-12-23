<script setup lang="ts">
// 공개 화면 맨 위의 파란 띠. 흐르는 문구를 누르면 문구는 오른쪽으로 빠지고, 왼쪽에서 국기가 흔들리며 들어온다. 국기를 누르면 그 언어로 바뀐다.
// 국기는 그림 파일로 둔다. Windows 의 브라우저는 국기 이모지를 KR 같은 글자로 보여 준다.
import type { Lang } from '~~/shared/types'
import cn from '~/assets/flags/cn.svg'
import de from '~/assets/flags/de.svg'
import jp from '~/assets/flags/jp.svg'
import kr from '~/assets/flags/kr.svg'
import us from '~/assets/flags/us.svg'

const FLAGS: Record<Lang, string> = { ko: kr, en: us, de, ja: jp, zh: cn }
const COPIES = 12 // 문구를 이만큼 이어 붙인 것 두 벌이 돈다. 한 벌이 4K 화면보다 길어야 빈틈이 없다
const CLOSE_MS = 1000 // 고른 국기를 잠깐 보여 준 뒤 문구로 돌아간다

const { lang, setLang } = useLang()
const t = useT()
const bar = ref<HTMLElement>()
const open = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(timer))

async function toggle(to: boolean) {
  clearTimeout(timer)
  if (open.value === to) return
  // 누른 버튼이 사라지므로, 키보드로 쓰던 사람이 이어서 쓸 수 있게 초점을 옮긴다
  const hadFocus = bar.value?.contains(document.activeElement)
  open.value = to
  await nextTick()
  if (hadFocus) bar.value?.querySelector<HTMLElement>(to ? '.pf-langbar__flag[aria-pressed="true"]' : '.pf-langbar__call')?.focus({ preventScroll: true })
}
function pick(l: Lang) {
  clearTimeout(timer)
  if (l !== lang.value) setLang(l)
  timer = setTimeout(() => toggle(false), CLOSE_MS)
}
</script>

<template>
  <section ref="bar" class="pf-langbar" :aria-label="t('language')">
    <Transition name="pf-langbar-call">
      <button v-if="!open" type="button" class="pf-langbar__call" lang="en" @click="toggle(true)">
        <span class="pf-langbar__track">
          <span v-for="n in COPIES * 2" :key="n" :aria-hidden="n > 1 || undefined">Click here to choose your language</span>
        </span>
      </button>
    </Transition>
    <Transition name="pf-langbar-flags">
      <ul v-if="open" class="pf-langbar__flags" @click.self="toggle(false)" @keydown.esc.stop="toggle(false)">
        <li v-for="(l, i) in LANGS" :key="l.value" :style="{ '--i': LANGS.length - 1 - i }">
          <button type="button" class="pf-langbar__flag" :lang="l.value" :aria-label="l.name" :aria-pressed="l.value === lang" @click="pick(l.value)">
            <img :src="FLAGS[l.value]" alt="" width="40" height="30"><span>{{ l.name }}</span>
          </button>
        </li>
      </ul>
    </Transition>
  </section>
</template>
