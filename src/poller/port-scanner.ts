// port-scanner.ts — 이 컴퓨터에서 스펙을 내주는 dev 서버를 찾는다 (FR-1.8)
// 찾기만 한다. 어느 서버가 이 레포의 것인지는 알 수 없으므로 고르는 것은 사용자다

import { connect } from "node:net";

// 여러 프로젝트를 함께 띄우면 포트가 3001, 3002로 밀린다. 그래서 범위로 본다
const SCAN_PORTS = [
  ...portRange(3000, 3009),
  4000,
  5000,
  ...portRange(8000, 8009),
  ...portRange(8080, 8089),
];
const SCAN_PATHS = [
  "/api-json",
  "/docs-json",
  "/swagger-json",
  "/openapi.json",
  "/v3/api-docs",
  "/swagger/v1/swagger.json",
  "/openapi/v1.json",
  "/documentation/json",
];
const PROBE_TIMEOUT_MS = 2_000;
const CONNECT_TIMEOUT_MS = 1_000;
const HTTP_METHODS = new Set([
  "get",
  "put",
  "post",
  "delete",
  "options",
  "head",
  "patch",
  "trace",
]);

export type SpecCandidate = {
  url: string;
  // info.title이 없거나 문자열이 아니면 null
  title: string | null;
  endpointCount: number;
};

export type ProbeResult =
  { ok: true; candidate: SpecCandidate } | { ok: false; reason: string };

export function scanForSpec(): Promise<SpecCandidate[]> {
  return scanTargets(SCAN_PORTS, SCAN_PATHS);
}

// 열린 포트를 먼저 찾고 그 포트에만 경로를 요청한다. 포트 목록이 길어도
// 요청이 그만큼 늘지 않는다. 결과는 받은 포트, 경로 순서 그대로다
export async function scanTargets(
  ports: number[],
  paths: string[],
): Promise<SpecCandidate[]> {
  const open = await Promise.all(ports.map(isPortOpen));
  const urls = ports
    .filter((_port, index) => open[index])
    .flatMap((port) => paths.map((path) => `http://localhost:${port}${path}`));
  const found = await Promise.all(urls.map(probeSpec));
  return found.flatMap((result) => (result.ok ? [result.candidate] : []));
}

// 주소 하나가 OpenAPI 3 문서를 내주는지 본다. 아니면 이유를 돌려준다 —
// 직접 입력한 주소가 왜 안 되는지 사용자가 알아야 고칠 수 있다
export async function probeSpec(url: string): Promise<ProbeResult> {
  let text: string;
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      headers: { accept: "application/json" },
    });
    if (!response.ok) {
      return rejected(`응답 상태 ${response.status}`);
    }
    text = await response.text();
  } catch (err) {
    return rejected(
      err instanceof Error && err.name === "TimeoutError"
        ? `${PROBE_TIMEOUT_MS / 1000}초 안에 응답이 없습니다`
        : "연결할 수 없습니다",
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return rejected("응답이 JSON이 아닙니다");
  }
  if (!isRecord(parsed)) {
    return rejected("OpenAPI 3 문서가 아닙니다");
  }
  const { openapi, swagger, paths, info } = parsed;
  if (typeof openapi !== "string" && typeof swagger === "string") {
    return rejected("Swagger 2.0 문서입니다. OpenAPI 3만 받습니다");
  }
  if (typeof openapi !== "string" || !isRecord(paths)) {
    return rejected("OpenAPI 3 문서가 아닙니다");
  }
  const title =
    isRecord(info) && typeof info.title === "string" ? info.title : null;
  return {
    ok: true,
    candidate: { url, title, endpointCount: countEndpoints(paths) },
  };
}

function rejected(reason: string): ProbeResult {
  return { ok: false, reason };
}

// 경로 항목에는 parameters, summary 같은 키도 있다. HTTP 메서드만 센다
function countEndpoints(paths: Record<string, unknown>): number {
  let count = 0;
  for (const item of Object.values(paths)) {
    if (isRecord(item)) {
      count += Object.keys(item).filter((key) => HTTP_METHODS.has(key)).length;
    }
  }
  return count;
}

function isPortOpen(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: "localhost", port });
    const finish = (open: boolean) => {
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(CONNECT_TIMEOUT_MS, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function portRange(first: number, last: number): number[] {
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}
