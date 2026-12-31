// index.test.ts — speclog init 통합 테스트 (M0 검증)
// 빌드된 CLI를 자식 프로세스로 실행한다. 함수를 직접 부르지 않는 이유는
// 셔뱅, 커맨드 라우팅, 종료 코드까지 실제 사용 경로 그대로 검증하기 위해서다

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, mkdir, rm, readFile, appendFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);

// 이 테스트 파일은 dist/cli/ 에서 실행되므로, 옆에 있는 index.js가 곧 CLI다
const CLI = fileURLToPath(new URL("./index.js", import.meta.url));

function runCli(cwd: string) {
  return execFileAsync("node", [CLI, "init"], { cwd });
}

async function makeTempDir(withGit: boolean): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "speclog-test-"));
  if (withGit) {
    await execFileAsync("git", ["init"], { cwd: dir });
  }
  return dir;
}

test("git 레포에서 init — 하위 디렉터리에서 실행해도 루트에 .speclog를 만든다", async (t) => {
  const repo = await makeTempDir(true);
  t.after(() => rm(repo, { recursive: true, force: true }));

  const sub = join(repo, "packages", "api");
  await mkdir(sub, { recursive: true });
  await runCli(sub);

  const speclog = join(repo, ".speclog");
  assert.equal(
    await readFile(join(speclog, ".gitignore"), "utf8"),
    "snapshots/\n",
  );
  assert.equal(
    await readFile(join(speclog, ".gitattributes"), "utf8"),
    "spec.json      text eol=lf linguist-generated=true\n" +
      "entries.jsonl  text eol=lf merge=union\n" +
      "config.json    text eol=lf\n",
  );
  assert.equal(
    await readFile(join(speclog, "entries.jsonl"), "utf8"),
    '{"t":"meta","version":1}\n',
  );
});

test("두 번 실행해도 기존 데이터를 건드리지 않는다", async (t) => {
  const repo = await makeTempDir(true);
  t.after(() => rm(repo, { recursive: true, force: true }));

  await runCli(repo);
  const entries = join(repo, ".speclog", "entries.jsonl");
  const fakeEntry = '{"t":"snapshot","id":"test"}\n';
  await appendFile(entries, fakeEntry);

  await runCli(repo);
  assert.equal(
    await readFile(entries, "utf8"),
    '{"t":"meta","version":1}\n' + fakeEntry,
  );
});

test("git 레포가 아니면 — 경고를 내고 cwd에 초기화한다", async (t) => {
  const dir = await makeTempDir(false);
  t.after(() => rm(dir, { recursive: true, force: true }));

  const { stderr } = await runCli(dir);
  assert.match(stderr, /git 저장소가 아닙니다/);
  assert.equal(
    await readFile(join(dir, ".speclog", "entries.jsonl"), "utf8"),
    '{"t":"meta","version":1}\n',
  );
});
