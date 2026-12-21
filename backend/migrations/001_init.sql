CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 관리자 계정. 비밀번호는 bcrypt 해시로 넣는다:
--   INSERT INTO users (username, password_hash) VALUES ('아이디', crypt('비밀번호', gen_salt('bf', 12)));
CREATE TABLE users (
  id            serial PRIMARY KEY,
  username      text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  token_hash bytea PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);

-- 프로젝트 하나 = README 하나 + 썸네일 하나 (+ README에서 쓰는 이미지)
CREATE TABLE projects (
  slug           text PRIMARY KEY CHECK (slug ~ '^[a-z0-9][a-z0-9-]{0,62}$'),
  readme         text NOT NULL,
  thumbnail      bytea NOT NULL,
  thumbnail_type text NOT NULL DEFAULT 'image/webp',
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  deleted_at     timestamptz
);

CREATE TABLE project_assets (
  slug         text NOT NULL REFERENCES projects(slug) ON DELETE CASCADE ON UPDATE CASCADE,
  name         text NOT NULL CHECK (name ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$'),
  content_type text NOT NULL,
  data         bytea NOT NULL,
  PRIMARY KEY (slug, name)
);

-- 메인 상단 소개 (한 줄만)
CREATE TABLE profile (
  id     smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  name   text NOT NULL DEFAULT '',
  intro  text NOT NULL DEFAULT '',
  github text NOT NULL DEFAULT '',
  email  text NOT NULL DEFAULT ''
);
