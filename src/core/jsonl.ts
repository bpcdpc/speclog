// jsonl.ts — 기본 jsonl 파일 생성
// 기존에 파일이 존재하지 않으면, meta 정보를 넣어서 파일을 생성한다.

import { writeIfAbsent } from "./fs-utils.js";

const META_LINE = '{"t":"meta","version":1}\n';

export async function initJsonl(file: string): Promise<void> {
  return writeIfAbsent(file, META_LINE);
}
