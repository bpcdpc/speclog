// poller.test.ts — fetchSpec과 pollOnce 검증
// 테스트 안에서 작은 HTTP 서버를 띄워 실제 요청을 보낸다. 해시 비교와 쓰기는
// 임시 디렉터리에 남은 파일로 확인한다

import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sha256Hex } from "../core/hash.js";
import { normalizeSpec } from "../core/normalizer.js";
import {
  createPollerState,
  fetchSpec,
  FetchSpecError,
  nextPollDelay,
  pollOnce,
  startPoller,
  type PollerEvent,
} from "./poller.js";

// 가짜 타이머를 켜기 전에 잡아 둔 진짜 setTimeout
const realSetTimeout = setTimeout;

type Handler = (req: IncomingMessage, res: ServerResponse) => void;

const RAW_A = '{"paths":{"/a":{}},"openapi":"3.0.0"}';
const RAW_A_REORDERED = '{"openapi":"3.0.0","paths":{"/a":{}}}';
const RAW_B = '{"paths":{"/a":{},"/b":{}},"openapi":"3.0.0"}';

// handler를 바꿔 끼울 수 있는 서버. 폴링마다 다른 응답을 주는 데 쓴다
async function serve(t: TestContext, initial: Handler) {
  const current = { handler: initial };
  const server = createServer((req, res) => current.handler(req, res));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/api-json`,
    respond(handler: Handler) {
      current.handler = handler;
    },
  };
}

function json(body: string): Handler {
  return (_req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(body);
  };
}

async function makeDir(t: TestContext): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "speclog-poller-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function listSnapshots(dir: string): Promise<string[]> {
  try {
    return await readdir(join(dir, "snapshots"));
  } catch {
    return [];
  }
}

function readSpec(dir: string): Promise<string> {
  return readFile(join(dir, "spec.json"), "utf8");
}

test("fetchSpec은 응답 본문을 문자열로 돌려준다", async (t) => {
  const server = await serve(t, json('{"title":"수강신청"}'));
  assert.equal(await fetchSpec(server.url), '{"title":"수강신청"}');
});

test("fetchSpec은 맨 앞의 BOM을 뗀다", async (t) => {
  const server = await serve(t, json("\uFEFF" + RAW_A));
  assert.equal(await fetchSpec(server.url), RAW_A);
});

test("fetchSpec은 2xx가 아닌 응답을 요청 실패로 던진다", async (t) => {
  const server = await serve(t, (_req, res) => {
    res.writeHead(404);
    res.end("not found");
  });
  await assert.rejects(fetchSpec(server.url), (err: unknown) => {
    assert.ok(err instanceof FetchSpecError);
    assert.equal(err.problem, "request");
    assert.match(err.message, /404/);
    return true;
  });
});

test("fetchSpec은 연결할 수 없으면 요청 실패로 던진다", async () => {
  // 서버를 띄웠다 내려서 아무도 듣지 않는 포트를 얻는다
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));

  await assert.rejects(
    fetchSpec(`http://127.0.0.1:${port}/api-json`),
    (err: unknown) => {
      assert.ok(err instanceof FetchSpecError);
      assert.equal(err.problem, "request");
      assert.match(err.message, /연결할 수 없습니다/);
      return true;
    },
  );
});

test("fetchSpec은 10초 안에 응답이 없으면 요청 실패로 던진다", async (t) => {
  // 요청을 받고 아무 답도 하지 않는 서버
  let arrived: () => void = () => {};
  const requestArrived = new Promise<void>((resolve) => (arrived = resolve));
  const server = await serve(t, () => arrived());

  t.mock.timers.enable({ apis: ["setTimeout"] });
  const pending = fetchSpec(server.url);
  await requestArrived;
  t.mock.timers.tick(10_000);

  await assert.rejects(pending, (err: unknown) => {
    assert.ok(err instanceof FetchSpecError);
    assert.equal(err.problem, "request");
    assert.match(err.message, /10초/);
    return true;
  });
});

test("fetchSpec은 50MB를 넘는 순간 끊고 크기 초과로 던진다", async (t) => {
  const megabyte = Buffer.alloc(1024 * 1024, "a");
  let sent = 0;
  const server = await serve(t, (_req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    // 200MB를 보내려 한다. 클라이언트가 끊으면 거기서 멈춘다
    const pump = () => {
      while (sent < 200 && !res.destroyed) {
        sent += 1;
        if (!res.write(megabyte)) {
          res.once("drain", pump);
          return;
        }
      }
      res.end();
    };
    pump();
  });

  await assert.rejects(fetchSpec(server.url), (err: unknown) => {
    assert.ok(err instanceof FetchSpecError);
    assert.equal(err.problem, "oversize");
    return true;
  });
  assert.ok(sent < 200, `서버가 ${sent}MB까지만 보냈다`);
});

test("첫 폴링은 spec.json과 스냅샷을 쓴다", async (t) => {
  const dir = await makeDir(t);
  const server = await serve(t, json(RAW_A));
  const state = await createPollerState(dir, server.url);

  const result = await pollOnce(state);
  const normalized = normalizeSpec(RAW_A);
  assert.deepEqual(result, {
    kind: "updated",
    specHash: sha256Hex(normalized),
  });
  assert.equal(await readSpec(dir), normalized);
  assert.equal((await listSnapshots(dir)).length, 1);
  assert.equal(state.problem, null);
  assert.ok(state.lastSuccessAt instanceof Date);
});

test("같은 응답이 다시 오면 1차 비교에서 끝난다", async (t) => {
  const dir = await makeDir(t);
  const server = await serve(t, json(RAW_A));
  const state = await createPollerState(dir, server.url);
  await pollOnce(state);

  assert.deepEqual(await pollOnce(state), { kind: "unchanged" });
  assert.equal((await listSnapshots(dir)).length, 1);
});

test("키 순서만 다른 응답은 2차 비교에서 끝나고 아무것도 쓰지 않는다", async (t) => {
  const dir = await makeDir(t);
  const server = await serve(t, json(RAW_A));
  const state = await createPollerState(dir, server.url);
  await pollOnce(state);
  const before = await readSpec(dir);

  server.respond(json(RAW_A_REORDERED));
  assert.deepEqual(await pollOnce(state), { kind: "unchanged" });
  assert.equal(await readSpec(dir), before);
  assert.equal((await listSnapshots(dir)).length, 1);
  // 그 원본이 직전 원본으로 기억된다
  assert.equal(state.rawHash, sha256Hex(RAW_A_REORDERED));
});

test("내용이 바뀌면 spec.json을 덮어쓰고 스냅샷을 하나 더 남긴다", async (t) => {
  const dir = await makeDir(t);
  const server = await serve(t, json(RAW_A));
  const state = await createPollerState(dir, server.url);
  await pollOnce(state);

  server.respond(json(RAW_B));
  const result = await pollOnce(state);
  assert.equal(result.kind, "updated");
  assert.equal(await readSpec(dir), normalizeSpec(RAW_B));
  assert.equal((await listSnapshots(dir)).length, 2);
});

test("이전 내용으로 돌아가면 spec.json은 다시 쓰고 스냅샷은 늘지 않는다", async (t) => {
  const dir = await makeDir(t);
  const server = await serve(t, json(RAW_A));
  const state = await createPollerState(dir, server.url);
  await pollOnce(state);
  server.respond(json(RAW_B));
  await pollOnce(state);

  server.respond(json(RAW_A));
  assert.equal((await pollOnce(state)).kind, "updated");
  assert.equal(await readSpec(dir), normalizeSpec(RAW_A));
  assert.equal((await listSnapshots(dir)).length, 2);
});

test("시작할 때 있던 spec.json과 같은 응답이면 아무것도 쓰지 않는다", async (t) => {
  const dir = await makeDir(t);
  await writeFile(join(dir, "spec.json"), normalizeSpec(RAW_A));
  const server = await serve(t, json(RAW_A));
  const state = await createPollerState(dir, server.url);

  assert.deepEqual(await pollOnce(state), { kind: "unchanged" });
  assert.deepEqual(await listSnapshots(dir), []);
});

test("시작할 때 있던 spec.json이 CRLF여도 같은 내용으로 본다", async (t) => {
  const dir = await makeDir(t);
  await writeFile(
    join(dir, "spec.json"),
    normalizeSpec(RAW_A).replaceAll("\n", "\r\n"),
  );
  const server = await serve(t, json(RAW_A));
  const state = await createPollerState(dir, server.url);

  assert.deepEqual(await pollOnce(state), { kind: "unchanged" });
});

test("JSON이 아닌 응답은 쓰지 않고 invalid로 남는다", async (t) => {
  const dir = await makeDir(t);
  const server = await serve(t, json(RAW_A));
  const state = await createPollerState(dir, server.url);
  await pollOnce(state);

  server.respond(json("<html>Swagger UI</html>"));
  const result = await pollOnce(state);
  assert.equal(result.kind, "failed");
  assert.equal(state.problem, "invalid");
  assert.equal(await readSpec(dir), normalizeSpec(RAW_A));

  // 같은 깨진 응답이 다시 와도 "변화 없음"으로 넘어가지 않는다
  assert.equal((await pollOnce(state)).kind, "failed");
  assert.equal(state.problem, "invalid");

  server.respond(json(RAW_A));
  assert.deepEqual(await pollOnce(state), { kind: "unchanged" });
  assert.equal(state.problem, null);
});

test("요청 실패가 이어지면 간격이 두 배씩 늘어 60초에서 멈춘다", async (t) => {
  const dir = await makeDir(t);
  const server = await serve(t, (_req, res) => {
    res.writeHead(503);
    res.end();
  });
  const state = await createPollerState(dir, server.url);
  assert.equal(nextPollDelay(state), 5_000);

  const delays: number[] = [];
  for (let i = 0; i < 5; i++) {
    const result = await pollOnce(state);
    assert.equal(result.kind, "failed");
    assert.equal(state.problem, "request");
    delays.push(nextPollDelay(state));
  }
  assert.deepEqual(delays, [10_000, 20_000, 40_000, 60_000, 60_000]);
  assert.equal(state.lastSuccessAt, null);

  // 응답을 받으면 5초로 돌아온다
  server.respond(json(RAW_A));
  assert.equal((await pollOnce(state)).kind, "updated");
  assert.equal(nextPollDelay(state), 5_000);
});

test("JSON이 아닌 응답은 간격을 늘리지 않는다", async (t) => {
  const dir = await makeDir(t);
  const server = await serve(t, json("not json"));
  const state = await createPollerState(dir, server.url);

  await pollOnce(state);
  await pollOnce(state);
  assert.equal(state.problem, "invalid");
  assert.equal(nextPollDelay(state), 5_000);
});

test("크기 초과는 oversize로 남고 간격을 늘리지 않는다", async (t) => {
  const dir = await makeDir(t);
  const megabyte = Buffer.alloc(1024 * 1024, "a");
  const server = await serve(t, (_req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    let sent = 0;
    const pump = () => {
      while (sent < 60 && !res.destroyed) {
        sent += 1;
        if (!res.write(megabyte)) {
          res.once("drain", pump);
          return;
        }
      }
      res.end();
    };
    pump();
  });
  const state = await createPollerState(dir, server.url);

  const result = await pollOnce(state);
  assert.equal(result.kind, "failed");
  assert.equal(state.problem, "oversize");
  assert.equal(nextPollDelay(state), 5_000);
  assert.deepEqual(await readdir(dir), []);
});

test("쓰기가 실패하면 write로 남고 다음 폴링에서 다시 쓴다", async (t) => {
  const dir = await makeDir(t);
  // spec.json 자리에 디렉터리가 있으면 쓰기가 실패한다
  await mkdir(join(dir, "spec.json"));
  const server = await serve(t, json(RAW_A));
  // 읽을 수 없는 spec.json은 기준 없이 시작한다
  const fresh = await createPollerState(dir, server.url);

  const failed = await pollOnce(fresh);
  assert.equal(failed.kind, "failed");
  assert.equal(fresh.problem, "write");
  assert.equal(fresh.normalizedHash, null);

  await rm(join(dir, "spec.json"), { recursive: true });
  assert.equal((await pollOnce(fresh)).kind, "updated");
  assert.equal(await readSpec(dir), normalizeSpec(RAW_A));
  assert.equal(fresh.problem, null);
});

// --- startPoller ---
// 간격은 가짜 타이머로 넘긴다. 가짜 타이머를 켠 채 실제 HTTP 요청을 보내면
// Node의 HTTP 클라이언트가 만든 내부 타이머까지 가짜가 되고, 그 정리가 다음
// 테스트의 타이머를 지운다. 그래서 여기서는 fetch를 바꿔 끼운다.
// 실제 요청은 위의 fetchSpec, pollOnce 테스트가 확인한다

const SPEC_URL = "http://localhost:3000/api-json";

// 파일 쓰기와 git 실행은 실제로 일어나므로, 이벤트가 나오지 않는 폴링은
// 잠깐 기다려서 끝난 것으로 본다
function settle(): Promise<void> {
  return new Promise((resolve) => realSetTimeout(resolve, 50));
}

function ok(body: string): () => Response {
  return () => new Response(body, { status: 200 });
}

function unavailable(): Response {
  return new Response(null, { status: 503 });
}

function fakeFetch(t: TestContext, initial: () => Response) {
  const current = { make: initial, requests: 0 };
  t.mock.method(globalThis, "fetch", async () => {
    current.requests += 1;
    return current.make();
  });
  return {
    url: SPEC_URL,
    respond(make: () => Response) {
      current.make = make;
    },
    get requests() {
      return current.requests;
    },
  };
}

// 이벤트를 모으고, 조건에 맞는 이벤트가 올 때까지 기다리게 해 준다
function collect() {
  const events: PollerEvent[] = [];
  const waiters: { type: PollerEvent["type"]; done: () => void }[] = [];
  return {
    events,
    onEvent(event: PollerEvent) {
      events.push(event);
      for (const waiter of waiters.splice(0)) {
        if (waiter.type === event.type) {
          waiter.done();
        } else {
          waiters.push(waiter);
        }
      }
    },
    next(type: PollerEvent["type"]): Promise<void> {
      return new Promise((done) => waiters.push({ type, done }));
    },
  };
}

test("startPoller는 바로 첫 폴링을 하고 spec과 status를 알린다", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const dir = await makeDir(t);
  const server = fakeFetch(t, ok(RAW_A));
  const log = collect();

  const statusArrived = log.next("status");
  const poller = startPoller(dir, server.url, log.onEvent);
  t.after(() => poller.stop());
  assert.equal(poller.getStatus().connected, false);
  await statusArrived;

  assert.deepEqual(
    log.events.map((e) => e.type),
    ["status", "spec"],
  );
  assert.deepEqual(log.events[1], {
    type: "spec",
    specHash: sha256Hex(normalizeSpec(RAW_A)),
  });
  const status = poller.getStatus();
  assert.equal(status.connected, true);
  assert.equal(status.problem, null);
  assert.equal(status.specUrl, server.url);
  assert.ok(status.lastSuccessAt instanceof Date);
  assert.equal(await readSpec(dir), normalizeSpec(RAW_A));
});

test("5초 뒤에 다시 폴링하고, 바뀐 스펙만 알린다", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const dir = await makeDir(t);
  const server = fakeFetch(t, ok(RAW_A));
  const log = collect();

  const first = log.next("status");
  const poller = startPoller(dir, server.url, log.onEvent);
  t.after(() => poller.stop());
  await first;

  // 5초가 되기 전에는 요청하지 않는다
  t.mock.timers.tick(4_999);
  await settle();
  assert.equal(server.requests, 1);

  // 같은 응답 — 요청은 가지만 이벤트는 없다
  t.mock.timers.tick(1);
  await settle();
  assert.equal(server.requests, 2);
  assert.equal(log.events.length, 2);

  server.respond(ok(RAW_B));
  const changed = log.next("spec");
  t.mock.timers.tick(5_000);
  await changed;
  assert.deepEqual(log.events.at(-1), {
    type: "spec",
    specHash: sha256Hex(normalizeSpec(RAW_B)),
  });
  // 상태는 그대로라 status는 처음 한 번뿐이다
  assert.equal(log.events.filter((e) => e.type === "status").length, 1);
});

test("같은 실패가 이어지면 status를 한 번만 알리고 간격을 늘린다", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const dir = await makeDir(t);
  const server = fakeFetch(t, unavailable);
  const log = collect();

  const first = log.next("status");
  const poller = startPoller(dir, server.url, log.onEvent);
  t.after(() => poller.stop());
  await first;
  assert.deepEqual(log.events, [
    {
      type: "status",
      status: {
        connected: false,
        lastSuccessAt: null,
        problem: "request",
        message: "응답 상태 503",
        specUrl: server.url,
      },
    },
  ]);

  // 한 번 실패한 뒤의 간격은 10초다
  t.mock.timers.tick(5_000);
  await settle();
  assert.equal(server.requests, 1);
  t.mock.timers.tick(5_000);
  await settle();
  assert.equal(server.requests, 2);
  assert.equal(log.events.length, 1);

  // 서버가 돌아오면 status와 spec이 나온다. 두 번 실패한 뒤라 20초를 기다린다
  server.respond(ok(RAW_A));
  const recovered = log.next("spec");
  t.mock.timers.tick(20_000);
  await recovered;
  assert.deepEqual(
    log.events.map((e) => e.type),
    ["status", "status", "spec"],
  );
  assert.equal(poller.getStatus().connected, true);
  assert.equal(poller.getStatus().problem, null);
});

test("응답이 JSON이 아니게 되면 status로 알린다", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const dir = await makeDir(t);
  const server = fakeFetch(t, ok(RAW_A));
  const log = collect();

  const first = log.next("status");
  const poller = startPoller(dir, server.url, log.onEvent);
  t.after(() => poller.stop());
  await first;

  server.respond(ok("<html></html>"));
  const broken = log.next("status");
  t.mock.timers.tick(5_000);
  await broken;
  const last = log.events.at(-1);
  assert.ok(last?.type === "status");
  assert.equal(last.status.connected, true);
  assert.equal(last.status.problem, "invalid");
});

test("stop 뒤에는 요청도 이벤트도 없다", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const dir = await makeDir(t);
  const server = fakeFetch(t, ok(RAW_A));
  const log = collect();

  const first = log.next("status");
  const poller = startPoller(dir, server.url, log.onEvent);
  await first;
  poller.stop();

  t.mock.timers.tick(60_000);
  await settle();
  assert.equal(server.requests, 1);
  assert.equal(log.events.length, 2);
});

function git(dir: string, ...args: string[]): string {
  return execFileSync(
    "git",
    [
      "-c",
      "user.name=test",
      "-c",
      "user.email=test@example.com",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { cwd: dir, encoding: "utf8" },
  ).trim();
}

test("커밋하면 5초 안에 head를 알린다", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const repo = await makeDir(t);
  git(repo, "init", "-q");
  git(repo, "commit", "-q", "--allow-empty", "-m", "first");
  const dir = join(repo, ".speclog");
  await mkdir(dir);
  const server = fakeFetch(t, ok(RAW_A));
  const log = collect();

  const first = log.next("status");
  const poller = startPoller(dir, server.url, log.onEvent);
  t.after(() => poller.stop());
  await first;

  // HEAD가 그대로면 알리지 않는다
  t.mock.timers.tick(5_000);
  await settle();
  assert.equal(log.events.filter((e) => e.type === "head").length, 0);

  git(repo, "commit", "-q", "--allow-empty", "-m", "second");
  const moved = log.next("head");
  t.mock.timers.tick(5_000);
  await moved;
  assert.deepEqual(log.events.at(-1), {
    type: "head",
    sha: git(repo, "rev-parse", "HEAD"),
  });
});

test("요청이 실패해 간격이 늘어나도 HEAD는 5초마다 본다", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const repo = await makeDir(t);
  git(repo, "init", "-q");
  git(repo, "commit", "-q", "--allow-empty", "-m", "first");
  const server = fakeFetch(t, unavailable);
  const log = collect();

  const first = log.next("status");
  const poller = startPoller(repo, server.url, log.onEvent);
  t.after(() => poller.stop());
  await first;

  git(repo, "commit", "-q", "--allow-empty", "-m", "second");
  const moved = log.next("head");
  t.mock.timers.tick(5_000);
  await moved;
  // 다음 요청은 10초 뒤라 아직 가지 않았다
  assert.equal(server.requests, 1);
});

test("git 저장소가 아니어도 폴링은 돌고 head는 알리지 않는다", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const dir = await makeDir(t);
  const server = fakeFetch(t, ok(RAW_A));
  const log = collect();

  const first = log.next("status");
  const poller = startPoller(dir, server.url, log.onEvent);
  t.after(() => poller.stop());
  await first;

  t.mock.timers.tick(5_000);
  await settle();
  t.mock.timers.tick(5_000);
  await settle();
  assert.equal(log.events.filter((e) => e.type === "head").length, 0);
});

test("요청 실패의 원인이 달라지면 status를 다시 알린다", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const dir = await makeDir(t);
  const server = fakeFetch(t, unavailable);
  const log = collect();

  const first = log.next("status");
  const poller = startPoller(dir, server.url, log.onEvent);
  t.after(() => poller.stop());
  await first;
  assert.equal(poller.getStatus().message, "응답 상태 503");

  // 서버는 떴는데 주소가 틀린 경우
  server.respond(() => new Response(null, { status: 404 }));
  const changed = log.next("status");
  t.mock.timers.tick(10_000);
  await changed;
  const last = log.events.at(-1);
  assert.ok(last?.type === "status");
  assert.equal(last.status.problem, "request");
  assert.equal(last.status.message, "응답 상태 404");
});
