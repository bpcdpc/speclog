// normalizer.ts — 스펙 원본을 정규화 문자열로 바꾼다 (저장 스키마 2절)
// spec.json의 내용, 해시, git diff의 안정성이 전부 여기서 나온다.
// 파싱되지 않는 입력은 던진다. 호출부(폴러)가 받아 상태로 보고한다

// 유효숫자가 이만큼 이상인 숫자 리터럴은 배정도로 정확히 표현할 수 없어 원문을 보존한다
const LONG_NUMBER_DIGITS = 16;

// Node 22부터 동작하는 JSON.rawJSON과 reviver의 source는 아직 TypeScript lib에 타입이 없다.
// 제안 단계 API라 target이나 lib을 올려도 생기지 않는다. 전역을 늘리지 않고 쓰는 만큼만 선언한다
type RawJson = { readonly rawJSON: string };
type SourceReviver = (
  key: string,
  value: unknown,
  context?: { source?: string },
) => unknown;

const jsonWithRaw = JSON as typeof JSON & {
  rawJSON(text: string): RawJson;
  isRawJSON(value: unknown): value is RawJson;
};

export function normalizeSpec(raw: string): string {
  const parsed: unknown = JSON.parse(
    raw,
    keepLongNumbers as (key: string, value: unknown) => unknown,
  );
  return JSON.stringify(sortKeysDeep(parsed), null, 2) + "\n";
}

// JSON.parse는 숫자를 배정도로 바꾸면서 원문을 버린다. reviver의 source로 원문 리터럴을
// 받아, 손실 없이 되돌릴 수 없는 것만 JSON.rawJSON으로 감싸 직렬화까지 원문으로 흘린다.
// 나머지는 JS 숫자로 두어 1.0이 1이 되는 정규화가 그대로 일어난다 (스키마 2절 4항)
const keepLongNumbers: SourceReviver = (_key, value, context) => {
  if (typeof value !== "number" || context?.source === undefined) {
    return value;
  }
  return countSignificantDigits(context.source) >= LONG_NUMBER_DIGITS
    ? jsonWithRaw.rawJSON(context.source)
    : value;
};

// 부호, 소수점, 지수부, 선행 0을 뺀 나머지 자릿수. 후행 0은 센다.
// "0.000123"은 3, "1e30"은 1, "12345678901234567890"은 20이다
function countSignificantDigits(literal: string): number {
  const [mantissa] = literal.split(/[eE]/, 1);
  return mantissa.replace(/[-.]/g, "").replace(/^0+/, "").length;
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
  // rawJSON은 객체 모양이지만 속을 헤집으면 원문 보존이 깨진다. 그대로 흘린다
  if (
    typeof value !== "object" ||
    value === null ||
    jsonWithRaw.isRawJSON(value)
  ) {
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
