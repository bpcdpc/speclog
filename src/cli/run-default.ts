// run-default.ts — 인자 없이 실행했을 때 (FR-9.1)
// M1에서는 웹 서버와 브라우저 없이 폴러만 띄우고 터미널에 한 줄씩 찍는다

import { join } from "node:path";
import {
  initSpeclogDir,
  readRepoConfig,
  writeRepoConfig,
} from "../core/config-store.js";
import { isGitRepo } from "../core/git.js";
import { shortHash } from "../core/hash.js";
import { resolveSpeclogDir } from "../core/paths.js";
import { startPoller, type PollerEvent } from "../poller/poller.js";
import { scanForSpec } from "../poller/port-scanner.js";
import { chooseCandidate, openPrompt, promptSpecUrl } from "./prompts.js";

const SHORT_SHA_LENGTH = 7;

export async function runDefault(cwd: string): Promise<void> {
  const dir = await resolveSpeclogDir(cwd);
  if (!(await isGitRepo(cwd))) {
    console.warn("git 저장소가 아닙니다. 커밋 감지 없이 스펙만 수집합니다");
  }
  await initSpeclogDir(dir);

  // 읽을 수 없거나 version이 높으면 여기서 던진다. 스캔으로 넘어가지 않는다
  // (FR-2.15, 2.16)
  const config = await readRepoConfig(dir);
  const specUrl = config?.specUrl ?? (await decideSpecUrl(dir));

  console.log(`speclog — ${specUrl} 을 5초마다 확인합니다 (Ctrl+C로 종료)`);
  const poller = startPoller(dir, specUrl, (event) => {
    console.log(`${clockTime(new Date())} ${formatEvent(event)}`);
  });

  await new Promise<void>((resolve) => {
    process.once("SIGINT", resolve);
    process.once("SIGTERM", resolve);
  });
  poller.stop();
  // 진행 중인 요청이 끝나기를 기다리지 않는다
  process.exit(0);
}

// 폴링할 주소를 정해 config.json에 저장한다. 스캔으로 찾은 것도 사용자가
// 확인해야 저장한다 (FR-1.8)
async function decideSpecUrl(dir: string): Promise<string> {
  if (!process.stdin.isTTY) {
    throw new Error(
      "폴링할 스펙 주소가 정해지지 않았습니다. 터미널에서 speclog를 실행해 주소를 정하세요",
    );
  }
  console.log("스펙을 내주는 서버를 찾는 중입니다");
  const candidates = await scanForSpec();
  if (candidates.length === 0) {
    console.log("찾지 못했습니다");
  }

  const prompt = openPrompt();
  try {
    const chosen = await chooseCandidate(prompt, candidates);
    const specUrl = chosen?.url ?? (await promptSpecUrl(prompt));
    await writeRepoConfig(dir, { specUrl });
    console.log(
      `${join(dir, "config.json")} 에 저장했습니다. .speclog/ 를 커밋에 넣으세요`,
    );
    return specUrl;
  } finally {
    prompt.close();
  }
}

// 폴러 이벤트 하나를 터미널 한 줄로
export function formatEvent(event: PollerEvent): string {
  if (event.type === "spec") {
    return `spec.json 갱신 (${shortHash(event.specHash)})`;
  }
  if (event.type === "head") {
    return `커밋 감지 (${event.sha.slice(0, SHORT_SHA_LENGTH)})`;
  }
  const { problem, message } = event.status;
  switch (problem) {
    case null:
      return "연결됨";
    case "request":
      return `${message}. 다시 시도합니다`;
    case "invalid":
      return "응답이 JSON이 아닙니다. spec.json은 그대로 둡니다";
    case "oversize":
      return "응답이 50MB를 넘습니다. 저장하지 않습니다";
    case "write":
      return `파일을 쓰지 못했습니다 (${message})`;
  }
}

function clockTime(date: Date): string {
  return date.toTimeString().slice(0, 8);
}
