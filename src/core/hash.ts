// hash.ts — 스펙 내용 해시 (저장 스키마 2절)
// 문자열의 UTF-8 바이트에 대한 SHA-256이다. 기록의 specHash와 폴링 비교에는
// hex 64자 전체를, 스냅샷 파일명에는 앞 12자를 쓴다

import { createHash } from "node:crypto";

const SHORT_HASH_LENGTH = 12;

export function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export function shortHash(hex: string): string {
  return hex.slice(0, SHORT_HASH_LENGTH);
}
