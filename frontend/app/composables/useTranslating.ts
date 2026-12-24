/** 자동 번역이 지금 번역하고 있는 것 ('종류:id'). 번역하는 동안 관리 화면은 이것들을 흐리게 하고 잠근다 (서버도 거절한다) */
export function useTranslating() {
  const locked = useState<string[]>('translating', () => [])
  /** id 를 주지 않으면 그 종류 가운데 하나라도 번역 중인지 본다 */
  const isLocked = (kind: string, id?: number) => locked.value.some((t) => (id === undefined ? t.startsWith(`${kind}:`) : t === `${kind}:${id}`))
  /** 템플릿에 펼쳐 넣는다: v-bind="lockOf('portfolio', id)" */
  const lockOf = (kind: string, id?: number) => (isLocked(kind, id) ? { class: 'ad-locked', inert: true, 'data-locked': '' } : {})
  return { locked, isLocked, lockOf }
}
