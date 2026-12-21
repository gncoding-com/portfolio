// 프로젝트 테이블이 비어 있으면 seed/ 의 샘플 프로젝트와 프로필을 넣는다
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import yaml from 'js-yaml'
import { pool } from './db.ts'

export async function seed(dir: string) {
  const { rows } = await pool.query('SELECT (SELECT count(*) FROM projects)::int AS projects, (SELECT count(*) FROM profile)::int AS profile')
  if (!rows[0].profile) {
    const p = (yaml.load(await readFile(join(dir, 'profile.yml'), 'utf8')) ?? {}) as Record<string, string>
    await pool.query('INSERT INTO profile (id, name, intro, github, email) VALUES (1, $1, $2, $3, $4) ON CONFLICT DO NOTHING',
      [p.name ?? '', p.intro ?? '', p.github ?? '', p.email ?? ''])
  }
  if (rows[0].projects || process.env.SEED_SAMPLES === 'false') return
  const root = join(dir, 'projects')
  for (const slug of await readdir(root)) {
    const readme = await readFile(join(root, slug, 'README.md'), 'utf8')
    const thumb = await readFile(join(root, slug, 'thumbnail.webp'))
    await pool.query('INSERT INTO projects (slug, readme, thumbnail) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [slug, readme, thumb])
  }
  console.log('[seed] 샘플 프로젝트를 넣었어요')
}
