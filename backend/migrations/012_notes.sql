-- 관리 화면의 포스트잇 메모. 주인은 created_by, 프로젝트는 골라도 되고 안 골라도 된다.
CREATE TABLE notes (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted    boolean NOT NULL DEFAULT false,
  created_by bigint NOT NULL REFERENCES users(id),
  updated_by bigint REFERENCES users(id),
  deleted_by bigint REFERENCES users(id),

  title      text NOT NULL DEFAULT '',
  content    text NOT NULL DEFAULT '',
  project_id bigint REFERENCES portfolios(id) ON DELETE SET NULL,
  color      text NOT NULL DEFAULT 'yellow' CHECK (color IN ('yellow', 'orange', 'pink', 'purple', 'blue', 'green')),

  -- 화면에 붙인 자리와 크기 (px). pos_x 는 화면 가운데에서 왼쪽 모서리까지의 거리라서, 창 너비가 달라도 본문 옆의 같은 자리에 붙는다
  pos_x      integer NOT NULL,
  pos_y      integer NOT NULL,
  width      integer NOT NULL,
  height     integer NOT NULL,

  CONSTRAINT notes_deleted_pair CHECK (deleted = (deleted_at IS NOT NULL)),
  CONSTRAINT notes_not_empty CHECK (title <> '' OR content <> '')
);
CREATE INDEX notes_owner_idx ON notes (created_by) WHERE NOT deleted;
