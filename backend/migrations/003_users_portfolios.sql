-- 새 구조: 사용자(users) + 포트폴리오(portfolios). 두 표 모두 공통 컬럼 8개를 가진다.
--   id, created_at, updated_at, deleted_at, deleted, created_by, updated_by, deleted_by
-- 로그인 세션은 Redis로 옮겼다. 예전 표는 지우지 않고 legacy_ 이름으로 남겨 둔다.
-- 예전 프로젝트 내용은 서버가 시작할 때 portfolios 로 옮긴다 (src/seed.ts).

DROP TABLE sessions;

ALTER TABLE users RENAME TO legacy_users;
ALTER INDEX users_pkey RENAME TO legacy_users_pkey;
ALTER INDEX users_username_key RENAME TO legacy_users_username_key;
ALTER SEQUENCE users_id_seq RENAME TO legacy_users_id_seq;

ALTER TABLE project_assets RENAME TO legacy_project_assets;
ALTER TABLE projects RENAME TO legacy_projects;

CREATE TABLE users (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted    boolean NOT NULL DEFAULT false,
  created_by bigint REFERENCES users(id),
  updated_by bigint REFERENCES users(id),
  deleted_by bigint REFERENCES users(id),

  email      text NOT NULL,
  password   text NOT NULL,           -- bcrypt 해시 (pgcrypto crypt)
  name       text NOT NULL,           -- 설정한 닉네임

  CONSTRAINT users_deleted_pair CHECK (deleted = (deleted_at IS NOT NULL))
);
-- 지우지 않은 계정끼리만 이메일이 겹치지 않게 한다 (대소문자 구분 없음)
CREATE UNIQUE INDEX users_email_live_key ON users (lower(email)) WHERE NOT deleted;

CREATE TABLE portfolios (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  deleted_at     timestamptz,
  deleted        boolean NOT NULL DEFAULT false,
  created_by     bigint REFERENCES users(id),
  updated_by     bigint REFERENCES users(id),
  deleted_by     bigint REFERENCES users(id),

  title          text NOT NULL,
  sub_title      text NOT NULL DEFAULT '',
  readme         text NOT NULL DEFAULT '',
  readme_type    text NOT NULL DEFAULT 'md' CHECK (readme_type IN ('md', 'html')),
  site_url       text NOT NULL DEFAULT '',
  thumbnail      text NOT NULL DEFAULT '',   -- base64 (webp)
  skills         jsonb NOT NULL DEFAULT '{"dev": [], "design": [], "infra": []}',
  repository_url text NOT NULL DEFAULT '',
  category       text NOT NULL DEFAULT 'software',   -- 값 목록은 코드(src/content.ts CATEGORIES)에서 관리

  CONSTRAINT portfolios_deleted_pair CHECK (deleted = (deleted_at IS NOT NULL))
);
CREATE INDEX portfolios_live_idx ON portfolios (id DESC) WHERE NOT deleted;
