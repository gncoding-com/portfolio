-- 프로젝트 그룹: 1부, 2부처럼 나눠 쓴 포트폴리오를 하나로 묶는다. 그룹의 주인은 created_by.
CREATE TABLE portfolio_groups (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted    boolean NOT NULL DEFAULT false,
  created_by bigint REFERENCES users(id),
  updated_by bigint REFERENCES users(id),
  deleted_by bigint REFERENCES users(id),

  title      text NOT NULL CHECK (title <> ''),
  sub_title  text NOT NULL DEFAULT '',

  CONSTRAINT portfolio_groups_deleted_pair CHECK (deleted = (deleted_at IS NOT NULL))
);
CREATE INDEX portfolio_groups_owner_idx ON portfolio_groups (created_by) WHERE NOT deleted;

-- 그룹과 포트폴리오의 관계. 나열 순서는 포트폴리오의 표시 순서(portfolios.sort_order)를 그대로 따른다.
CREATE TABLE portfolio_group_items (
  group_id     bigint NOT NULL REFERENCES portfolio_groups(id) ON DELETE CASCADE,
  portfolio_id bigint NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  PRIMARY KEY (group_id, portfolio_id),
  CONSTRAINT portfolio_group_items_one_group UNIQUE (portfolio_id)   -- 포트폴리오 하나는 그룹 하나에만 속한다
);
