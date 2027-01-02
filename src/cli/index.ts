#!/usr/bin/env node

// index.ts — speclog CLI 진입점
// 서브커맨드를 읽어 라우팅한다. 인자가 없으면 수집을 시작한다 (FR-9.1, 9.2, 9.4)

import { initSpeclogDir } from "../core/config-store.js";
import { isGitRepo } from "../core/git.js";
import { resolveSpeclogDir } from "../core/paths.js";
import { runResolve } from "./resolve.js";
import { runDefault } from "./run-default.js";

async function runInit(cwd: string): Promise<void> {
  const dir = await resolveSpeclogDir(cwd);
  if (!(await isGitRepo(cwd))) {
    console.warn("git 저장소가 아닙니다. 변경 이력 기능 없이 초기화합니다");
  }
  await initSpeclogDir(dir);
  console.log(`SpecLog 디렉터리가 초기화 되었습니다: ${dir}`);
}

const command = process.argv[2];
try {
  if (command === undefined) {
    await runDefault(process.cwd());
  } else if (command === "init") {
    await runInit(process.cwd());
  } else if (command === "resolve") {
    await runResolve(process.cwd());
  } else {
    console.log("사용법: speclog [init|resolve]");
    process.exitCode = 1;
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
}
