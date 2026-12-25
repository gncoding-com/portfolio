-- 썸네일의 원본과 그 가운데 보이게 고른 영역. 수정할 때 다시 올리지 않고 영역만 바꿀 수 있게 둔다.
-- portfolios.thumbnail 은 여전히 잘라 낸 1600×1000 그림이다. 글을 완전히 삭제하면 함께 지워진다.
-- crop 은 [x, y, 너비, 높이] 를 원본에 대한 비율(0~1)로 적은 것. NULL 이면 가운데를 16:10 으로 자른 것이다
CREATE TABLE portfolio_thumb_sources (
  portfolio_id bigint PRIMARY KEY REFERENCES portfolios(id) ON DELETE CASCADE,
  source       bytea NOT NULL,
  crop         real[] CHECK (crop IS NULL OR array_length(crop, 1) = 4)
);
