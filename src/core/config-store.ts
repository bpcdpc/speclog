// config-store.ts — .speclog/ 디렉터리와 설정 파일 관리
// initSpeclogDir는 멱등이다. 있는 파일은 절대 덮어쓰지 않는다 (FR-2.10)
// config.json은 여기서 만들지 않는다 — specUrl 확정 시점에 생성 (FR-1.8, 1.9)

import { mkdir } from "node:fs/promises";
import { writeIfAbsent } from "./fs-utils.js";
import { join } from "node:path";
import { initJsonl } from "./jsonl.js";

const GITIGNORE_CONTENT = "snapshots/\n";
const GITATTRIBUTES_CONTENT = "entries.jsonl merge=union\n";

export async function initSpeclogDir(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true });
  await writeIfAbsent(join(dir, ".gitignore"), GITIGNORE_CONTENT);
  await writeIfAbsent(join(dir, ".gitattributes"), GITATTRIBUTES_CONTENT);
  await initJsonl(join(dir, "entries.jsonl"));
}
