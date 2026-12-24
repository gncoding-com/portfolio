-- 포트폴리오의 첨부파일. 글을 완전히 삭제하면 함께 지워진다
CREATE TABLE portfolio_files (
  id           bigserial PRIMARY KEY,
  portfolio_id bigint NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  name         text NOT NULL,
  size         integer NOT NULL,
  data         bytea NOT NULL,
  created_by   bigint NOT NULL REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX portfolio_files_portfolio_idx ON portfolio_files (portfolio_id);
