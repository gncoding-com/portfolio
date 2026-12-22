// 처음 시작할 때 채우기:
//  - profile 이 비어 있으면 seed/profile.yml
//  - portfolios 가 비어 있으면: 예전 표(legacy_projects)가 있으면 그 내용을 옮기고, 없으면 seed/ 의 샘플을 넣는다
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import yaml from 'js-yaml'
import { pool } from './db.ts'
import { fromLegacyReadme } from './content.ts'

export async function seed(dir: string) {
  const { rows } = await pool.query<{ portfolios: number; profile: number; legacy: boolean }>(
    `SELECT (SELECT count(*) FROM portfolios)::int AS portfolios, (SELECT count(*) FROM profile)::int AS profile,
            to_regclass('legacy_projects') IS NOT NULL AS legacy`)
  const state = rows[0]!
  if (!state.profile) {
    const p = (yaml.load(await readFile(join(dir, 'profile.yml'), 'utf8')) ?? {}) as Record<string, string>
    await pool.query('INSERT INTO profile (id, name, intro, github, email) VALUES (1, $1, $2, $3, $4) ON CONFLICT DO NOTHING',
      [p.name ?? '', p.intro ?? '', p.github ?? '', p.email ?? ''])
  }
  if (state.portfolios) return

  let source: { readme: string; thumbnail: Buffer; updatedAt: Date }[] = []
  let from = ''
  if (state.legacy) {
    const legacy = await pool.query<{ readme: string; thumbnail: Buffer; updated_at: Date }>(
      'SELECT readme, thumbnail, updated_at FROM legacy_projects WHERE deleted_at IS NULL')
    source = legacy.rows.map((r) => ({ readme: r.readme, thumbnail: r.thumbnail, updatedAt: r.updated_at }))
    from = '예전 프로젝트'
  }
  if (!source.length && process.env.SEED_SAMPLES !== 'false') {
    const root = join(dir, 'projects')
    for (const name of await readdir(root)) {
      source.push({ readme: await readFile(join(root, name, 'README.md'), 'utf8'), thumbnail: await readFile(join(root, name, 'thumbnail.webp')), updatedAt: new Date() })
    }
    from = '샘플 프로젝트'
  }
  if (!source.length) return

  // 화면은 최신 등록순(id 큰 것부터)이라, 지금 보이는 순서의 반대로 넣어 순서를 그대로 유지한다
  const items = source.map((s) => ({ ...s, v: fromLegacyReadme(s.readme) }))
    .sort((a, b) => (a.v.order ?? Infinity) - (b.v.order ?? Infinity) || (b.v.updated || b.updatedAt.toISOString()).localeCompare(a.v.updated || a.updatedAt.toISOString()))
    .reverse()
  for (const { v, thumbnail } of items) {
    await pool.query(
      `INSERT INTO portfolios (title, sub_title, readme, readme_type, site_url, thumbnail, skills, repository_url, category)
       VALUES ($1, $2, $3, 'md', $4, $5, $6, $7, 'software')`,
      [v.title, v.sub_title, v.readme, v.site_url, thumbnail.toString('base64'), JSON.stringify(v.skills), v.repository_url])
  }
  console.log(`[seed] ${from} ${items.length}개를 portfolios 에 넣었어요`)
}
