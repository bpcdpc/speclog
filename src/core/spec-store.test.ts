// spec-store.test.ts — spec.json과 snapshots/ 읽고 쓰기 검증
// 실제 파일시스템의 임시 디렉터리에서 돌린다. 원자적 쓰기와 파일명 규칙은
// 파일이 실제로 어떻게 남는지를 봐야 하기 때문이다

import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sha256Hex } from "./hash.js";
import {
  isOversize,
  readWorkingSpec,
  writeSnapshot,
  writeWorkingSpec,
} from "./spec-store.js";

const SPEC_A = '{\n  "a": 1\n}\n';
const SPEC_B = '{\n  "b": 2\n}\n';

// .speclog 역할을 하는 빈 디렉터리. snapshots/ 는 일부러 만들지 않는다 —
// gitignore 되어 있어 클론 직후에는 없는 것이 정상이다
async function makeDir(t: TestContext): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "speclog-store-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function listSnapshots(dir: string): Promise<string[]> {
  return (await readdir(join(dir, "snapshots"))).sort();
}

test("spec.json이 없으면 null", async (t) => {
  const dir = await makeDir(t);
  assert.equal(await readWorkingSpec(dir), null);
});

test("읽을 때 CR을 제거해 LF로 쓴 것과 해시가 같다", async (t) => {
  const dir = await makeDir(t);
  await writeFile(join(dir, "spec.json"), SPEC_A.replaceAll("\n", "\r\n"));

  const text = await readWorkingSpec(dir);
  assert.equal(text, SPEC_A);
  assert.equal(sha256Hex(text ?? ""), sha256Hex(SPEC_A));
});

test("writeWorkingSpec은 받은 문자열을 그대로 쓴다", async (t) => {
  const dir = await makeDir(t);
  await writeWorkingSpec(dir, SPEC_A);
  assert.equal(await readFile(join(dir, "spec.json"), "utf8"), SPEC_A);
});

test("writeWorkingSpec은 기존 파일을 덮어쓰고 임시 파일을 남기지 않는다", async (t) => {
  const dir = await makeDir(t);
  await writeWorkingSpec(dir, SPEC_A);
  await writeWorkingSpec(dir, SPEC_B);

  assert.equal(await readFile(join(dir, "spec.json"), "utf8"), SPEC_B);
  assert.deepEqual(await listSnapshots(dir), []);
  assert.deepEqual((await readdir(dir)).sort(), ["snapshots", "spec.json"]);
});

test("쓰기가 실패하면 던지고 임시 파일을 지운다", async (t) => {
  const dir = await makeDir(t);
  // spec.json 자리에 디렉터리가 있으면 rename이 실패한다
  await mkdir(join(dir, "spec.json"));

  await assert.rejects(writeWorkingSpec(dir, SPEC_A));
  assert.deepEqual(await listSnapshots(dir), []);
});

test("writeSnapshot은 <ulid>-<hash12>.json 으로 남긴다", async (t) => {
  const dir = await makeDir(t);
  const hash = sha256Hex(SPEC_A);
  await writeSnapshot(dir, SPEC_A, hash);

  const names = await listSnapshots(dir);
  assert.equal(names.length, 1);
  assert.match(
    names[0],
    new RegExp(`^[0-9A-HJKMNP-TV-Z]{26}-${hash.slice(0, 12)}\\.json$`),
  );
  assert.equal(
    await readFile(join(dir, "snapshots", names[0]), "utf8"),
    SPEC_A,
  );
});

test("같은 해시의 스냅샷은 다시 만들지 않는다", async (t) => {
  const dir = await makeDir(t);
  await writeSnapshot(dir, SPEC_A, sha256Hex(SPEC_A));
  const first = await listSnapshots(dir);

  await writeSnapshot(dir, SPEC_A, sha256Hex(SPEC_A));
  assert.deepEqual(await listSnapshots(dir), first);
});

test("해시가 다르면 스냅샷이 따로 생긴다", async (t) => {
  const dir = await makeDir(t);
  await writeSnapshot(dir, SPEC_A, sha256Hex(SPEC_A));
  await writeSnapshot(dir, SPEC_B, sha256Hex(SPEC_B));
  assert.equal((await listSnapshots(dir)).length, 2);
});

test("남아 있는 임시 파일은 스냅샷으로 세지 않는다", async (t) => {
  const dir = await makeDir(t);
  const hash = sha256Hex(SPEC_A);
  // 쓰는 도중에 죽어서 남은 임시 파일. 이름이 우연히 같은 해시로 끝나도 무시한다
  await mkdir(join(dir, "snapshots"));
  const leftover = `.tmp-01ARYZ6S41TSV4RRFFQ69G5FAV-${hash.slice(0, 12)}.json`;
  await writeFile(join(dir, "snapshots", leftover), "{");

  await writeSnapshot(dir, SPEC_A, hash);
  const names = await listSnapshots(dir);
  assert.equal(names.length, 2);
  assert.equal(names.filter((name) => !name.startsWith(".tmp-")).length, 1);
});

test("isOversize는 50MB를 넘을 때만 참이다", () => {
  const limit = 50 * 1024 * 1024;
  assert.equal(isOversize(0), false);
  assert.equal(isOversize(limit), false);
  assert.equal(isOversize(limit + 1), true);
});
