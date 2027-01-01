// spec-store.ts — spec.json과 snapshots/ 읽고 쓰기 (저장 스키마 3, 4절)
// 내용은 정규화 문자열 그대로다. 봉투나 메타데이터를 씌우지 않는다 (FR-2.2)

import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { shortHash } from "./hash.js";
import { newUlid } from "./ids.js";
import { snapshotFileName } from "./paths.js";

const SPEC_FILE = "spec.json";
const SNAPSHOTS_DIR = "snapshots";
// 쓰는 도중의 임시 파일. 스냅샷으로 세지 않는다 (저장 스키마 4절)
const TEMP_PREFIX = ".tmp-";
const MAX_SPEC_BYTES = 50 * 1024 * 1024;

// 워킹 트리의 spec.json. 없으면 null.
// CR을 제거해 돌려준다 — Windows 체크아웃이나 에디터가 줄바꿈을 바꿔도
// 해시가 어긋나지 않는다 (FR-2.14)
export async function readWorkingSpec(dir: string): Promise<string | null> {
  try {
    const text = await readFile(join(dir, SPEC_FILE), "utf8");
    return text.replaceAll("\r", "");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw err;
  }
}

export async function writeWorkingSpec(
  dir: string,
  normalized: string,
): Promise<void> {
  await writeAtomic(dir, join(dir, SPEC_FILE), normalized);
}

// 같은 해시의 스냅샷이 이미 있으면 만들지 않는다. 등록부가 없으므로
// 파일명 끝의 해시 12자로 찾는다
export async function writeSnapshot(
  dir: string,
  normalized: string,
  hash: string,
): Promise<void> {
  const snapshotsDir = join(dir, SNAPSHOTS_DIR);
  await mkdir(snapshotsDir, { recursive: true });

  const suffix = `-${shortHash(hash)}.json`;
  const names = await readdir(snapshotsDir);
  const exists = names.some(
    (name) => !name.startsWith(TEMP_PREFIX) && name.endsWith(suffix),
  );
  if (exists) {
    return;
  }
  await writeAtomic(
    dir,
    join(snapshotsDir, snapshotFileName(newUlid(), hash)),
    normalized,
  );
}

// 응답의 바이트 수가 상한을 넘는지. 정규화 전에 본다 (FR-1.5)
export function isOversize(bytes: number): boolean {
  return bytes > MAX_SPEC_BYTES;
}

// 임시 파일에 다 쓴 뒤 rename 한다. 쓰는 도중에 죽어도 대상에는 옛 내용이나
// 새 내용 중 하나만 있고 반쪽 파일은 남지 않는다 (FR-1.4).
// 임시 파일을 snapshots/ 에 두는 것은 그곳이 gitignore 되어 있어서다.
// 죽어서 남더라도 커밋에 섞이지 않는다
async function writeAtomic(
  dir: string,
  target: string,
  content: string,
): Promise<void> {
  const snapshotsDir = join(dir, SNAPSHOTS_DIR);
  await mkdir(snapshotsDir, { recursive: true });

  const temp = join(snapshotsDir, `${TEMP_PREFIX}${newUlid()}`);
  try {
    await writeFile(temp, content, "utf8");
    await rename(temp, target);
  } catch (err) {
    await rm(temp, { force: true });
    throw err;
  }
}
