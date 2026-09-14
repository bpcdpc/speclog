// paths.ts — .speclog/ 위치 계산
// git 루트 기준, git 레포가 아니면 cwd 기준

import { readRepoRoot } from "./git.js";
import { join } from "node:path";

export async function resolveSpeclogDir(cwd: string): Promise<string> {
  const repoRoot = await readRepoRoot(cwd);
  const base = repoRoot ?? cwd;
  return join(base, ".speclog");
}
