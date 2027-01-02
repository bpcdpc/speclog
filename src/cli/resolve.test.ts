// resolve.test.ts — speclog resolve 통합 테스트
// 임시 저장소에 머지 충돌을 실제로 만들고 빌드된 CLI를 자식 프로세스로 실행한다

import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { normalizeSpec } from "../core/normalizer.js";

const execFileAsync = promisify(execFile);
const CLI = fileURLToPath(new URL("./index.js", import.meta.url));
const IDENTITY = [
  "-c",
  "user.name=test",
  "-c",
  "user.email=test@example.com",
  "-c",
  "commit.gpgsign=false",
];

const BASE = '{\n  "v": "base"\n}\n';
const OURS = '{\n  "v": "ours"\n}\n';
const THEIRS = '{\n  "v": "theirs"\n}\n';
const SERVED = '{"v":"served","a":1}';

async function git(cwd: string, ...args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", args, { cwd });
  return stdout.trimEnd();
}

async function commitSpec(repo: string, content: string | null): Promise<void> {
  const file = join(repo, ".speclog", "spec.json");
  if (content === null) {
    await rm(file, { force: true });
  } else {
    await writeFile(file, content);
  }
  await git(repo, "add", "-A", ".");
  await git(repo, ...IDENTITY, "commit", "-q", "--allow-empty", "-m", "spec");
}

// base에서 갈라진 main(ours)과 feat(theirs)를 머지해 충돌을 만든다.
// null은 그 시점에 spec.json이 없다는 뜻이다. 레포 루트를 돌려준다
async function makeConflict(
  t: TestContext,
  base: string | null,
  ours: string | null,
  theirs: string | null,
): Promise<string> {
  const repo = await mkdtemp(join(tmpdir(), "speclog-resolve-"));
  t.after(() => rm(repo, { recursive: true, force: true }));
  await git(repo, "init", "-q", "-b", "main");
  await mkdir(join(repo, ".speclog"));
  await writeFile(join(repo, ".speclog", "entries.jsonl"), "");
  await commitSpec(repo, base);
  await git(repo, "checkout", "-q", "-b", "feat");
  await commitSpec(repo, theirs);
  await git(repo, "checkout", "-q", "main");
  await commitSpec(repo, ours);
  await git(repo, ...IDENTITY, "merge", "feat").catch(() => {});
  return repo;
}

async function putConfig(repo: string, specUrl: string, version = 1) {
  await writeFile(
    join(repo, ".speclog", "config.json"),
    JSON.stringify({ version, specUrl }),
  );
}

async function serve(t: TestContext, body: string): Promise<string> {
  const server = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(body);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/api-json`;
}

// 아무도 듣지 않는 주소
async function deadUrl(): Promise<string> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return `http://127.0.0.1:${port}/api-json`;
}

async function runResolve(cwd: string) {
  try {
    const { stdout, stderr } = await execFileAsync("node", [CLI, "resolve"], {
      cwd,
    });
    return { code: 0, stdout, stderr };
  } catch (err) {
    const failed = err as { code: number; stdout: string; stderr: string };
    return { code: failed.code, stdout: failed.stdout, stderr: failed.stderr };
  }
}

function readSpec(repo: string): Promise<string> {
  return readFile(join(repo, ".speclog", "spec.json"), "utf8");
}

function specStatus(repo: string): Promise<string> {
  return git(repo, "status", "--porcelain", "--", ".speclog/spec.json");
}

test("충돌 상태가 아니면 아무것도 하지 않는다", async (t) => {
  const repo = await makeConflict(t, BASE, OURS, OURS);
  await writeFile(join(repo, ".speclog", "spec.json"), THEIRS);

  const { code, stdout } = await runResolve(repo);
  assert.equal(code, 0);
  assert.match(stdout, /충돌 상태가 아닙니다/);
  // 수정된 채로 그대로다. 스테이징하지 않는다
  assert.equal(await readSpec(repo), THEIRS);
  assert.equal(await specStatus(repo), " M .speclog/spec.json");
});

test("서버가 켜져 있으면 다시 받은 스펙으로 정리하고 스테이징한다", async (t) => {
  const repo = await makeConflict(t, BASE, OURS, THEIRS);
  await putConfig(repo, await serve(t, SERVED));
  assert.equal(await specStatus(repo), "UU .speclog/spec.json");
  const head = await git(repo, "rev-parse", "HEAD");

  const { code, stdout } = await runResolve(repo);
  assert.equal(code, 0);
  assert.match(stdout, /서버에서 스펙을 다시 받아/);
  assert.equal(await readSpec(repo), normalizeSpec(SERVED));
  assert.equal(await specStatus(repo), "M  .speclog/spec.json");
  assert.equal(await git(repo, "diff", "--name-only", "--diff-filter=U"), "");
  // 커밋하지 않는다. 머지는 아직 진행 중이다
  assert.equal(await git(repo, "rev-parse", "HEAD"), head);
  assert.notEqual(
    await git(repo, "rev-parse", "-q", "--verify", "MERGE_HEAD"),
    "",
  );
});

test("서버가 꺼져 있으면 HEAD 쪽을 택한다", async (t) => {
  const repo = await makeConflict(t, BASE, OURS, THEIRS);
  await putConfig(repo, await deadUrl());

  const { code, stdout } = await runResolve(repo);
  assert.equal(code, 0);
  assert.match(stdout, /HEAD 쪽 내용으로/);
  assert.equal(await readSpec(repo), OURS);
  assert.equal(await specStatus(repo), "");
  assert.equal(await git(repo, "diff", "--name-only", "--diff-filter=U"), "");
});

test("config.json이 없으면 HEAD 쪽을 택한다", async (t) => {
  const repo = await makeConflict(t, BASE, OURS, THEIRS);
  const { code, stdout } = await runResolve(repo);
  assert.equal(code, 0);
  assert.match(stdout, /스펙 주소가 정해지지 않아 HEAD 쪽 내용으로/);
  assert.equal(await readSpec(repo), OURS);
});

test("서버 응답이 JSON이 아니면 HEAD 쪽을 택한다 — 양쪽 추가 충돌", async (t) => {
  const repo = await makeConflict(t, null, OURS, THEIRS);
  await putConfig(repo, await serve(t, "<html></html>"));
  assert.equal(await specStatus(repo), "AA .speclog/spec.json");

  const { code } = await runResolve(repo);
  assert.equal(code, 0);
  assert.equal(await readSpec(repo), OURS);
  assert.equal(await git(repo, "diff", "--name-only", "--diff-filter=U"), "");
});

test("상대가 지운 충돌도 정리한다", async (t) => {
  const repo = await makeConflict(t, BASE, OURS, null);
  assert.equal(await specStatus(repo), "UD .speclog/spec.json");

  const { code } = await runResolve(repo);
  assert.equal(code, 0);
  assert.equal(await readSpec(repo), OURS);
  assert.equal(await git(repo, "diff", "--name-only", "--diff-filter=U"), "");
});

test("내 쪽이 지운 충돌은 HEAD에 파일이 없어 상대 쪽을 택한다", async (t) => {
  const repo = await makeConflict(t, BASE, null, THEIRS);
  assert.equal(await specStatus(repo), "DU .speclog/spec.json");

  const { code, stdout } = await runResolve(repo);
  assert.equal(code, 0);
  assert.match(stdout, /상대 쪽 내용으로/);
  assert.equal(await readSpec(repo), THEIRS);
  assert.equal(await specStatus(repo), "A  .speclog/spec.json");
});

test("하위 디렉터리에서 실행해도 된다", async (t) => {
  const repo = await makeConflict(t, BASE, OURS, THEIRS);
  const sub = join(repo, "packages", "api");
  await mkdir(sub, { recursive: true });

  const { code } = await runResolve(sub);
  assert.equal(code, 0);
  assert.equal(await readSpec(repo), OURS);
});

test("version이 높으면 업그레이드를 안내하고 충돌을 그대로 둔다", async (t) => {
  const repo = await makeConflict(t, BASE, OURS, THEIRS);
  await putConfig(repo, await serve(t, SERVED), 2);
  const before = await readSpec(repo);

  const { code, stderr } = await runResolve(repo);
  assert.equal(code, 1);
  assert.match(stderr, /업그레이드/);
  assert.equal(await readSpec(repo), before);
  assert.equal(await specStatus(repo), "UU .speclog/spec.json");
});

test("config.json을 읽을 수 없으면 오류를 알리고 충돌을 그대로 둔다", async (t) => {
  const repo = await makeConflict(t, BASE, OURS, THEIRS);
  await writeFile(join(repo, ".speclog", "config.json"), "<<<<<<< HEAD\n");

  const { code, stderr } = await runResolve(repo);
  assert.equal(code, 1);
  assert.match(stderr, /config\.json 을 읽을 수 없습니다/);
  assert.equal(await specStatus(repo), "UU .speclog/spec.json");
});

test("git 저장소가 아니면 충돌 상태가 아닌 것으로 끝난다", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "speclog-resolve-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const { code, stdout } = await runResolve(dir);
  assert.equal(code, 0);
  assert.match(stdout, /충돌 상태가 아닙니다/);
});
