// normalizer.ts — 스펙 원본을 정규화 문자열로 바꾼다 (저장 스키마 2절)
// spec.json의 내용, 해시, git diff의 안정성이 전부 여기서 나온다.
// 파싱되지 않는 입력은 던진다. 호출부(폴러)가 받아 상태로 보고한다

export function normalizeSpec(raw: string): string {
  return JSON.stringify(sortKeysDeep(JSON.parse(raw)), null, 2) + "\n";
}

// 객체 키만 재귀적으로 오름차순 정렬한다. 배열은 순서가 의미를 갖는 자리라
// (parameters, enum, servers) 건드리지 않고 요소 안쪽만 훑는다
//
// 정수처럼 보이는 키("200", "404")는 JS 객체가 항상 숫자 오름차순으로 먼저 두므로
// 여기서 정렬한 순서와 직렬화 순서가 어긋난다. 어긋나도 엔진이 정하는 한 가지 순서라
// 입력 순서가 달라도 출력은 같다 — 해시 안정성에는 영향이 없다
export function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  if (typeof value !== "object" || value === null) {
    return value;
  }
  // "__proto__" 키를 잃지 않으려면 대입이 아니라 정의여야 한다.
  // Object.fromEntries는 고유 속성으로 정의하므로 프로토타입을 건드리지 않는다
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [
        key,
        sortKeysDeep((value as Record<string, unknown>)[key]),
      ]),
  );
}
