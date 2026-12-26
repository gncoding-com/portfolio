<script setup lang="ts">
// 공개 화면 맨 위의 파란 띠. 흐르는 문구를 누르면 문구는 오른쪽으로 빠지고, 왼쪽에서 국기가 흔들리며 들어온다.
// 이미 고른 사람이 자리의 국기(LangFlag)로 띠를 열면 문구 없이 국기부터 나온다.
// 국기를 누르면 곧바로 폭죽이 터지며 언어가 바뀌고, 띠가 접히는 동안 국기는 제 자리(LangFlag)로 날아간다.
import { gsap } from 'gsap'
import type { Lang } from '~~/shared/types'

const COPIES = LANGS.length * 2 // 문구와 국기를 이만큼 이어 붙인 것 두 벌이 돈다. 한 벌이 4K 화면보다 길어야 빈틈이 없고, 언어 수의 배수여야 이음매에서 국기 순서가 이어진다
const FOLD_MS = 500 // 띠가 접히는 시간. main.css 의 --bar-h 전환과 같다
const FLY = 0.85 // 국기가 날아가는 시간(초)

const { lang, setLang } = useLang()
const { shown, seat, close } = useLangBar()
const t = useT()
const bar = ref<HTMLElement>()
const open = ref(false)
const picked = ref<Lang | null>(null) // 방금 골라서 날아가는 국기. 띠에서는 감춘다
const direct = computed(() => seat.value === 'taken') // 문구를 거치지 않는다
watch(shown, (on) => { if (on) { open.value = direct.value; picked.value = null } })

const flagSeat = () => document.querySelector<HTMLElement>('.pf-langflag')

async function toggle(to: boolean) {
  if (open.value === to || picked.value) return
  if (!to && direct.value) { close(); flagSeat()?.focus({ preventScroll: true }); return }
  // 누른 버튼이 사라지므로, 키보드로 쓰던 사람이 이어서 쓸 수 있게 초점을 옮긴다
  const hadFocus = bar.value?.contains(document.activeElement)
  open.value = to
  await nextTick()
  if (hadFocus) bar.value?.querySelector<HTMLElement>(to ? '.pf-langbar__flag[aria-pressed="true"]' : '.pf-langbar__call')?.focus({ preventScroll: true })
}

let flight: gsap.core.Tween | null = null
onBeforeUnmount(() => flight?.progress(1))

function pick(l: Lang, e: MouseEvent) {
  if (picked.value) return
  const img = (e.currentTarget as HTMLElement).querySelector('img')!
  const r = img.getBoundingClientRect()
  const from = { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  setLang(l) // 새 글을 받아 오는 것을 기다리지 않는다
  picked.value = l
  close()
  if (prefersReducedMotion()) { seat.value = 'taken'; nextTick(() => flagSeat()?.focus({ preventScroll: true })); return }

  seat.value = 'waiting'
  const fx = createPixelBurst(['#ffffff', '#c9e2ff', '#64a8ff', '#1b64da', ...FLAGS[l].colors])
  fx.burst(from.x, from.y)
  const el = document.createElement('img')
  el.src = FLAGS[l].src
  el.alt = ''
  el.className = 'pf-langfly'
  document.body.appendChild(el)
  const p = { v: 0 }
  const place = () => {
    // 띠가 접히면서 화면이 올라가므로, 내려앉을 자리를 매번 다시 잰다
    const s = flagSeat()?.querySelector('img')?.getBoundingClientRect()
    const to = s ? { x: s.left + s.width / 2, y: s.top + s.height / 2, k: s.width / 32 } : { ...from, k: 1 }
    const v = p.v, arc = Math.sin(Math.PI * v)
    const x = from.x + (to.x - from.x) * v, y = from.y + (to.y - from.y) * v + arc * 56
    gsap.set(el, { x: x - 16, y: y - 12, scale: 1 + (to.k - 1) * v + arc * 0.45, rotation: Math.sin(v * Math.PI * 4) * 14 * (1 - v) })
    if (v > 0.05 && v < 0.95) fx.trail(x, y)
  }
  place()
  flight = gsap.to(p, {
    v: 1, duration: FLY, ease: 'sine.inOut', onUpdate: place,
    onComplete: () => {
      flight = null
      el.remove()
      seat.value = 'taken'
      const s = flagSeat()?.getBoundingClientRect()
      if (s) fx.burst(s.left + s.width / 2, s.top + s.height / 2, 0.4)
      fx.end()
      nextTick(() => { if (document.activeElement === document.body) flagSeat()?.focus({ preventScroll: true }) })
    },
  })
}
</script>

<template>
  <Transition name="pf-langbar" :duration="FOLD_MS">
    <section v-if="shown" ref="bar" class="pf-langbar" :aria-label="t('language')">
      <Transition name="pf-langbar-call">
        <button v-if="!open" type="button" class="pf-langbar__call" lang="en" @click="toggle(true)">
          <span class="pf-langbar__track">
            <span v-for="n in COPIES * 2" :key="n" :aria-hidden="n > 1 || undefined">Click here to choose your language<img :src="FLAGS[LANGS[(n - 1) % LANGS.length]!.value].src" alt="" width="32" height="24"></span>
          </span>
        </button>
      </Transition>
      <Transition name="pf-langbar-flags">
        <ul v-if="open" class="pf-langbar__flags" :class="{ 'is-direct': direct }" @click.self="toggle(false)" @keydown.esc.stop="toggle(false)">
          <li v-for="(l, i) in LANGS" :key="l.value" :style="{ '--i': LANGS.length - 1 - i }">
            <button type="button" class="pf-langbar__flag" :class="{ 'is-gone': l.value === picked }" :lang="l.value" :aria-label="l.name" :aria-pressed="l.value === lang" @click="pick(l.value, $event)">
              <img :src="FLAGS[l.value].src" alt="" width="32" height="24"><span>{{ l.name }}</span>
            </button>
          </li>
        </ul>
      </Transition>
    </section>
  </Transition>
</template>
