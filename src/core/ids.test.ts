// ids.test.ts — ULID와 엔드포인트 키 (저장 스키마 2절) 검증
// 시각 인코딩의 기준값은 ULID 명세의 예시다: 1469918176385 → 01ARYZ6S41

import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEndpointKey, newUlid, ulidToTime } from "./ids.js";

const SPEC_TIME = 1469918176385;
const SPEC_ULID = "01ARYZ6S41TSV4RRFFQ69G5FAV";

test("ULID는 Crockford base32 26자다", () => {
  assert.match(newUlid(), /^[0-9A-HJKMNP-TV-Z]{26}$/);
});

test("앞 10자는 명세의 시각 인코딩과 같다", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: SPEC_TIME });
  assert.equal(newUlid().slice(0, 10), "01ARYZ6S41");
});

test("ulidToTime은 명세 예시의 시각을 돌려준다", () => {
  assert.equal(ulidToTime(SPEC_ULID).getTime(), SPEC_TIME);
});

test("만든 ULID에서 만든 시각을 되읽는다", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1798761600000 });
  assert.equal(ulidToTime(newUlid()).getTime(), 1798761600000);
});

test("나중에 만든 ULID가 문자열 정렬에서도 뒤에 온다", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: SPEC_TIME });
  const earlier = newUlid();
  t.mock.timers.tick(1);
  const later = newUlid();
  assert.equal(earlier < later, true);
});

test("같은 밀리초에 만들어도 겹치지 않는다", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: SPEC_TIME });
  const ids = new Set(Array.from({ length: 1000 }, () => newUlid()));
  assert.equal(ids.size, 1000);
});

test("ulidToTime은 ULID가 아닌 입력에 던진다", () => {
  assert.throws(() => ulidToTime("01ARYZ6S41"));
  assert.throws(() => ulidToTime("01ARYZ6S4ITSV4RRFFQ69G5FAV"));
  assert.throws(() => ulidToTime(""));
});

test("엔드포인트 키는 method를 소문자로, path는 그대로 둔다", () => {
  assert.equal(makeEndpointKey("GET", "/courses/{id}"), "get /courses/{id}");
  assert.equal(makeEndpointKey("post", "/Courses/{ID}"), "post /Courses/{ID}");
});
