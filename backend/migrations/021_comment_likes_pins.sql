-- 댓글 좋아요. portfolio_likes 처럼 visitor 는 익명 쿠키의 해시
CREATE TABLE comment_likes (
  comment_id bigint NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  visitor    text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (comment_id, visitor)
);

-- 글 주인이 위에 고정한 댓글의 순서(작은 것부터). 고정하지 않았으면 NULL. 답글은 고정하지 않는다
ALTER TABLE comments
  ADD COLUMN pinned integer,
  ADD CONSTRAINT comments_pinned_root CHECK (pinned IS NULL OR (parent_id IS NULL AND NOT deleted));
