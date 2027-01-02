// poller.ts — dev 서버의 스펙을 받아 spec.json과 snapshots/ 에 남긴다 (FR-1)
// 비교 기준은 메모리의 직전 해시다. 파일을 기준으로 삼으면 브랜치 이동 직후
// 서버가 리로드되기 전에 옛 스펙을 새 브랜치의 파일에 쓰는 경쟁이 생긴다

import { readHeadSha } from "../core/git.js";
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
// HEAD 확인은 요청 백오프와 무관하게 이 간격이다 (FR-1.11)
const HEAD_INTERVAL_MS = 5_000;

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
  headSha: string | null;
  // 마지막 요청에 서버가 2xx로 답했는지
  connected: boolean;
  lastSuccessAt: Date | null;
  // 이어진 요청 실패 횟수. 응답을 받으면 0으로 돌아간다
  failureCount: number;
  problem: PollProblem | null;
  // 문제의 원인. "연결할 수 없습니다 (ECONNREFUSED)", "응답 상태 404" 같은 문구
  message: string | null;
};

export type PollResult =
  | { kind: "unchanged" }
  | { kind: "updated"; specHash: string }
  | { kind: "failed"; problem: PollProblem; message: string };

export type PollerStatus = {
  connected: boolean;
  lastSuccessAt: Date | null;
  problem: PollProblem | null;
  message: string | null;
  specUrl: string;
};

export type PollerEvent =
  | { type: "spec"; specHash: string }
  | { type: "head"; sha: string }
  | { type: "status"; status: PollerStatus };

export type PollerHandle = {
  stop: () => void;
  getStatus: () => PollerStatus;
};

export class FetchSpecError extends Error {
  constructor(
    readonly problem: "request" | "oversize",
    message: string,
  ) {
    super(message);
  }
}

// 폴링을 시작하고 멈추는 손잡이를 돌려준다. 첫 요청은 바로 보내고, 그 뒤로는
// 앞 요청이 끝난 때부터 간격을 잰다. 느린 응답에도 요청이 겹치지 않는다 (FR-1.1)
export function startPoller(
  dir: string,
  specUrl: string,
  onEvent: (event: PollerEvent) => void,
): PollerHandle {
  const state = blankState(dir, specUrl);
  let stopped = false;
  let specTimer: NodeJS.Timeout | undefined;
  let headTimer: NodeJS.Timeout | undefined;
  // 마지막으로 알린 상태. 같은 상태가 이어지는 동안에는 다시 알리지 않는다 (FR-1.7)
  let reported: string | null = null;

  const pollLoop = async () => {
    const result = await pollOnce(state);
    if (stopped) {
      return;
    }
    const status = getPollerStatus(state);
    const current = describeStatus(status);
    if (current !== reported) {
      reported = current;
      onEvent({ type: "status", status });
    }
    if (result.kind === "updated") {
      onEvent({ type: "spec", specHash: result.specHash });
    }
    specTimer = setTimeout(pollLoop, nextPollDelay(state));
  };

  const headLoop = async () => {
    const changed = await checkHead(state);
    if (stopped) {
      return;
    }
    if (changed && state.headSha !== null) {
      onEvent({ type: "head", sha: state.headSha });
    }
    headTimer = setTimeout(headLoop, HEAD_INTERVAL_MS);
  };

  void (async () => {
    [state.normalizedHash, state.headSha] = await Promise.all([
      readBaselineHash(dir),
      readHeadSha(dir),
    ]);
    if (stopped) {
      return;
    }
    void pollLoop();
    headTimer = setTimeout(headLoop, HEAD_INTERVAL_MS);
  })();

  return {
    stop() {
      stopped = true;
      clearTimeout(specTimer);
      clearTimeout(headTimer);
    },
    getStatus: () => getPollerStatus(state),
  };
}

// 루프 없이 폴링 한 번을 돌릴 때 쓰는 시작 상태
export async function createPollerState(
  dir: string,
  specUrl: string,
): Promise<PollerState> {
  const state = blankState(dir, specUrl);
  state.normalizedHash = await readBaselineHash(dir);
  return state;
}

// HEAD가 직전과 달라졌는지. 커밋, pull, 브랜치 이동이 여기에 걸린다 (FR-1.11).
// 읽지 못한 경우는 변화로 치지 않는다 — git이 잠깐 실패했다고 화면을 다시
// 그리게 하지 않는다
export async function checkHead(state: PollerState): Promise<boolean> {
  const sha = await readHeadSha(state.dir);
  if (sha === null || sha === state.headSha) {
    return false;
  }
  state.headSha = sha;
  return true;
}

export function getPollerStatus(state: PollerState): PollerStatus {
  return {
    connected: state.connected,
    lastSuccessAt: state.lastSuccessAt,
    problem: state.problem,
    message: state.message,
    specUrl: state.specUrl,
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
    state.connected = problem !== "request";
    return fail(state, problem, describe(err));
  }
  state.failureCount = 0;
  state.connected = true;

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

function blankState(dir: string, specUrl: string): PollerState {
  return {
    dir,
    specUrl,
    rawHash: null,
    normalizedHash: null,
    headSha: null,
    connected: false,
    lastSuccessAt: null,
    failureCount: 0,
    problem: null,
    message: null,
  };
}

// 알릴 만큼 달라졌는지를 가르는 열쇠. 요청 실패는 원인까지 본다 — 서버가 꺼져
// 있다가(연결 불가) 켜졌는데 주소가 틀린 경우(404)를 알려야 한다. 그 밖의 원인
// 문구는 임시 파일 이름처럼 매번 달라지는 것이 섞여 있어 보지 않는다
function describeStatus(status: PollerStatus): string {
  const detail = status.problem === "request" ? status.message : "";
  return `${status.connected} ${status.problem} ${detail}`;
}

// 시작할 때의 비교 기준은 지금 있는 spec.json의 해시다. git을 읽지 않는다 (FR-1.6).
// 읽지 못하면 기준 없이 시작한다. 첫 폴링이 쓰기를 시도하고, 그것도 안 되면
// 쓰기 실패로 드러난다
async function readBaselineHash(dir: string): Promise<string | null> {
  try {
    const working = await readWorkingSpec(dir);
    return working === null ? null : sha256Hex(working);
  } catch {
    return null;
  }
}

function succeed(state: PollerState, result: PollResult): PollResult {
  state.lastSuccessAt = new Date();
  state.problem = null;
  state.message = null;
  return result;
}

function fail(
  state: PollerState,
  problem: PollProblem,
  message: string,
): PollResult {
  state.problem = problem;
  state.message = message;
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
