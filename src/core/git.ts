// git.ts — 시스템 git 실행
// git이 없거나 저장소가 아니면 던지지 않고 null을 돌려준다 (FR-4.11의 근거)

import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const SPEC_FILE = "spec.json";
// execFile의 기본 버퍼는 1MB라 큰 스펙을 git show로 읽다가 실패한다.
// 저장되는 스펙은 50MB까지다 (FR-1.5)
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

// git 명령 하나를 실행하고 stdout을 그대로 돌려준다. 모든 실패는 null
async function runGitRaw(dir: string, args: string[]): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync("git", args, {
      cwd: dir,
      maxBuffer: MAX_OUTPUT_BYTES,
    });
    return stdout;
  } catch {
    return null;
  }
}

// 앞뒤 공백을 뗀 stdout. sha나 경로처럼 한 줄짜리 값을 읽을 때 쓴다.
// 파일 내용이나 상태 코드처럼 공백이 뜻을 갖는 출력에는 runGitRaw를 쓴다
async function runGit(dir: string, args: string[]): Promise<string | null> {
  return (await runGitRaw(dir, args))?.trim() ?? null;
}

export async function readRepoRoot(dir: string): Promise<string | null> {
  return runGit(dir, ["rev-parse", "--show-toplevel"]);
}

export async function isGitRepo(dir: string): Promise<boolean> {
  return (await readRepoRoot(dir)) !== null;
}

// 현재 HEAD의 커밋 sha. 폴러가 직전 값과 비교해 커밋, pull, 브랜치 이동을 감지한다 (FR-1.11).
// 커밋이 하나도 없는 저장소에서는 null이다. --verify가 없으면 git이 실패하면서도
// stdout에 "HEAD"를 찍는다
export async function readHeadSha(dir: string): Promise<string | null> {
  return runGit(dir, ["rev-parse", "--verify", "HEAD"]);
}

// 아래 함수들의 dir은 .speclog/ 디렉터리다. git을 거기서 실행하고 경로를
// 그 기준으로 준다. 레포 루트 기준 경로를 쓰면 하위 디렉터리에서 실행했을 때
// 어긋난다

// 그 시점의 spec.json 내용. ref는 HEAD, sha, 태그이고, 충돌 중에는 ":3" 으로
// 상대 쪽을 읽는다. 그 시점에 파일이 없으면 null.
// 출력을 다듬지 않는다 — 끝 줄바꿈이 빠지면 해시가 달라진다 (FR-2.14)
export async function readSpecAt(
  dir: string,
  ref: string,
): Promise<string | null> {
  const text = await runGitRaw(dir, ["show", `${ref}:./${SPEC_FILE}`]);
  return text === null ? null : text.replaceAll("\r", "");
}

// spec.json의 충돌 상태 코드. "UU"(양쪽 수정), "AA"(양쪽 추가), "UD"와
// "DU"(한쪽 삭제) 같은 두 글자다. 충돌이 아니면 null (FR-9.4)
export async function readSpecConflict(dir: string): Promise<string | null> {
  const status = await runGitRaw(dir, [
    "status",
    "--porcelain",
    "--",
    SPEC_FILE,
  ]);
  if (status === null || status.length < 2) {
    return null;
  }
  // 앞 두 글자가 상태 코드다. 한쪽이라도 U이거나, 양쪽 추가, 양쪽 삭제면 충돌이다
  const code = status.slice(0, 2);
  return code.includes("U") || code === "AA" || code === "DD" ? code : null;
}

// spec.json을 스테이징한다. 충돌 중이면 이것으로 충돌이 풀린다 (FR-9.4)
export async function stageSpec(dir: string): Promise<void> {
  if ((await runGitRaw(dir, ["add", "--", SPEC_FILE])) === null) {
    throw new Error("spec.json을 스테이징하지 못했습니다");
  }
}
