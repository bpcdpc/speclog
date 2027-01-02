// git.test.ts — 시스템 git을 실제로 실행해 읽기 함수를 검증한다
// 임시 디렉터리에 저장소를 만들어 쓴다. 사용자 git 설정(서명, 이름)에 기대지 않도록
// 커밋할 때 필요한 값을 명령에 직접 준다

import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readHeadSha, readSpecAt, readSpecConflict, stageSpec } from "./git.js";
import { sha256Hex } from "./hash.js";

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

// --- spec.json 읽기, 충돌 상태, 스테이징 ---

const IDENTITY = [
  "-c",
  "user.name=test",
  "-c",
  "user.email=test@example.com",
  "-c",
  "commit.gpgsign=false",
];

// 저장소를 만들고 .speclog/ 디렉터리 경로를 돌려준다
async function makeRepo(t: TestContext): Promise<string> {
  const repo = await makeDir(t);
  await git(repo, "init", "-q", "-b", "main");
  await commitFile(repo, "readme");
  const dir = join(repo, ".speclog");
  await mkdir(dir);
  return dir;
}

// spec.json을 그 내용으로 만들어(null이면 지워서) 커밋한다
async function commitSpec(dir: string, content: string | null): Promise<void> {
  if (content === null) {
    await rm(join(dir, "spec.json"), { force: true });
  } else {
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "spec.json"), content);
  }
  await git(dir, "add", "-A", ".");
  await git(dir, ...IDENTITY, "commit", "-q", "--allow-empty", "-m", "spec");
}

// base에서 갈라진 main(ours)과 feat(theirs)를 머지해 충돌을 만든다.
// null은 그 시점에 spec.json이 없다는 뜻이다
async function makeConflict(
  t: TestContext,
  base: string | null,
  ours: string | null,
  theirs: string | null,
): Promise<string> {
  const dir = await makeRepo(t);
  // spec.json이 없어도 .speclog/ 가 남아 있도록 다른 파일을 하나 둔다
  await writeFile(join(dir, "entries.jsonl"), "");
  await commitSpec(dir, base);
  await git(dir, "checkout", "-q", "-b", "feat");
  await commitSpec(dir, theirs);
  await git(dir, "checkout", "-q", "main");
  await commitSpec(dir, ours);
  // 충돌하면 git merge가 실패로 끝난다
  await git(dir, ...IDENTITY, "merge", "feat").catch(() => {});
  return dir;
}

const BASE = '{\n  "v": "base"\n}\n';
const OURS = '{\n  "v": "ours"\n}\n';
const THEIRS = '{\n  "v": "theirs"\n}\n';

test("readSpecAt은 그 커밋의 spec.json을 끝 줄바꿈까지 그대로 읽는다", async (t) => {
  const dir = await makeRepo(t);
  await commitSpec(dir, BASE);
  const first = await git(dir, "rev-parse", "HEAD");
  await commitSpec(dir, OURS);

  assert.equal(await readSpecAt(dir, "HEAD"), OURS);
  assert.equal(await readSpecAt(dir, first), BASE);
  // 다듬으면 해시가 달라진다
  assert.equal(
    sha256Hex((await readSpecAt(dir, "HEAD")) ?? ""),
    sha256Hex(OURS),
  );
});

test("그 시점에 spec.json이 없으면 readSpecAt은 null", async (t) => {
  const dir = await makeRepo(t);
  assert.equal(await readSpecAt(dir, "HEAD"), null);
  assert.equal(await readSpecAt(dir, "no-such-ref"), null);
});

test("readSpecAt은 CR을 제거한다", async (t) => {
  const dir = await makeRepo(t);
  await commitSpec(dir, BASE.replaceAll("\n", "\r\n"));
  assert.equal(await readSpecAt(dir, "HEAD"), BASE);
});

test("readSpecAt은 1MB가 넘는 스펙도 읽는다", async (t) => {
  const dir = await makeRepo(t);
  const big = `{\n  "v": "${"a".repeat(3 * 1024 * 1024)}"\n}\n`;
  await commitSpec(dir, big);
  assert.equal(await readSpecAt(dir, "HEAD"), big);
});

test("충돌이 아니면 readSpecConflict는 null", async (t) => {
  const dir = await makeRepo(t);
  // 파일 없음, 추적 안 됨, 커밋됨, 수정됨, 스테이징됨
  assert.equal(await readSpecConflict(dir), null);
  await writeFile(join(dir, "spec.json"), BASE);
  assert.equal(await readSpecConflict(dir), null);
  await commitSpec(dir, BASE);
  assert.equal(await readSpecConflict(dir), null);
  await writeFile(join(dir, "spec.json"), OURS);
  assert.equal(await readSpecConflict(dir), null);
  await stageSpec(dir);
  assert.equal(await readSpecConflict(dir), null);
});

test("git 저장소가 아니면 readSpecConflict와 readSpecAt은 null", async (t) => {
  const dir = await makeDir(t);
  assert.equal(await readSpecConflict(dir), null);
  assert.equal(await readSpecAt(dir, "HEAD"), null);
  await assert.rejects(stageSpec(dir), /스테이징하지 못했습니다/);
});

test("양쪽이 수정한 충돌은 UU이고, 쓰고 스테이징하면 풀린다", async (t) => {
  const dir = await makeConflict(t, BASE, OURS, THEIRS);
  assert.equal(await readSpecConflict(dir), "UU");
  assert.match(await readFile(join(dir, "spec.json"), "utf8"), /<<<<<<< /);
  assert.equal(await readSpecAt(dir, "HEAD"), OURS);
  assert.equal(await readSpecAt(dir, ":3"), THEIRS);

  await writeFile(join(dir, "spec.json"), OURS);
  await stageSpec(dir);
  assert.equal(await readSpecConflict(dir), null);
  assert.equal(await git(dir, "diff", "--name-only", "--diff-filter=U"), "");
});

test("양쪽이 추가한 충돌은 AA", async (t) => {
  const dir = await makeConflict(t, null, OURS, THEIRS);
  assert.equal(await readSpecConflict(dir), "AA");
  assert.equal(await readSpecAt(dir, "HEAD"), OURS);
  assert.equal(await readSpecAt(dir, ":3"), THEIRS);
});

test("내 쪽이 수정하고 상대가 지운 충돌은 UD", async (t) => {
  const dir = await makeConflict(t, BASE, OURS, null);
  assert.equal(await readSpecConflict(dir), "UD");
  assert.equal(await readSpecAt(dir, "HEAD"), OURS);
  assert.equal(await readSpecAt(dir, ":3"), null);
});

test("내 쪽이 지우고 상대가 수정한 충돌은 DU이고 HEAD에 파일이 없다", async (t) => {
  const dir = await makeConflict(t, BASE, null, THEIRS);
  assert.equal(await readSpecConflict(dir), "DU");
  assert.equal(await readSpecAt(dir, "HEAD"), null);
  assert.equal(await readSpecAt(dir, ":3"), THEIRS);

  await stageSpec(dir);
  assert.equal(await readSpecConflict(dir), null);
});

test("다른 파일의 충돌은 spec.json의 충돌이 아니다", async (t) => {
  const dir = await makeRepo(t);
  await commitSpec(dir, BASE);
  const other = join(dir, "config.json");
  await writeFile(other, "base");
  await commitSpec(dir, BASE);
  await git(dir, "checkout", "-q", "-b", "feat");
  await writeFile(other, "theirs");
  await commitSpec(dir, BASE);
  await git(dir, "checkout", "-q", "main");
  await writeFile(other, "ours");
  await commitSpec(dir, BASE);
  await git(dir, ...IDENTITY, "merge", "feat").catch(() => {});

  assert.equal(
    await git(dir, "diff", "--name-only", "--diff-filter=U"),
    ".speclog/config.json",
  );
  assert.equal(await readSpecConflict(dir), null);
});
