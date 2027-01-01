// git.ts — 시스템 git 실행
// git이 없거나 저장소가 아니면 던지지 않고 null을 돌려준다 (FR-4.11의 근거)

import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

// git 명령 하나를 실행하고 stdout을 돌려준다. 모든 실패는 null
async function runGit(dir: string, args: string[]): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync("git", args, { cwd: dir });
    return stdout.trim();
  } catch {
    return null;
  }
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
