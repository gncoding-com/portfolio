-- 작업일지(프로젝트 진행 과정). 포트폴리오 한 건에 여러 개가 달린다.
CREATE TABLE processes (
  id           bigserial PRIMARY KEY,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz,
  deleted      boolean NOT NULL DEFAULT false,
  created_by   bigint REFERENCES users (id),
  updated_by   bigint REFERENCES users (id),
  deleted_by   bigint REFERENCES users (id),
  portfolio_id bigint NOT NULL REFERENCES portfolios (id),
  title        text NOT NULL,
  sub_title    text NOT NULL DEFAULT '',
  content      text NOT NULL DEFAULT '',
  readme_type  text NOT NULL DEFAULT 'md' CHECK (readme_type IN ('md', 'html')),
  target_date  date NOT NULL,
  CONSTRAINT processes_deleted_check CHECK (deleted = (deleted_at IS NOT NULL))
);
CREATE INDEX processes_live_idx ON processes (portfolio_id, target_date, id) WHERE NOT deleted;
