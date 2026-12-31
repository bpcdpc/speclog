// normalizer.test.ts — 정규화 사양 (저장 스키마 2절) 검증
// 해시가 이 출력의 바이트에 달려 있으므로 문자열을 통째로 비교한다

import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeSpec, sortKeysDeep } from "./normalizer.js";

test("키 순서가 달라도 같은 문자열이 된다", () => {
  const a = '{"b":1,"a":{"d":2,"c":3}}';
  const b = '{"a":{"c":3,"d":2},"b":1}';
  assert.equal(normalizeSpec(a), normalizeSpec(b));
  assert.equal(
    normalizeSpec(a),
    '{\n  "a": {\n    "c": 3,\n    "d": 2\n  },\n  "b": 1\n}\n',
  );
});

test("배열은 정렬하지 않고 요소 안쪽 객체만 정렬한다", () => {
  const raw = '{"servers":[{"b":1,"a":2},"z","y"]}';
  assert.equal(
    normalizeSpec(raw),
    '{\n  "servers": [\n    {\n      "a": 2,\n      "b": 1\n    },\n    "z",\n    "y"\n  ]\n}\n',
  );
});

test("2칸 들여쓰기에 끝 줄바꿈 하나", () => {
  const out = normalizeSpec('{"a":{"b":1}}');
  assert.match(out, /^\{\n {2}"a": \{\n {4}"b": 1\n {2}\}\n\}\n$/);
  assert.equal(out.endsWith("\n"), true);
  assert.equal(out.endsWith("\n\n"), false);
});

test("JS 숫자로 표현되는 값은 정규형으로 바뀐다", () => {
  assert.equal(
    normalizeSpec('{"a":1.0,"b":1e2,"c":-0.50}'),
    '{\n  "a": 1,\n  "b": 100,\n  "c": -0.5\n}\n',
  );
});

test("정규화한 결과를 다시 정규화해도 같다", () => {
  const raw =
    '{"paths":{"/b":{"get":{"responses":{"200":{},"404":{}}}},"/a":{}}}';
  const once = normalizeSpec(raw);
  assert.equal(normalizeSpec(once), once);
});

test("정수형 키는 입력 순서와 무관하게 같은 자리에 온다", () => {
  const a = '{"responses":{"404":{"d":1},"200":{"c":2}}}';
  const b = '{"responses":{"200":{"c":2},"404":{"d":1}}}';
  assert.equal(normalizeSpec(a), normalizeSpec(b));
});

test("__proto__ 키를 잃지 않는다", () => {
  const out = normalizeSpec('{"b":1,"__proto__":{"y":1,"x":2}}');
  assert.equal(
    out,
    '{\n  "__proto__": {\n    "x": 2,\n    "y": 1\n  },\n  "b": 1\n}\n',
  );
});

test("파싱되지 않는 입력은 던진다", () => {
  assert.throws(() => normalizeSpec("<html>not json</html>"));
  assert.throws(() => normalizeSpec(""));
});

test("sortKeysDeep은 원본을 바꾸지 않는다", () => {
  const input = { b: 1, a: { d: 2, c: 3 } };
  sortKeysDeep(input);
  assert.deepEqual(Object.keys(input), ["b", "a"]);
  assert.deepEqual(Object.keys(input.a), ["d", "c"]);
});

test("null과 최상위 비객체도 통과한다", () => {
  assert.equal(normalizeSpec('{"a":null}'), '{\n  "a": null\n}\n');
  assert.equal(normalizeSpec("5"), "5\n");
});
