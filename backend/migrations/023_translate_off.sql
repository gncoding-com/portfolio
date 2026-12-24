-- 자동 번역에서 끈 것: 항목('portfolio:readme' 같은 종류:칸)과 언어('de'). 끈 것만 적어서 새로 생기는 항목은 켜진 채로 시작한다
ALTER TABLE users ADD COLUMN translate_off text[] NOT NULL DEFAULT '{}';
