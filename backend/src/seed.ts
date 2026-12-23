// 처음 시작할 때 채우기:
//  - profile 이 비어 있으면 seed/profile.yml
//  - portfolios 가 비어 있고 예전 표(legacy_projects)가 있으면 그 내용을 옮긴다
// 가입할 때 채우기: 새 사용자에게 목업 포트폴리오 1개 (addSample)
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type pg from 'pg'
import yaml from 'js-yaml'
import { pool } from './db.ts'
import { fromLegacyReadme } from './content.ts'
import { addOption, savePicks } from './options.ts'

const SAMPLE = 'sample-web-app'

async function insertPortfolio(db: Pick<pg.Pool, 'query'>, owner: number | null, v: ReturnType<typeof fromLegacyReadme>, thumbnail: Buffer) {
  const { rows: [p] } = await db.query<{ id: string }>(
    `INSERT INTO portfolios (title, sub_title, readme, readme_type, site_url, thumbnail, repository_url, created_by, updated_by)
     VALUES ($1, $2, $3, 'md', $4, $5, $6, $7, $7) RETURNING id`,
    [v.title, v.sub_title, v.readme, v.site_url, thumbnail.toString('base64'), v.repository_url, owner])
  const ids = [(await addOption(db, owner, 'category', '소프트웨어')).id]
  for (const kind of ['dev', 'design', 'infra'] as const) for (const name of v.skills[kind]) ids.push((await addOption(db, owner, kind, name)).id)
  await savePicks(db, p!.id, [...new Set(ids)])
}

/** 새로 가입한 사용자에게 목업 포트폴리오 1개를 만들어 준다 */
export async function addSample(db: Pick<pg.Pool, 'query'>, owner: number, dir: string) {
  const root = join(dir, 'projects', SAMPLE)
  await insertPortfolio(db, owner, fromLegacyReadme(await readFile(join(root, 'README.md'), 'utf8')), await readFile(join(root, 'thumbnail.webp')))
}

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
  if (state.portfolios || !state.legacy) return

  const legacy = await pool.query<{ readme: string; thumbnail: Buffer; updated_at: Date }>(
    'SELECT readme, thumbnail, updated_at FROM legacy_projects WHERE deleted_at IS NULL')
  const source = legacy.rows.map((r) => ({ readme: r.readme, thumbnail: r.thumbnail, updatedAt: r.updated_at }))
  if (!source.length) return

  // 화면은 최신 등록순(id 큰 것부터)이라, 지금 보이는 순서의 반대로 넣어 순서를 그대로 유지한다
  const items = source.map((s) => ({ ...s, v: fromLegacyReadme(s.readme) }))
    .sort((a, b) => (a.v.order ?? Infinity) - (b.v.order ?? Infinity) || (b.v.updated || b.updatedAt.toISOString()).localeCompare(a.v.updated || a.updatedAt.toISOString()))
    .reverse()
  // 아직 가입자가 없으면 주인 없이 넣고, 첫 가입자가 물려받는다 (server.ts 회원가입)
  const ownerId = (await pool.query<{ id: string | null }>('SELECT min(id) AS id FROM users WHERE NOT deleted')).rows[0]?.id
  const owner = ownerId ? Number(ownerId) : null
  for (const { v, thumbnail } of items) await insertPortfolio(pool, owner, v, thumbnail)
  console.log(`[seed] 예전 프로젝트 ${items.length}개를 portfolios 에 넣었어요`)
}
