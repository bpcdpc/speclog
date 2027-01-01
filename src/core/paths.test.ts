// paths.test.ts — .speclog/ 안의 파일 이름 규칙 검증
// resolveSpeclogDir는 CLI 통합 테스트가 실제 git 레포에서 확인한다

import { test } from "node:test";
import assert from "node:assert/strict";
import { snapshotFileName } from "./paths.js";

const ULID = "01ARYZ6S41TSV4RRFFQ69G5FAV";
const HASH = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

test("스냅샷 파일명은 <ulid>-<해시 앞 12자>.json 이다", () => {
  assert.equal(
    snapshotFileName(ULID, HASH),
    "01ARYZ6S41TSV4RRFFQ69G5FAV-ba7816bf8f01.json",
  );
});

test("이미 12자로 줄인 해시를 넘겨도 같은 이름이 된다", () => {
  assert.equal(
    snapshotFileName(ULID, HASH.slice(0, 12)),
    snapshotFileName(ULID, HASH),
  );
});
