// hash.test.ts — 해시 규칙 (저장 스키마 2절) 검증
// 기대값은 shasum -a 256 으로 따로 계산한 것이다

import { test } from "node:test";
import assert from "node:assert/strict";
import { sha256Hex, shortHash } from "./hash.js";

test("알려진 입력의 SHA-256과 같다", () => {
  assert.equal(
    sha256Hex(""),
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  );
  assert.equal(
    sha256Hex("abc"),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
});

test("한글은 UTF-8 바이트로 해시한다", () => {
  assert.equal(
    sha256Hex("한글 스펙"),
    "458118978574b08c7fb0933e4b022079fd5eaecefdd8df2230414a09f22c1b51",
  );
});

test("끝 줄바꿈 하나도 해시를 바꾼다", () => {
  assert.notEqual(sha256Hex("{}"), sha256Hex("{}\n"));
});

test("shortHash는 앞 12자다", () => {
  const hex = sha256Hex("abc");
  assert.equal(shortHash(hex), "ba7816bf8f01");
  assert.equal(shortHash(hex).length, 12);
});
