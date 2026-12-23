// 지금 백엔드에 있는 내용(상단 문구, 프로젝트, README, 썸네일·이미지)을 snapshot/ 에 굽는다.
// 정적 사이트(Netlify 등)는 백엔드 없이 이 스냅샷만으로 만들어진다.
// 사용: 백엔드를 띄운 상태에서  npm run snapshot -- <닉네임>   (다른 주소면 앞에 BACKEND_URL=http://...)
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const base = (process.env.BACKEND_URL || 'http://localhost:4000').replace(/\/$/, '')
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'snapshot')
const EXT = { 'image/webp': '.webp', 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/svg+xml': '.svg', 'image/avif': '.avif', 'video/mp4': '.mp4', 'video/webm': '.webm' }

const user = process.argv[2]
if (!user) throw new Error('닉네임을 적어 주세요: npm run snapshot -- <닉네임>')
const api = `${base}/api/users/${encodeURIComponent(user)}/projects`
const res = await fetch(api)
if (!res.ok) throw new Error(`${api} 응답 ${res.status}. 닉네임이 맞는지, 백엔드가 떠 있는지 확인해 주세요.`)
let json = await res.text()

await rm(join(out, 'media'), { recursive: true, force: true })
// 응답 안의 /media/... 주소를 모두 내려받고, 확장자가 없으면 붙인다 (정적 호스팅은 확장자로 파일 종류를 정한다)
const urls = [...new Set(json.match(/\/media\/[^"\\\s)<>]+/g) ?? [])]
for (const url of urls) {
  const r = await fetch(base + url)
  if (!r.ok) { console.warn(`건너뜀 (${r.status}): ${url}`); continue }
  let path = decodeURIComponent(url.split('?')[0])
  if (path.split('/').includes('..')) { console.warn(`건너뜀 (경로): ${url}`); continue }
  const type = (r.headers.get('content-type') ?? '').split(';')[0].trim()
  if (!/\.[a-z0-9]+$/i.test(path)) path += EXT[type] ?? ''
  const file = join(out, path)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, Buffer.from(await r.arrayBuffer()))
  json = json.split(url).join(encodeURI(path))
}
await mkdir(out, { recursive: true })
await writeFile(join(out, 'projects.json'), JSON.stringify(JSON.parse(json), null, 2) + '\n')
console.log(`스냅샷 완료: 프로젝트 ${JSON.parse(json).projects.length}개, 파일 ${urls.length}개 → snapshot/`)
