-- 메인 오른쪽 위의 인스타그램 링크. 비어 있으면 나오지 않는다
ALTER TABLE users ADD COLUMN instagram text NOT NULL DEFAULT '';
