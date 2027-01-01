// poller.ts — dev 서버의 스펙을 받아 spec.json과 snapshots/ 에 남긴다 (FR-1)
// 비교 기준은 메모리의 직전 해시다. 파일을 기준으로 삼으면 브랜치 이동 직후
// 서버가 리로드되기 전에 옛 스펙을 새 브랜치의 파일에 쓰는 경쟁이 생긴다

import { sha256Hex } from "../core/hash.js";
import { normalizeSpec } from "../core/normalizer.js";
import {
  isOversize,
  readWorkingSpec,
  writeSnapshot,
  writeWorkingSpec,
} from "../core/spec-store.js";

// 설정이 아니라 상수다 (저장 스키마 6절)
const POLL_INTERVAL_MS = 5_000;
const MAX_POLL_INTERVAL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 10_000;

// request — 연결 불가, 타임아웃, 2xx가 아닌 응답
// invalid — 응답은 받았으나 JSON이 아님
// oversize — 응답이 50MB를 넘음
// write — spec.json이나 스냅샷을 쓰지 못함
export type PollProblem = "request" | "invalid" | "oversize" | "write";

export type PollerState = {
  dir: string;
  specUrl: string;
  rawHash: string | null;
  normalizedHash: string | null;
  lastSuccessAt: Date | null;
  // 이어진 요청 실패 횟수. 응답을 받으면 0으로 돌아간다
  failureCount: number;
  problem: PollProblem | null;
};

export type PollResult =
  | { kind: "unchanged" }
  | { kind: "updated"; specHash: string }
  | { kind: "failed"; problem: PollProblem; message: string };

export class FetchSpecError extends Error {
  constructor(
    readonly problem: "request" | "oversize",
    message: string,
  ) {
    super(message);
  }
}

// 시작할 때의 비교 기준은 지금 있는 spec.json의 해시다. git을 읽지 않는다 (FR-1.6)
export async function createPollerState(
  dir: string,
  specUrl: string,
): Promise<PollerState> {
  const working = await readWorkingSpec(dir);
  return {
    dir,
    specUrl,
    rawHash: null,
    normalizedHash: working === null ? null : sha256Hex(working),
    lastSuccessAt: null,
    failureCount: 0,
    problem: null,
  };
}

// 폴링 한 번. 원본 해시가 직전과 같으면 거기서 끝내고(1차), 다르면 정규화한 뒤
// 다시 비교한다(2차). 2차도 다를 때만 쓴다 (FR-1.2~1.4)
export async function pollOnce(state: PollerState): Promise<PollResult> {
  let raw: string;
  try {
    raw = await fetchSpec(state.specUrl);
  } catch (err) {
    const problem = err instanceof FetchSpecError ? err.problem : "request";
    // 크기 초과는 서버가 답한 것이라 백오프 대상이 아니다
    state.failureCount = problem === "request" ? state.failureCount + 1 : 0;
    return fail(state, problem, describe(err));
  }
  state.failureCount = 0;

  const rawHash = sha256Hex(raw);
  if (rawHash === state.rawHash) {
    return succeed(state, { kind: "unchanged" });
  }

  let normalized: string;
  try {
    normalized = normalizeSpec(raw);
  } catch {
    return fail(state, "invalid", "응답이 JSON이 아닙니다");
  }
  const normalizedHash = sha256Hex(normalized);
  if (normalizedHash === state.normalizedHash) {
    state.rawHash = rawHash;
    return succeed(state, { kind: "unchanged" });
  }

  // 스냅샷을 먼저 쓴다. 둘 사이에 죽어도 재시작하면 spec.json이 다시 쓰이고
  // 스냅샷은 남아 있다. 순서가 반대면 재시작 뒤 파일 해시가 이미 같아서
  // 그 내용의 스냅샷이 영영 남지 않는다
  try {
    await writeSnapshot(state.dir, normalized, normalizedHash);
    await writeWorkingSpec(state.dir, normalized);
  } catch (err) {
    return fail(state, "write", describe(err));
  }

  // 직전 해시는 쓰기가 끝난 뒤에 갱신한다. 실패하면 다음 폴링이 다시 시도한다
  state.rawHash = rawHash;
  state.normalizedHash = normalizedHash;
  return succeed(state, { kind: "updated", specHash: normalizedHash });
}

// 다음 요청까지 기다릴 시간. 요청 실패가 이어지면 두 배씩 늘어 60초에서 멈춘다 (FR-1.1)
export function nextPollDelay(state: PollerState): number {
  return Math.min(
    POLL_INTERVAL_MS * 2 ** state.failureCount,
    MAX_POLL_INTERVAL_MS,
  );
}

// 스펙 원본을 문자열로 받는다. 받은 바이트를 세다가 상한을 넘으면 그 자리에서
// 끊는다 — 다 받고 나서 보면 아주 큰 응답이 통째로 메모리에 올라온다 (FR-1.5)
export async function fetchSpec(url: string): Promise<string> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { accept: "application/json" },
    });
    if (!response.ok) {
      throw new FetchSpecError("request", `응답 상태 ${response.status}`);
    }

    const chunks: Uint8Array[] = [];
    let received = 0;
    for await (const chunk of response.body ?? []) {
      received += chunk.byteLength;
      if (isOversize(received)) {
        controller.abort();
        throw new FetchSpecError("oversize", "응답이 50MB를 넘습니다");
      }
      chunks.push(chunk);
    }
    // TextDecoder는 맨 앞의 BOM을 떼어 준다. BOM이 남으면 JSON 파싱이 실패한다
    return new TextDecoder().decode(Buffer.concat(chunks));
  } catch (err) {
    if (err instanceof FetchSpecError) {
      throw err;
    }
    throw new FetchSpecError(
      "request",
      timedOut
        ? `${REQUEST_TIMEOUT_MS / 1000}초 안에 응답이 없습니다`
        : `연결할 수 없습니다 (${describeCause(err)})`,
    );
  } finally {
    clearTimeout(timer);
  }
}

function succeed(state: PollerState, result: PollResult): PollResult {
  state.lastSuccessAt = new Date();
  state.problem = null;
  return result;
}

function fail(
  state: PollerState,
  problem: PollProblem,
  message: string,
): PollResult {
  state.problem = problem;
  return { kind: "failed", problem, message };
}

function describe(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// fetch는 "fetch failed"만 던지고 실제 원인(ECONNREFUSED 등)은 cause에 둔다
function describeCause(err: unknown): string {
  const cause = err instanceof Error ? err.cause : undefined;
  if (cause instanceof Error) {
    return (cause as NodeJS.ErrnoException).code ?? cause.message;
  }
  return describe(err);
}
