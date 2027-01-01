// ids.ts — ULID와 엔드포인트 키 (저장 스키마 2절)
// ULID는 스냅샷 파일명과 기록 줄의 ID다. 런타임 의존성을 두지 않으려고 직접 만든다

import { randomBytes } from "node:crypto";

// Crockford base32. 헷갈리기 쉬운 I, L, O, U가 빠져 있다
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const TIME_LENGTH = 10;
const RANDOM_LENGTH = 16;

// 앞 10자는 밀리초 시각(48비트), 뒤 16자는 난수(80비트)다.
// 시각이 앞에 있어 문자열로 정렬하면 곧 시간순이 된다.
// 같은 밀리초 안의 순서는 보장하지 않는다 — 폴링이 5초 간격이라 필요가 없다
export function newUlid(): string {
  return encodeTime(Date.now()) + encodeRandom();
}

// 스냅샷 파일명의 ULID에서 생성 시각을 읽는다. ULID가 아니면 던진다
export function ulidToTime(ulid: string): Date {
  if (ulid.length !== TIME_LENGTH + RANDOM_LENGTH) {
    throw new Error(`ULID가 아닙니다: ${ulid}`);
  }
  let time = 0;
  for (const char of ulid.slice(0, TIME_LENGTH)) {
    const value = ALPHABET.indexOf(char);
    if (value === -1) {
      throw new Error(`ULID가 아닙니다: ${ulid}`);
    }
    time = time * 32 + value;
  }
  return new Date(time);
}

// "<method> <path>". method는 소문자로, path는 스펙 표기 그대로 둔다
export function makeEndpointKey(method: string, path: string): string {
  return `${method.toLowerCase()} ${path}`;
}

// 32로 나눈 나머지를 뒤에서부터 채운다. 48비트라 JS 숫자로 정확히 계산된다
function encodeTime(ms: number): string {
  let rest = ms;
  let encoded = "";
  for (let i = 0; i < TIME_LENGTH; i++) {
    encoded = ALPHABET[rest % 32] + encoded;
    rest = Math.floor(rest / 32);
  }
  return encoded;
}

// 바이트 하나에서 아래 5비트만 쓴다. 256이 32의 배수라 글자마다 고르게 나온다
function encodeRandom(): string {
  return Array.from(
    randomBytes(RANDOM_LENGTH),
    (byte) => ALPHABET[byte & 31],
  ).join("");
}
