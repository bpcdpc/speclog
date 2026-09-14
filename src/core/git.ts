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
