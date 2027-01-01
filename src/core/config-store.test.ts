// config-store.test.ts — config.json 읽기와 쓰기 (저장 스키마 6절) 검증
// initSpeclogDir는 CLI 통합 테스트가 확인한다

import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readRepoConfig, writeRepoConfig } from "./config-store.js";

const SPEC_URL = "http://localhost:3000/api-json";

async function makeDir(t: TestContext): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "speclog-config-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function putConfig(dir: string, content: string): Promise<void> {
  await writeFile(join(dir, "config.json"), content);
}

test("config.json이 없으면 null", async (t) => {
  const dir = await makeDir(t);
  assert.equal(await readRepoConfig(dir), null);
});

test("version과 specUrl을 읽는다", async (t) => {
  const dir = await makeDir(t);
  await putConfig(dir, JSON.stringify({ version: 1, specUrl: SPEC_URL }));
  assert.deepEqual(await readRepoConfig(dir), {
    version: 1,
    specUrl: SPEC_URL,
  });
});

test("모르는 필드는 무시한다", async (t) => {
  const dir = await makeDir(t);
  await putConfig(
    dir,
    JSON.stringify({ version: 1, specUrl: SPEC_URL, theme: "dark" }),
  );
  assert.deepEqual(await readRepoConfig(dir), {
    version: 1,
    specUrl: SPEC_URL,
  });
});

test("CRLF로 저장된 파일도 읽는다", async (t) => {
  const dir = await makeDir(t);
  await putConfig(
    dir,
    `{\r\n  "version": 1,\r\n  "specUrl": "${SPEC_URL}"\r\n}\r\n`,
  );
  assert.equal((await readRepoConfig(dir))?.specUrl, SPEC_URL);
});

test("version이 아는 값보다 높으면 업그레이드 안내를 던진다", async (t) => {
  const dir = await makeDir(t);
  await putConfig(dir, JSON.stringify({ version: 2, specUrl: SPEC_URL }));
  await assert.rejects(readRepoConfig(dir), /업그레이드/);
});

test("높은 version은 다른 필드가 달라져 있어도 업그레이드 안내다", async (t) => {
  const dir = await makeDir(t);
  await putConfig(dir, JSON.stringify({ version: 3, source: { url: "x" } }));
  await assert.rejects(readRepoConfig(dir), /업그레이드/);
});

test("JSON이 아니면 던진다 — 머지 충돌 표식이 남은 경우", async (t) => {
  const dir = await makeDir(t);
  await putConfig(
    dir,
    `<<<<<<< HEAD\n{"version":1,"specUrl":"${SPEC_URL}"}\n=======\n{}\n>>>>>>> b\n`,
  );
  await assert.rejects(readRepoConfig(dir), /JSON이 아닙니다/);
});

test("JSON 객체가 아니면 던진다", async (t) => {
  const dir = await makeDir(t);
  for (const content of ["null", "[]", '"text"', "1"]) {
    await putConfig(dir, content);
    await assert.rejects(readRepoConfig(dir), /JSON 객체가 아닙니다/);
  }
});

test("version이 1 이상의 정수가 아니면 던진다", async (t) => {
  const dir = await makeDir(t);
  for (const version of [undefined, 0, -1, 1.5, "1", null]) {
    await putConfig(dir, JSON.stringify({ version, specUrl: SPEC_URL }));
    await assert.rejects(readRepoConfig(dir), /version/);
  }
});

test("specUrl이 http 또는 https URL이 아니면 던진다", async (t) => {
  const dir = await makeDir(t);
  const invalid = [undefined, 3000, "", "localhost:3000", "ftp://x/api-json"];
  for (const specUrl of invalid) {
    await putConfig(dir, JSON.stringify({ version: 1, specUrl }));
    await assert.rejects(readRepoConfig(dir), /specUrl/);
  }
});

test("https 주소도 받는다", async (t) => {
  const dir = await makeDir(t);
  const specUrl = "https://dev.example.com/openapi.json";
  await putConfig(dir, JSON.stringify({ version: 1, specUrl }));
  assert.equal((await readRepoConfig(dir))?.specUrl, specUrl);
});

test("writeRepoConfig는 정해진 바이트로 쓴다", async (t) => {
  const dir = await makeDir(t);
  await writeRepoConfig(dir, { specUrl: SPEC_URL });
  assert.equal(
    await readFile(join(dir, "config.json"), "utf8"),
    `{\n  "version": 1,\n  "specUrl": "${SPEC_URL}"\n}\n`,
  );
});

test("쓴 것을 다시 읽으면 같은 값이다", async (t) => {
  const dir = await makeDir(t);
  await writeRepoConfig(dir, { specUrl: SPEC_URL });
  assert.deepEqual(await readRepoConfig(dir), {
    version: 1,
    specUrl: SPEC_URL,
  });
});

test("writeRepoConfig는 기존 설정을 새 주소로 바꾼다", async (t) => {
  const dir = await makeDir(t);
  await writeRepoConfig(dir, { specUrl: SPEC_URL });
  await writeRepoConfig(dir, { specUrl: "http://localhost:8080/v3/api-docs" });
  assert.equal(
    (await readRepoConfig(dir))?.specUrl,
    "http://localhost:8080/v3/api-docs",
  );
});

test("writeRepoConfig는 잘못된 주소면 던지고 파일을 만들지 않는다", async (t) => {
  const dir = await makeDir(t);
  await assert.rejects(writeRepoConfig(dir, { specUrl: "localhost:3000" }));
  assert.deepEqual(await readdir(dir), []);
});
