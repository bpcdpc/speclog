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
  return found.filter((candidate) => candidate !== null);
}

// 주소 하나가 OpenAPI 3 문서를 내주는지 본다. 어떤 이유로든 아니면 null
export async function probeSpec(url: string): Promise<SpecCandidate | null> {
  let parsed: unknown;
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      headers: { accept: "application/json" },
    });
    if (!response.ok) {
      return null;
    }
    parsed = JSON.parse(await response.text());
  } catch {
    return null;
  }

  if (!isRecord(parsed)) {
    return null;
  }
  // swagger: "2.0" 문서에는 openapi 필드가 없어서 여기서 걸러진다
  const { openapi, paths, info } = parsed;
  if (typeof openapi !== "string" || !isRecord(paths)) {
    return null;
  }
  const title =
    isRecord(info) && typeof info.title === "string" ? info.title : null;
  return { url, title, endpointCount: countEndpoints(paths) };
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
