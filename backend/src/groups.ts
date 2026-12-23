// 프로젝트 그룹(portfolio_groups)과, 그룹에 묶인 포트폴리오(portfolio_group_items). 읽기와 쓰기 모두 created_by 로 거른다.
import { pool } from './db.ts'
import { loadTranslations, localize, saveTranslations } from './translations.ts'
import type { AdminGroup, Lang, ProjectGroup, Translations } from './types.ts'

export const MAX_GROUP_TITLE = 60
export const MAX_GROUP_SUB = 200
interface GroupRow { id: string; title: string; sub_title: string }

/** 포트폴리오별로 속한 그룹 (열쇠: 포트폴리오 id) */
export async function groupsByPortfolio(owner: string, lang: Lang): Promise<Map<number, ProjectGroup>> {
  const { rows } = await pool.query<GroupRow & { portfolio_id: string }>(
    `SELECT x.portfolio_id, g.id, g.title, g.sub_title FROM portfolio_group_items x JOIN portfolio_groups g ON g.id = x.group_id
      WHERE g.created_by = $1 AND NOT g.deleted`, [owner])
  const tr = lang === 'ko' ? null : await loadTranslations('group', [...new Set(rows.map((r) => r.id))])
  return new Map(rows.map((row) => {
    const r = localize('group', row, tr?.get(Number(row.id)), lang)
    return [Number(r.portfolio_id), { id: Number(r.id), title: r.title, summary: r.sub_title }]
  }))
}

/** 관리 화면의 내 그룹 목록 (만든 순서). 휴지통에 있는 포트폴리오는 빼고 준다 */
export async function listGroups(owner: number): Promise<AdminGroup[]> {
  const { rows } = await pool.query<GroupRow & { project_ids: string[] }>(
    `SELECT g.id, g.title, g.sub_title,
            ARRAY(SELECT p.id FROM portfolio_group_items x JOIN portfolios p ON p.id = x.portfolio_id
                   WHERE x.group_id = g.id AND NOT p.deleted ORDER BY p.sort_order, p.id DESC) AS project_ids
       FROM portfolio_groups g WHERE g.created_by = $1 AND NOT g.deleted ORDER BY g.id`, [owner])
  const tr = await loadTranslations('group', rows.map((r) => r.id))
  return rows.map((r) => ({ id: Number(r.id), title: r.title, sub_title: r.sub_title, project_ids: r.project_ids.map(Number), translations: tr.get(Number(r.id))! }))
}

/** 그룹을 추가(id 없음)하거나 수정한다. 내 그룹이 아니면 null, 묶을 수 없는 포트폴리오가 있으면 'conflict' */
export async function saveGroup(owner: number, g: Omit<AdminGroup, 'translations'> & { translations: Translations | null }): Promise<number | null | 'conflict'> {
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    const { rows } = g.id
      ? await db.query<{ id: string }>(
        'UPDATE portfolio_groups SET title = $2, sub_title = $3, updated_by = $1, updated_at = now() WHERE id = $4 AND created_by = $1 AND NOT deleted RETURNING id', [owner, g.title, g.sub_title, g.id])
      : await db.query<{ id: string }>(
        'INSERT INTO portfolio_groups (created_by, updated_by, title, sub_title) VALUES ($1, $1, $2, $3) RETURNING id', [owner, g.title, g.sub_title])
    const id = rows[0]?.id
    if (!id) { await db.query('ROLLBACK'); return null }
    await saveTranslations(db, 'group', id, g.translations)
    // 휴지통에 있는 포트폴리오의 관계는 건드리지 않는다 (복구하면 그룹에 그대로 돌아온다)
    await db.query('DELETE FROM portfolio_group_items x USING portfolios p WHERE x.group_id = $1 AND p.id = x.portfolio_id AND NOT p.deleted', [id])
    const { rowCount } = await db.query(
      'INSERT INTO portfolio_group_items (group_id, portfolio_id) SELECT $1, id FROM portfolios WHERE id = ANY($2::bigint[]) AND created_by = $3 AND NOT deleted', [id, g.project_ids, owner])
    if (rowCount !== g.project_ids.length) { await db.query('ROLLBACK'); return 'conflict' }
    await db.query('COMMIT')
    return Number(id)
  } catch (e) {
    await db.query('ROLLBACK').catch(() => {})
    if ((e as { code?: string }).code === '23505') return 'conflict' // 이미 다른 그룹에 묶여 있다
    throw e
  } finally { db.release() }
}

/** 그룹만 지운다 (삭제 표시). 묶음은 풀리고 포트폴리오는 그대로 남는다 */
export async function deleteGroup(owner: number, id: string): Promise<boolean> {
  const { rowCount } = await pool.query(
    `WITH g AS (UPDATE portfolio_groups SET deleted = true, deleted_at = now(), deleted_by = $1 WHERE id = $2 AND created_by = $1 AND NOT deleted RETURNING id),
          x AS (DELETE FROM portfolio_group_items WHERE group_id IN (SELECT id FROM g))
     SELECT id FROM g`, [owner, id])
  return !!rowCount
}
