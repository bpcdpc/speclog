// paths.ts — .speclog/ 위치와 그 안의 파일 이름
// 위치는 git 루트 기준, git 레포가 아니면 cwd 기준

import { readRepoRoot } from "./git.js";
import { shortHash } from "./hash.js";
import { join } from "node:path";

export async function resolveSpeclogDir(cwd: string): Promise<string> {
  const repoRoot = await readRepoRoot(cwd);
  const base = repoRoot ?? cwd;
  return join(base, ".speclog");
}

// "<ulid>-<hash12>.json". 파일명이 곧 메타데이터다 — ULID가 생성 시각,
// 해시 앞 12자가 내용 식별이다 (저장 스키마 4절)
export function snapshotFileName(id: string, hash: string): string {
  return `${id}-${shortHash(hash)}.json`;
}
