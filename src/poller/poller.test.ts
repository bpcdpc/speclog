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
  type PollerState,
} from "./poller.js";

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
  // 디렉터리라 createPollerState의 읽기부터 실패한다.
  // 기준 없이 시작한 상태를 직접 만든다
  const fresh: PollerState = {
    dir,
    specUrl: server.url,
    rawHash: null,
    normalizedHash: null,
    lastSuccessAt: null,
    failureCount: 0,
    problem: null,
  };

  const failed = await pollOnce(fresh);
  assert.equal(failed.kind, "failed");
  assert.equal(fresh.problem, "write");
  assert.equal(fresh.normalizedHash, null);

  await rm(join(dir, "spec.json"), { recursive: true });
  assert.equal((await pollOnce(fresh)).kind, "updated");
  assert.equal(await readSpec(dir), normalizeSpec(RAW_A));
  assert.equal(fresh.problem, null);
});
