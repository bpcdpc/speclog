// port-scanner.test.ts — probeSpec과 스캔 검증
// 테스트 안에서 서버를 띄운다. 실제 스캔 목록의 포트는 테스트가 열 수 없어서
// 포트와 경로를 받는 scanTargets를 확인한다

import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { probeSpec, scanTargets } from "./port-scanner.js";

type Handler = (req: IncomingMessage, res: ServerResponse) => void;

const SPEC = JSON.stringify({
  openapi: "3.0.0",
  info: { title: "수강신청 시스템", version: "1.0" },
  paths: {
    "/courses": { get: {}, post: {}, parameters: [] },
    "/courses/{id}": { get: {}, summary: "강의 하나" },
  },
});

async function serve(t: TestContext, handler: Handler): Promise<number> {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return (server.address() as AddressInfo).port;
}

// 정해진 경로에서만 본문을 주고 나머지는 404인 서버
function at(path: string, body: string): Handler {
  return (req, res) => {
    if (req.url === path) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(body);
    } else {
      res.writeHead(404);
      res.end();
    }
  };
}

async function closedPort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

async function probeBody(t: TestContext, body: string) {
  const port = await serve(t, at("/api-json", body));
  return probeSpec(`http://localhost:${port}/api-json`);
}

function rejected(reason: string) {
  return { ok: false, reason };
}

test("probeSpec은 제목과 엔드포인트 수를 돌려준다", async (t) => {
  const port = await serve(t, at("/api-json", SPEC));
  const url = `http://localhost:${port}/api-json`;
  // 메서드만 센다. parameters와 summary는 엔드포인트가 아니다
  assert.deepEqual(await probeSpec(url), {
    ok: true,
    candidate: { url, title: "수강신청 시스템", endpointCount: 3 },
  });
});

test("제목이 없으면 title이 null이다", async (t) => {
  const result = await probeBody(t, '{"openapi":"3.1.0","paths":{}}');
  assert.ok(result.ok);
  assert.equal(result.candidate.title, null);
  assert.equal(result.candidate.endpointCount, 0);
});

test("Swagger 2.0 문서는 후보가 아니고 이유를 알려준다", async (t) => {
  const body =
    '{"swagger":"2.0","info":{"title":"x"},"paths":{"/a":{"get":{}}}}';
  assert.deepEqual(
    await probeBody(t, body),
    rejected("Swagger 2.0 문서입니다. OpenAPI 3만 받습니다"),
  );
});

test("paths가 없거나 객체가 아니면 후보가 아니다", async (t) => {
  const reason = rejected("OpenAPI 3 문서가 아닙니다");
  assert.deepEqual(await probeBody(t, '{"openapi":"3.0.0"}'), reason);
  assert.deepEqual(
    await probeBody(t, '{"openapi":"3.0.0","paths":[]}'),
    reason,
  );
  assert.deepEqual(await probeBody(t, "[]"), reason);
  assert.deepEqual(await probeBody(t, "null"), reason);
});

test("JSON이 아니면 후보가 아니다", async (t) => {
  assert.deepEqual(
    await probeBody(t, "<html>Swagger UI</html>"),
    rejected("응답이 JSON이 아닙니다"),
  );
});

test("2xx가 아닌 응답은 상태 코드를 알려준다", async (t) => {
  const port = await serve(t, at("/api-json", SPEC));
  assert.deepEqual(
    await probeSpec(`http://localhost:${port}/other`),
    rejected("응답 상태 404"),
  );
});

test("연결할 수 없으면 그렇게 알려준다", async () => {
  const port = await closedPort();
  assert.deepEqual(
    await probeSpec(`http://localhost:${port}/api-json`),
    rejected("연결할 수 없습니다"),
  );
});

test("2초 안에 응답이 없으면 그렇게 알려준다", async (t) => {
  const port = await serve(t, () => {});
  const started = Date.now();
  assert.deepEqual(
    await probeSpec(`http://localhost:${port}/api-json`),
    rejected("2초 안에 응답이 없습니다"),
  );
  const elapsed = Date.now() - started;
  assert.ok(elapsed >= 1_900 && elapsed < 4_000, `${elapsed}ms 걸렸다`);
});

test("scanTargets는 열린 포트에서 스펙을 내주는 주소만 찾는다", async (t) => {
  const nest = await serve(t, at("/api-json", SPEC));
  const fastapi = await serve(
    t,
    at(
      "/openapi.json",
      '{"openapi":"3.1.0","info":{"title":"결제"},"paths":{}}',
    ),
  );
  const web = await serve(t, (_req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end("<html></html>");
  });
  const closed = await closedPort();

  const found = await scanTargets(
    [nest, closed, web, fastapi],
    ["/api-json", "/openapi.json"],
  );
  assert.deepEqual(found, [
    {
      url: `http://localhost:${nest}/api-json`,
      title: "수강신청 시스템",
      endpointCount: 3,
    },
    {
      url: `http://localhost:${fastapi}/openapi.json`,
      title: "결제",
      endpointCount: 0,
    },
  ]);
});

test("열린 포트가 없으면 빈 목록이다", async () => {
  assert.deepEqual(await scanTargets([await closedPort()], ["/api-json"]), []);
});
