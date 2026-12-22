// 본문 안의 구성도(<pre class="mermaid">)를 그린다. README 와 작업일지가 같이 쓴다.
export async function drawMermaidIn(root: HTMLElement | null | undefined) {
  if (!root) return
  const nodes = root.querySelectorAll<HTMLElement>('pre.mermaid:not([data-processed])')
  if (!nodes.length) return
  const { default: mermaid } = await import('mermaid')
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    fontFamily: 'Pretendard Variable, Pretendard, sans-serif',
    themeVariables: { primaryColor: '#ffffff', primaryBorderColor: '#d1d6db', primaryTextColor: '#191f28', lineColor: '#8b95a1', fontSize: '14px' },
  })
  await mermaid.run({ nodes: Array.from(nodes) })
}
