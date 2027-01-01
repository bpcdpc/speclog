// git.test.ts — 시스템 git을 실제로 실행해 읽기 함수를 검증한다
// 임시 디렉터리에 저장소를 만들어 쓴다. 사용자 git 설정(서명, 이름)에 기대지 않도록
// 커밋할 때 필요한 값을 명령에 직접 준다

import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readHeadSha } from "./git.js";

const execFileAsync = promisify(execFile);

async function git(dir: string, ...args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", args, { cwd: dir });
  return stdout.trim();
}

async function makeDir(t: TestContext): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "speclog-git-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function commitFile(dir: string, name: string): Promise<void> {
  await writeFile(join(dir, name), name);
  await git(dir, "add", name);
  await git(
    dir,
    "-c",
    "user.name=test",
    "-c",
    "user.email=test@example.com",
    "-c",
    "commit.gpgsign=false",
    "commit",
    "-m",
    name,
  );
}

test("git 저장소가 아니면 readHeadSha는 null", async (t) => {
  const dir = await makeDir(t);
  assert.equal(await readHeadSha(dir), null);
});

test("커밋이 없는 저장소에서 readHeadSha는 null", async (t) => {
  const dir = await makeDir(t);
  await git(dir, "init");
  assert.equal(await readHeadSha(dir), null);
});

test("readHeadSha는 HEAD 커밋의 sha 40자를 돌려준다", async (t) => {
  const dir = await makeDir(t);
  await git(dir, "init");
  await commitFile(dir, "a.txt");

  const sha = await readHeadSha(dir);
  assert.match(sha ?? "", /^[0-9a-f]{40}$/);
  assert.equal(sha, await git(dir, "rev-parse", "HEAD"));
});

test("커밋하면 readHeadSha가 달라진다", async (t) => {
  const dir = await makeDir(t);
  await git(dir, "init");
  await commitFile(dir, "a.txt");
  const before = await readHeadSha(dir);

  await commitFile(dir, "b.txt");
  const after = await readHeadSha(dir);
  assert.notEqual(after, before);
  assert.equal(after, await git(dir, "rev-parse", "HEAD"));
});

test("브랜치를 옮기면 readHeadSha가 그 브랜치의 커밋을 가리킨다", async (t) => {
  const dir = await makeDir(t);
  await git(dir, "init");
  await commitFile(dir, "a.txt");
  const first = await readHeadSha(dir);

  await git(dir, "checkout", "-b", "feature");
  await commitFile(dir, "b.txt");
  assert.notEqual(await readHeadSha(dir), first);

  await git(dir, "checkout", "-");
  assert.equal(await readHeadSha(dir), first);
});

test("하위 디렉터리에서 불러도 같은 sha다", async (t) => {
  const dir = await makeDir(t);
  await git(dir, "init");
  await commitFile(dir, "a.txt");

  const sub = join(dir, "packages", "api");
  await mkdir(sub, { recursive: true });
  assert.equal(await readHeadSha(sub), await readHeadSha(dir));
});
