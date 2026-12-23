/** 모달의 공통 동작: 떠 있는 동안 뒤 화면을 inert 로 막고, Esc 로 닫고, 닫히면 열었던 곳으로 초점을 돌려준다 */
export function useModal(close: () => void, focusFirst: () => void) {
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); close() } }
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
    focusFirst()
  })
  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKey)
    document.documentElement.style.paddingRight = ''
    document.documentElement.style.overflow = ''
    app?.removeAttribute('inert')
    opener?.focus({ preventScroll: true })
  })
}
