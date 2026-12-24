-- 게시물별 조회수, 좋아요, 댓글
CREATE TABLE portfolio_views (
  portfolio_id bigint NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  day          date NOT NULL,
  views        integer NOT NULL DEFAULT 0,
  PRIMARY KEY (portfolio_id, day)
);

-- visitor 는 브라우저에 둔 익명 쿠키의 해시. IP 는 남기지 않는다
CREATE TABLE portfolio_likes (
  portfolio_id bigint NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  visitor      text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (portfolio_id, visitor)
);

-- 가입 없이 쓰는 댓글. author 는 쓴 사람이 적은 ID, password 는 bcrypt 해시. 글 주인이 쓴 것은 created_by 가 있고 둘 다 비어 있다.
-- 지운 댓글은 답글이 달려 있을 수 있어 행만 남기고 ID, 비밀번호, 내용은 비운다.
CREATE TABLE comments (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz,
  deleted      boolean NOT NULL DEFAULT false,
  created_by   bigint REFERENCES users(id),
  updated_by   bigint REFERENCES users(id),
  deleted_by   bigint REFERENCES users(id),

  portfolio_id bigint NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  parent_id    bigint REFERENCES comments(id) ON DELETE CASCADE,
  author       text NOT NULL DEFAULT '',
  password     text NOT NULL DEFAULT '',
  content      text NOT NULL DEFAULT '',
  edited       boolean NOT NULL DEFAULT false,
  active       boolean NOT NULL DEFAULT true,

  CONSTRAINT comments_deleted_pair CHECK (deleted = (deleted_at IS NOT NULL)),
  CONSTRAINT comments_writer CHECK (deleted OR created_by IS NOT NULL OR (author <> '' AND password <> ''))
);
CREATE INDEX comments_portfolio_idx ON comments (portfolio_id, id) WHERE NOT deleted;
CREATE INDEX comments_parent_idx ON comments (parent_id);

-- 공개 화면에 보일지, 관리 화면에서 어디까지 읽었는지
ALTER TABLE users
  ADD COLUMN show_views boolean NOT NULL DEFAULT true,
  ADD COLUMN show_likes boolean NOT NULL DEFAULT true,
  ADD COLUMN show_comments boolean NOT NULL DEFAULT true,
  ADD COLUMN comments_seen_id bigint NOT NULL DEFAULT 0;
