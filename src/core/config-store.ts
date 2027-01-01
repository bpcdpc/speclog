// config-store.ts — .speclog/ 디렉터리와 설정 파일 관리
// initSpeclogDir는 멱등이다. 있는 파일은 절대 덮어쓰지 않는다 (FR-2.10)
// initSpeclogDir는 config.json을 만들지 않는다 — specUrl 확정 시점에
// writeRepoConfig가 만든다 (FR-1.8, 1.9)

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { writeIfAbsent } from "./fs-utils.js";
import { join } from "node:path";
import { initJsonl } from "./jsonl.js";

const GITIGNORE_CONTENT = "snapshots/\n";
// 저장 스키마 1절. eol=lf는 core.autocrlf를 이겨 blob과 체크아웃을 LF로 고정하고,
// linguist-generated는 GitHub PR에서 spec.json diff를 접는다. merge=union은
// 줄마다 독립인 entries.jsonl에만 쓴다 — spec.json에 쓰면 깨진 JSON이 된다
const GITATTRIBUTES_CONTENT = `spec.json      text eol=lf linguist-generated=true
entries.jsonl  text eol=lf merge=union
config.json    text eol=lf
`;

const CONFIG_FILE = "config.json";
// 이 SpecLog가 아는 config.json의 version. 정규화 사양이나 파일 형식을
// 호환 안 되게 바꿀 때 올린다 (저장 스키마 6절)
const CONFIG_VERSION = 1;

export type RepoConfig = {
  version: number;
  specUrl: string;
};

export async function initSpeclogDir(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true });
  await writeIfAbsent(join(dir, ".gitignore"), GITIGNORE_CONTENT);
  await writeIfAbsent(join(dir, ".gitattributes"), GITATTRIBUTES_CONTENT);
  await initJsonl(join(dir, "entries.jsonl"));
}

// config.json이 없으면 null. 있는데 쓸 수 없으면 던진다.
// 없는 것과 가르는 이유 — 없는 것으로 보면 호출부가 스캔으로 넘어가
// 머지 충돌처럼 고칠 수 있던 설정을 덮어쓴다 (FR-2.16)
export async function readRepoConfig(dir: string): Promise<RepoConfig | null> {
  const file = join(dir, CONFIG_FILE);
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw err;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw unreadable(file, "JSON이 아닙니다");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw unreadable(file, "JSON 객체가 아닙니다");
  }

  const { version, specUrl } = parsed as Record<string, unknown>;
  if (
    typeof version !== "number" ||
    !Number.isInteger(version) ||
    version < 1
  ) {
    throw unreadable(file, "version 이 1 이상의 정수가 아닙니다");
  }
  // 높은 version은 다른 필드를 보기 전에 가른다. 새 판에서는 필드 모양이
  // 달라졌을 수 있고, 그때 필요한 안내는 "깨졌다"가 아니라 "업그레이드하라"다.
  // 여기서 던져야 옛 버전이 새 규칙의 spec.json을 덮어쓰지 않는다 (FR-2.15)
  if (version > CONFIG_VERSION) {
    throw new Error(
      `이 레포의 .speclog 는 더 새로운 speclog가 필요합니다 ` +
        `(config.json version ${version}, 이 speclog는 ${CONFIG_VERSION}까지 압니다). ` +
        `speclog를 업그레이드한 뒤 다시 실행하세요`,
    );
  }
  if (typeof specUrl !== "string" || !isHttpUrl(specUrl)) {
    throw unreadable(file, "specUrl 이 http 또는 https URL이 아닙니다");
  }
  return { version, specUrl };
}

// version은 받지 않고 이 SpecLog가 아는 값으로 쓴다.
// 읽을 수 없는 파일을 만들지 않도록 specUrl을 쓰기 전에 확인한다
export async function writeRepoConfig(
  dir: string,
  { specUrl }: { specUrl: string },
): Promise<void> {
  if (!isHttpUrl(specUrl)) {
    throw new Error(`specUrl 이 http 또는 https URL이 아닙니다: ${specUrl}`);
  }
  const config: RepoConfig = { version: CONFIG_VERSION, specUrl };
  await writeFile(
    join(dir, CONFIG_FILE),
    JSON.stringify(config, null, 2) + "\n",
    "utf8",
  );
}

function isHttpUrl(value: string): boolean {
  if (!URL.canParse(value)) {
    return false;
  }
  const { protocol } = new URL(value);
  return protocol === "http:" || protocol === "https:";
}

function unreadable(file: string, reason: string): Error {
  return new Error(`${file} 을 읽을 수 없습니다: ${reason}`);
}
