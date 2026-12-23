// 별자리 커서(plugins/cursor-trail.client.ts)와 본문 iframe(HtmlBody.vue)이 함께 쓰는 것
/** 클릭이나 hover 효과가 있는 요소 */
export const HOT = 'a[href], button:not(:disabled), summary, label, input:not(:disabled), [role="button"], [tabindex]:not([tabindex="-1"]):not(li), .pf-badge'
/** 글자를 입력하는 칸: 여기서는 기본 포인터가 필요하다 */
export const FIELD = 'textarea, select, input:not([type="file"]):not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"])'
/** iframe 안에서 온 포인터. 자리는 바깥 화면 기준, at 은 움직인 시각(ms). null 이면 iframe 밖으로 나갔다는 뜻 */
export type FramePointer = { x: number; y: number; hot: boolean; field: boolean; at: number } | null
export const FRAME_POINTER = 'pf-frame-pointer'
