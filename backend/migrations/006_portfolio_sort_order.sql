-- 포트폴리오 표시 순서. 작은 값이 먼저 나온다. 관리 화면에서 끌어서 바꾼다.
-- 지금 보이는 순서(id 내림차순)를 그대로 옮긴다.
ALTER TABLE portfolios ADD COLUMN sort_order integer NOT NULL DEFAULT 0;
UPDATE portfolios p SET sort_order = o.n
  FROM (SELECT id, row_number() OVER (ORDER BY id DESC)::int AS n FROM portfolios) o
 WHERE o.id = p.id;
CREATE INDEX portfolios_sort_idx ON portfolios (sort_order, id DESC) WHERE NOT deleted;
