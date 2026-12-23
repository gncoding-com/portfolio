-- 메인 화면을 처음 열 때의 보기 방식 (리스트 / 그리드). 관리 화면에서 고른다.
ALTER TABLE users ADD COLUMN home_view text NOT NULL DEFAULT 'list' CHECK (home_view IN ('list', 'grid'));
