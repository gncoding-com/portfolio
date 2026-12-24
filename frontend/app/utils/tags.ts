// 댓글의 태그. 내용에 적힌 "@ID" 가 같은 층(루트끼리, 한 댓글의 답글끼리)에 있는 작성자면 그 댓글을 가리키는 태그가 된다.
export interface Tag { id: number; author: string }
type Item = { id: number; parent_id: number | null; author: string; deleted: boolean }

/** 태그할 수 있는 작성자. ID 가 같으면 하나로 묶고, before 보다 먼저 쓴 것 가운데 가장 가까운 댓글을 가리킨다 */
export function taggable(list: Item[], parent: number | null, before = Infinity): Tag[] {
  const found = new Map<string, Tag>()
  for (const c of [...list].sort((a, b) => a.id - b.id)) {
    if (c.deleted || c.parent_id !== parent || c.id === before) continue
    if (c.id < before || !found.has(c.author)) found.set(c.author, { id: c.id, author: c.author })
  }
  return [...found.values()]
}
/** 내용을 글자와 태그로 나눈다. ID 에 빈칸이 있을 수 있어 아는 ID 와 견주고, 긴 ID 부터 찾는다 */
export function splitTags(text: string, people: Tag[]): (string | Tag)[] {
  if (!people.length || !text.includes('@')) return [text]
  const names = people.map((p) => p.author).sort((a, b) => b.length - a.length).map((n) => n.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&'))
  const parts = text.split(new RegExp(`(?<![A-Za-z0-9_.])@(${names.join('|')})(?![A-Za-z0-9_])`, 'u'))
  return parts.map((s, i) => (i % 2 ? people.find((p) => p.author === s)! : s)).filter((s) => s !== '')
}
