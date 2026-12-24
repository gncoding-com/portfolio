/** 좋아요를 누른 하트에서 터지는 작은 픽셀 폭죽 */
export function likeBurst(icon: Element, size: number) {
  if (prefersReducedMotion()) return
  const r = icon.getBoundingClientRect()
  const fx = createPixelBurst(['#c9e2ff', '#64a8ff', '#3182f6', '#1b64da'])
  fx.burst(r.left + r.width / 2, r.top + r.height / 2, size)
  fx.end()
}
