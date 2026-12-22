-- 비활성화: 지우지 않고 공개 화면에서만 숨긴다. 관리 화면에서는 자리 그대로 보인다.
ALTER TABLE portfolios ADD COLUMN active boolean NOT NULL DEFAULT true;
ALTER TABLE processes  ADD COLUMN active boolean NOT NULL DEFAULT true;
