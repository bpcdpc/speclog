# 프론트엔드 코드 규약

| 버전 | 일시 | 변경 내용 |
| --- | --- | --- |
| v0.1~0.4 | 2026.07~08 | 특정 프로젝트에서 모은 규약 — Base UI 문법, 폼, `cn()`, enum, 응답 타입, 좁히기, 주석, 표기 |
| v0.5 | 2026.09.08 TUE | 프로젝트 독립 개정. 예시를 일반 도메인으로, 특정 프로젝트 문서 참조 제거 |

> 이 문서는 **"어떻게 쓰는가"** 를 다룬다. 색과 크기 값은 디자인 토큰 문서, 이름 규칙은
> 네이밍 컨벤션 문서.

---

## Base UI 문법 (Radix 아님)

shadcn을 **Base UI** 프리미티브로 쓴다. Radix 예제를 그대로 가져오면 타입 에러가 난다.

| 하고 싶은 것 | Radix (❌) | Base UI (✅) |
| --- | --- | --- |
| 컴포넌트를 다른 요소로 렌더 | `<Button asChild><Link/></Button>` | `<Button render={<Link to="..." />}>내용</Button>` |
| 드롭다운 트리거 | `<Trigger asChild><button/></Trigger>` | `<DropdownMenuTrigger className="...">` (Trigger 자체가 `<button>`) |
| 메뉴 항목 클릭해도 안 닫기 | `onSelect` + `preventDefault()` | `<DropdownMenuItem closeOnClick={false}>` |
| 드롭다운 라벨 | `<DropdownMenuLabel>` 단독 | `<DropdownMenuGroup>` 안에서만. 단순 표시는 `<div>` |

- **Trigger 안에 `<button>` 을 또 넣지 않는다** (중첩 button 에러)
- `DropdownMenuLabel` 을 `<Group>` 밖에서 쓰면 `MenuGroupContext is missing` 에러
- **`render` 에 `<a>`(Link)를 넘기면 `nativeButton` 경고가 뜬다.** 링크는 `Button` 을 쓰지 말고
  `<Link>` 에 버튼 스타일 클래스를 직접 입힌다 (디자인 토큰 문서). 의미상으로도 `<a>` 가 맞다

---

## 폼은 `Field` 계열로 짠다

`<label>` + `<input>` 을 수동 배치하지 않는다.

```tsx
<FieldSet>
  <FieldGroup>
    <Field>
      <FieldLabel htmlFor="email">Email</FieldLabel>
      <Input id="email" type="email" />
    </Field>
    <Field>
      <Button onClick={handleSubmit}>저장</Button>
    </Field>
  </FieldGroup>
</FieldSet>
```

`Field` 가 label↔input 간격을, `FieldGroup` 이 필드 사이 간격을 잡는다. `space-y-*` 수동 조정이 불필요하다.

**입력 + 버튼을 나란히 둘 때**는 `Field` 안에서 `<div className="flex items-center gap-2">` 로
감싸고 버튼에 `shrink-0` 을 준다.

**에러 문구는 `Field` 가 아니라 화면이 그린다.** `Field` 에 `data-invalid` 를 주면 라벨까지
물들어서 쓰지 않는다. `aria-invalid` 는 인풋에만 주고 문구는 `role="alert"` 단락으로 직접
붙인다. 근거와 예제는 디자인 토큰 문서의 인풋 에러 상태 절.

---

## 클래스 병합은 `cn()`

기본 클래스와 `className` prop을 합칠 때 문자열 연결(`join(" ")`)을 쓰지 않는다.
Tailwind는 클래스 나열 순서가 아니라 **CSS 순서**로 승부가 갈리므로 충돌 시 결과가 불확실하다.
`cn()`(tailwind-merge)을 쓰면 뒤에 온 클래스가 확실히 이긴다.

```tsx
className={cn("text-fg-1 text-4xl", className)}
```

---

## enum 표기 — `lib/constants.ts`

기준은 하나다 — **런타임에 목록을 순회하거나 값으로 참조하는가.**

| 형태 | 쓰는 경우 | 예 |
| --- | --- | --- |
| 배열 + `as const` + 타입 | 순회나 검증이 필요함 | `ORDER_STATUSES`, `HTTP_METHODS` |
| 유니온 타입만 | 비교만 함 | `ROLE` |

```ts
export type ROLE = "OWNER" | "MEMBER";

export const ORDER_STATUSES = ["PENDING", "PAID", "SHIPPED"] as const;
export type ORDER_STATUS = (typeof ORDER_STATUSES)[number];

export const HTTP_METHODS = ["get", "post", "put", "patch", "delete"] as const;
export type HTTP_METHOD = (typeof HTTP_METHODS)[number];

export function isHttpMethod(m: string): m is HTTP_METHOD {
  return (HTTP_METHODS as readonly string[]).includes(m);
}
```

- **저장값과 상수의 표기를 맞춘다.** 예를 들어 `HTTP_METHODS` 는 소문자다 — OAS Path Item의
  키가 소문자라서. 대문자로 두면 비교할 때마다 정규화를 끼워야 한다. 대문자는 **표시할 때만**
- **타입 가드는 배열과 같은 파일에 둔다.** `isHttpMethod` 가 `HTTP_METHODS` 에서 파생되므로
- `as const` 는 리터럴 타입으로 좁히고 읽기 전용으로 고정한다
- `(typeof X)[number]` 는 배열 요소 타입들을 유니온으로 뽑는다
- 타입만 필요하면 이 구문을 쓰지 않는다 — 런타임에 죽은 배열만 남는다
- **TS `enum` 은 쓰지 않는다.** 런타임 객체가 번들에 남고 tree-shaking이 어렵다

---

## 서버 응답 타입 — `lib/types.ts`

**API 응답 body에 등장하는 타입만 옮긴다.** 서버 내부 DTO, ORM 모델, 가드 타입은 제외한다.

1. **날짜는 `string` 이다.** 서버가 `Date` 로 선언했어도 JSON 직렬화되면 ISO 문자열이다
2. **enum은 `constants.ts` 에서 import한다.** `types.ts` 에서 중복 정의하지 않는다
3. **넓은 타입은 그대로 받는다.** 서버가 `string` 으로 주면 프론트도 `string` 이다
4. **요청 DTO는 두지 않는다.** `lib/api/*.ts` 의 함수 시그니처가 그 역할을 한다.
   응답 타입만 공유 자산이고, 요청 형태는 호출 지점 하나에만 필요하다

### 좁히기는 경계에서 한다

서버가 `string` 을 주는데 프론트에서 좁은 유니온으로 선언하면, 그건 **검증이 아니라 약속**이다.
서버가 약속을 어기면 컴파일은 통과하고 런타임에 깨진다.

타입 가드로 렌더 직전에 좁히고, 벗어난 값은 폴백한다.

```tsx
if (isHttpMethod(method)) return <MethodBadge method={method} />;
return <FallbackBadge>{method}</FallbackBadge>;
```

**경계가 셋이고 패턴이 같다.**

| 경계 | 넓은 값 | 좁히는 것 | 벗어나면 |
| --- | --- | --- | --- |
| 서버 데이터 | `status: string` | 타입 가드 | 폴백 컴포넌트 |
| API 에러 | `error: unknown` | `instanceof ApiError` | 기본 문구 |
| URL path param | `string \| undefined` | 파싱 함수 | 요청을 보내지 않는다 |

셋 다 "넓게 받고, 쓰는 지점에서 좁히고, 벗어난 값에 갈 곳을 준다"는 같은 규칙이다.

컴포넌트는 좁은 타입만 받는다. 좁히는 책임은 **호출부**에 둔다 — 그래야 컴포넌트가 단순해지고
"모르는 값일 때 뭘 보여줄지"를 화면마다 다르게 정할 수 있다.

---

## TS 좁히기 함정

**옵셔널 체이닝 결과를 가드에 넘겨도 원본은 좁혀지지 않는다.**

```ts
// ❌ a는 여전히 unknown이다
if (isObject(a?.b)) {
  doSomething(a.b); // a가 unknown이라 에러
}

// ✅ 결과를 변수로 받아 그 변수를 좁힌다
const b = isObject(a) ? a.b : undefined;
if (isObject(b)) {
  doSomething(b);
}
```

타입 가드는 **인자로 넘긴 표현식 하나**만 좁힌다. `a?.b` 를 넘기면 `a?.b` 가 좁혀질 뿐
`a` 는 그대로다. `unknown` 을 여러 단계 파고드는 코드(중첩 JSON 순회 등)에서 반복해 걸린다.
단계마다 변수로 받아 내려간다.

---

## 주석

- 파일 상단에 **컴포넌트명 — 한 줄 설명**, 그 아래 필요한 만큼 배경과 판단 근거
- 주석은 한국어. 번호를 매길 때는 `// 1. …` 형식
- **미구현 지점은 `// TODO(<단계>):` 형태로** 무엇을 무엇으로 교체할지 적는다.
  단계를 넣어야 "언제 사라질 주석인가"가 드러난다

```tsx
// TODO(배관 3): useOrders(userId) 로 교체하고 이 state 를 버린다.
//   실제로는 작성 후 목록을 재조회한다 — mutation 응답이 원형이라
//   파생 필드가 없어 로컬 패치가 불가능하다.
```

- **왜 그렇게 했는지를 적고, 무엇을 하는지는 적지 않는다.** 코드가 이미 말하는 것을
  다시 쓰면 코드가 바뀔 때 주석만 남아 거짓말이 된다

---

## 표기

- 상수는 `SCREAMING_SNAKE`, 타입은 서버 enum명을 미러링할 때만 대문자
  (`ROLE`, `HTTP_METHOD`), 그 외 프론트 자체 타입은 `PascalCase`
- **가운뎃점(`·`)을 쓰지 않는다.** 나열은 쉼표(`,`)나 슬래시(`/`)로 한다.
  키보드로 바로 칠 수 없는 기호라 사람이 이어 쓰지 않고, 문서마다 표기가 갈린다.
  문서, 코드 주석, 커밋 메시지 전부에 적용한다
