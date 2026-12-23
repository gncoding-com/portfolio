-- 분류와 기술(개발·디자인·인프라)을 여러 개 고른다. 선택지는 사용자마다 따로 가진다 (options.created_by).
-- 포트폴리오가 고른 결과는 portfolio_options 에 담는다. 예전 컬럼 portfolios.category, skills 는 남겨 두지만 더는 쓰지 않는다.
CREATE TABLE options (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted    boolean NOT NULL DEFAULT false,
  created_by bigint REFERENCES users(id),   -- 선택지 주인. 가입자가 없을 때 넣은 샘플만 비어 있고, 첫 가입자가 물려받는다
  updated_by bigint REFERENCES users(id),
  deleted_by bigint REFERENCES users(id),

  kind       text NOT NULL CHECK (kind IN ('category', 'dev', 'design', 'infra')),
  name       text NOT NULL CHECK (name <> '' AND length(name) <= 40),

  CONSTRAINT options_deleted_pair CHECK (deleted = (deleted_at IS NOT NULL))
);
-- 같은 사용자, 같은 종류 안에서는 이름이 겹치지 않는다 (지우지 않은 것끼리, 대소문자 구분 없음)
CREATE UNIQUE INDEX options_live_key ON options (created_by, kind, lower(name)) NULLS NOT DISTINCT WHERE NOT deleted;

CREATE TABLE portfolio_options (
  portfolio_id bigint NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  option_id    bigint NOT NULL REFERENCES options(id),
  sort_order   integer NOT NULL DEFAULT 0,   -- 고른 순서
  PRIMARY KEY (portfolio_id, option_id)
);
CREATE INDEX portfolio_options_option_idx ON portfolio_options (option_id);

-- 사이트가 사용자마다 따로(/<닉네임>) 열리므로 연락처도 사용자마다 가진다. 지금 값은 가장 먼저 가입한 사용자에게 옮긴다.
ALTER TABLE users
  ADD COLUMN github        text NOT NULL DEFAULT '',
  ADD COLUMN contact_email text NOT NULL DEFAULT '';
UPDATE users u SET github = p.github, contact_email = p.email
  FROM profile p
 WHERE p.id = 1 AND u.id = (SELECT min(id) FROM users WHERE NOT deleted);

-- 만든 사람이 비어 있는 포트폴리오(샘플, 예전 데이터)는 가장 먼저 가입한 사용자의 것으로 한다
UPDATE portfolios SET created_by = (SELECT min(id) FROM users WHERE NOT deleted) WHERE created_by IS NULL;

-- 기본 분류
INSERT INTO options (created_by, updated_by, kind, name)
SELECT u.id, u.id, 'category', d.name
  FROM users u CROSS JOIN (VALUES (1, '소프트웨어'), (2, '디자인'), (3, '하드웨어')) AS d(n, name)
 ORDER BY u.id, d.n;

-- 지금 값 옮기기 (휴지통에 있는 것도 함께)
CREATE TEMP TABLE picked ON COMMIT DROP AS
SELECT p.id AS portfolio_id, p.created_by AS owner, 'category' AS kind, 0 AS n,
       CASE p.category WHEN 'software' THEN '소프트웨어' WHEN 'design' THEN '디자인' WHEN 'hardware' THEN '하드웨어' ELSE left(trim(p.category), 40) END AS name
  FROM portfolios p
UNION ALL
SELECT p.id, p.created_by, k.kind, s.n::int, left(trim(s.name), 40)
  FROM portfolios p
 CROSS JOIN (VALUES ('dev'), ('design'), ('infra')) AS k(kind)
 CROSS JOIN LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(p.skills -> k.kind) = 'array' THEN p.skills -> k.kind ELSE '[]'::jsonb END) WITH ORDINALITY AS s(name, n);
DELETE FROM picked WHERE name = '';

INSERT INTO options (created_by, updated_by, kind, name)
SELECT owner, owner, kind, name
  FROM (SELECT DISTINCT ON (owner, kind, lower(name)) owner, kind, name, portfolio_id, n
          FROM picked ORDER BY owner, kind, lower(name), portfolio_id, n) f
 ORDER BY portfolio_id, kind, n
ON CONFLICT DO NOTHING;

INSERT INTO portfolio_options (portfolio_id, option_id, sort_order)
SELECT p.portfolio_id, o.id, min(p.n)
  FROM picked p
  JOIN options o ON o.created_by IS NOT DISTINCT FROM p.owner AND o.kind = p.kind AND lower(o.name) = lower(p.name)
 GROUP BY p.portfolio_id, o.id;
