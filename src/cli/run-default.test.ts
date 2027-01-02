// run-default.test.ts — 인자 없는 실행 검증
// 출력 문구는 formatEvent로, 나머지는 빌드된 CLI를 자식 프로세스로 띄워 확인한다.
// 자식 프로세스의 입력은 터미널이 아니므로 묻고 답하는 흐름은 여기서 돌지 않는다.
// 그쪽은 prompts.test.ts가 본다

import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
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
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { normalizeSpec } from "../core/normalizer.js";
import type { PollerStatus } from "../poller/poller.js";
import { formatEvent } from "./run-default.js";

const execFileAsync = promisify(execFile);
const CLI = fileURLToPath(new URL("./index.js", import.meta.url));
const RAW = '{"paths":{"/a":{"get":{}}},"openapi":"3.0.0"}';

function status(patch: Partial<PollerStatus>): PollerStatus {
  return {
    connected: true,
    lastSuccessAt: null,
    problem: null,
    message: null,
    specUrl: "http://localhost:3000/api-json",
    ...patch,
  };
}

test("formatEvent는 이벤트를 한 줄로 바꾼다", () => {
  assert.equal(
    formatEvent({
      type: "spec",
      specHash:
        "2aee5f22c931dcdf399860522a3b83ac0a6a27952bd3c1a2bed07d09b8b20b58",
    }),
    "spec.json 갱신 (2aee5f22c931)",
  );
  assert.equal(
    formatEvent({
      type: "head",
      sha: "9d134d62ef38882346f5e0f2e197747205f497b4",
    }),
    "커밋 감지 (9d134d6)",
  );
  assert.equal(formatEvent({ type: "status", status: status({}) }), "연결됨");
  assert.equal(
    formatEvent({
      type: "status",
      status: status({
        connected: false,
        problem: "request",
        message: "응답 상태 404",
      }),
    }),
    "응답 상태 404. 다시 시도합니다",
  );
  assert.equal(
    formatEvent({
      type: "status",
      status: status({ problem: "invalid", message: "응답이 JSON이 아닙니다" }),
    }),
    "응답이 JSON이 아닙니다. spec.json은 그대로 둡니다",
  );
  assert.equal(
    formatEvent({
      type: "status",
      status: status({
        problem: "oversize",
        message: "응답이 50MB를 넘습니다",
      }),
    }),
    "응답이 50MB를 넘습니다. 저장하지 않습니다",
  );
  assert.equal(
    formatEvent({
      type: "status",
      status: status({ problem: "write", message: "EACCES" }),
    }),
    "파일을 쓰지 못했습니다 (EACCES)",
  );
});

async function makeDir(t: TestContext): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "speclog-run-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function putConfig(cwd: string, content: string): Promise<void> {
  await mkdir(join(cwd, ".speclog"), { recursive: true });
  await writeFile(join(cwd, ".speclog", "config.json"), content);
}

// 끝나는 실행. 실패해도 던지지 않고 종료 코드와 출력을 돌려준다
async function runToEnd(cwd: string) {
  try {
    const { stdout, stderr } = await execFileAsync("node", [CLI], { cwd });
    return { code: 0, stdout, stderr };
  } catch (err) {
    const failed = err as { code: number; stdout: string; stderr: string };
    return { code: failed.code, stdout: failed.stdout, stderr: failed.stderr };
  }
}

test("설정이 있으면 폴링을 시작해 spec.json을 쓰고, Ctrl+C로 끝난다", async (t) => {
  const server = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(RAW);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const { port } = server.address() as AddressInfo;
  const specUrl = `http://127.0.0.1:${port}/api-json`;

  const cwd = await makeDir(t);
  await putConfig(cwd, JSON.stringify({ version: 1, specUrl }));

  const child = spawn("node", [CLI], { cwd });
  t.after(() => child.kill("SIGKILL"));
  let stdout = "";
  const updated = new Promise<void>((resolve) => {
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk;
      if (stdout.includes("spec.json 갱신")) {
        resolve();
      }
    });
  });
  const exited = new Promise<number | null>((resolve) =>
    child.on("exit", (code) => resolve(code)),
  );

  await updated;
  child.kill("SIGINT");
  assert.equal(await exited, 0);

  const lines = stdout.trimEnd().split("\n");
  assert.equal(
    lines[0],
    `speclog — ${specUrl} 을 5초마다 확인합니다 (Ctrl+C로 종료)`,
  );
  assert.match(lines[1], /^\d\d:\d\d:\d\d 연결됨$/);
  assert.match(lines[2], /^\d\d:\d\d:\d\d spec\.json 갱신 \([0-9a-f]{12}\)$/);
  assert.equal(
    await readFile(join(cwd, ".speclog", "spec.json"), "utf8"),
    normalizeSpec(RAW),
  );
  // .speclog/ 가 덜 만들어져 있었어도 나머지를 채운다
  const files = await readdir(join(cwd, ".speclog"));
  assert.ok(files.includes("entries.jsonl"));
  assert.ok(files.includes(".gitignore"));
});

test("설정이 없고 터미널이 아니면 묻지 않고 안내한 뒤 끝난다", async (t) => {
  const cwd = await makeDir(t);
  const { code, stderr } = await runToEnd(cwd);
  assert.equal(code, 1);
  assert.match(stderr, /폴링할 스펙 주소가 정해지지 않았습니다/);
  // config.json은 생기지 않는다
  assert.ok(!(await readdir(join(cwd, ".speclog"))).includes("config.json"));
});

test("version이 높으면 업그레이드를 안내하고 아무것도 쓰지 않는다", async (t) => {
  const cwd = await makeDir(t);
  await putConfig(
    cwd,
    JSON.stringify({ version: 2, specUrl: "http://localhost:3000/api-json" }),
  );
  const { code, stderr } = await runToEnd(cwd);
  assert.equal(code, 1);
  assert.match(stderr, /업그레이드/);
  const files = await readdir(join(cwd, ".speclog"));
  assert.ok(!files.includes("spec.json"));
  assert.ok(!files.includes("snapshots"));
});

test("config.json을 읽을 수 없으면 오류를 알리고 끝난다", async (t) => {
  const cwd = await makeDir(t);
  await putConfig(cwd, "<<<<<<< HEAD\n{}\n");
  const { code, stderr } = await runToEnd(cwd);
  assert.equal(code, 1);
  assert.match(stderr, /config\.json 을 읽을 수 없습니다/);
});

test("모르는 명령에는 사용법을 보여준다", async (t) => {
  const cwd = await makeDir(t);
  try {
    await execFileAsync("node", [CLI, "nope"], { cwd });
    assert.fail("실패해야 한다");
  } catch (err) {
    const failed = err as { code: number; stdout: string };
    assert.equal(failed.code, 1);
    assert.match(failed.stdout, /사용법: speclog \[init\|resolve\]/);
  }
});
