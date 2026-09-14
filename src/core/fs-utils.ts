// fs-utils.ts — 파일시스템 공통 헬퍼

import { writeFile } from "node:fs/promises";

// 파일이 없을 때만 내용을 쓴다. 이미 있으면 아무것도 하지 않는다 (멱등)
// wx 플래그: 존재 확인과 쓰기를 원자적으로 처리한다. (경쟁 상태 방지)
export async function writeIfAbsent(
  file: string,
  content: string,
): Promise<void> {
  try {
    await writeFile(file, content, { flag: "wx" });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EEXIST") {
      return;
    }
    throw err;
  }
}
