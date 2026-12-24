-- 사용자가 등록한 외부 서비스의 API 키 (지금은 claude 만). 값은 암호화해서만 넣고, 푸는 열쇠는 DB 에 두지 않는다 (backend/src/apikeys.ts).
-- users 에 칸을 더하지 않고 따로 둔다: 계정 정보와 함께 읽혀 나갈 일이 없게. 지우면 줄을 실제로 지운다
CREATE TABLE api_keys (
  user_id    bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider   text NOT NULL CHECK (provider IN ('claude')),
  sealed     bytea NOT NULL,
  hint       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, provider)
);
