import type { InjectionKey } from 'vue'
import type { PostCounts, Reactions, ReactionShow } from '~~/shared/types'

export interface ReactionStore {
  show: ComputedRef<ReactionShow>
  /** 아직 읽지 못했으면 undefined */
  of: (id: number) => PostCounts | undefined
  /** 글을 열었다고 알리고 조회수를 맞춘다 */
  viewed: (id: number) => Promise<void>
  /** 좋아요를 켜거나 끈다. 실패하면 이유(limit 등)를 던진다 */
  like: (id: number) => Promise<boolean>
  setComments: (id: number, n: number) => void
}
const KEY: InjectionKey<ReactionStore> = Symbol('reactions')
/** 공개 화면에서만 있다. 관리 화면의 미리보기와 정적 사이트에서는 null */
export const useReactions = () => inject(KEY, null)

/** 서버가 알려 준 이유 (limit, wrong 등) */
export const reasonOf = (e: unknown) => String((e as { data?: { reason?: string } } | null)?.data?.reason ?? '')

/** 조회수, 좋아요, 댓글 수. 자주 바뀌고 보는 사람마다 달라서, 화면이 열린 뒤 브라우저가 따로 읽는다 */
export function provideReactions(user: string, setting: () => ReactionShow | undefined): ReactionStore | null {
  if (useRuntimeConfig().public.staticSite) return null
  const posts = ref<Reactions>({})
  const opened = new Map<number, number>() // 이번에 연 글과 그때 받은 조회수
  const patch = (id: number, v: Partial<PostCounts>) => { posts.value[id] = { views: 0, likes: 0, comments: 0, liked: false, ...posts.value[id], ...v } }
  onMounted(async () => {
    const all = await $fetch<Reactions>(`/api/users/${encodeURIComponent(user)}/reactions`).catch(() => null)
    if (!all) return
    // 먼저 도착한 조회 알림의 숫자가 더 새것일 수 있다
    for (const [id, views] of opened) if (all[id]) all[id].views = Math.max(all[id].views, views)
    posts.value = all
  })
  const busy = new Set<number>()
  const store: ReactionStore = {
    show: computed(() => setting() ?? { views: false, likes: false, comments: false }),
    of: (id) => posts.value[id],
    async viewed(id) {
      if (opened.has(id)) return
      opened.set(id, 0)
      const r = await $fetch<{ views: number }>(`/api/posts/${id}/views`, { method: 'POST', body: {} }).catch(() => null)
      if (!r) return
      opened.set(id, r.views)
      if (posts.value[id]) patch(id, { views: r.views })
    },
    async like(id) {
      const now = posts.value[id]
      if (!now || busy.has(id)) return false
      const before = { likes: now.likes, liked: now.liked }, liked = !now.liked
      busy.add(id)
      patch(id, { liked, likes: Math.max(0, now.likes + (liked ? 1 : -1)) }) // 누르자마자 바뀌고, 답이 오면 맞춘다
      try {
        patch(id, await $fetch<{ likes: number; liked: boolean }>(`/api/posts/${id}/like`, { method: 'PUT', body: { liked } }))
        return liked
      } catch (e) { patch(id, before); throw e } finally { busy.delete(id) }
    },
    setComments: (id, comments) => { if (posts.value[id]) patch(id, { comments }) },
  }
  provide(KEY, store)
  return store
}
