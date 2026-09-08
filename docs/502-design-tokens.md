# 디자인 토큰

| 버전 | 일시 | 변경 내용 |
| --- | --- | --- |
| v0.1~0.7 | 2026.07~08 | 특정 프로젝트에서 확정한 팔레트, 컴포넌트 스타일, 규칙 |
| v0.8 | 2026.09.08 TUE | 프로젝트 독립 개정. 토큰 접두사를 일반화, 특정 프로젝트의 화면 요소 참조 제거, API 도구 전용 항목을 조건부 절로 |

정의 위치: `src/styles/index.css`. 값은 이 팔레트를 기본으로 쓰고 프로젝트가 필요하면 바꾼다.
토큰 접두사 `--app-` 은 프로젝트 약어로 바꿔도 된다.

---

## 원칙

- **색을 아낀다.** 위계는 보더 + 텍스트 3단계 + 여백으로 만든다
- **면을 나누지 않는다.** 페이지와 카드가 같은 색이고, 구분은 **보더**가 전담한다
- **CTA는 파랑이 아니라 무채색 채움**이다

| 파랑을 쓴다 | 파랑을 쓰지 않는다 |
| --- | --- |
| 입력 포커스 링 | CTA, primary 버튼 |
| 링크 | 아바타 |
| 선택된 항목 표시 | 보조, 아이콘 버튼 |
| 역할 뱃지 같은 소수의 강조 요소 | 카드 강조 |

화면당 파란 요소 몇 개는 허용한다. 금지가 아니라 남발 금지다.

---

## 표면과 텍스트

| 용도 | 토큰 | 라이트 | 다크 |
| --- | --- | --- | --- |
| 표면 1 (카드, 헤더, 패널) | `--app-surface-1` | `#ffffff` | `#000000` |
| 표면 2 (페이지 배경) | `--app-surface-2` | `#ffffff` | `#000000` |
| 표면 3 (선택된 항목) | `--app-surface-3` | `#f2f2f2` | `#242424` |
| 호버 (ghost, 카드, 드롭다운) | `--app-hover-ghost` | `#f4f4f4` | `#1c1c1c` |
| 호버 (아이콘 버튼, 목록 행) | `--app-hover-icon` | `#ebebeb` | `#212121` |
| 텍스트 1 (본문) | `--app-fg-1` | `#171717` | `#ededed` |
| 텍스트 2 (보조) | `--app-fg-2` | `#666666` | `#a1a1a1` |
| 텍스트 3 (흐림, 캡션) | `--app-fg-3` | `#8f8f8f` | `#737373` |
| 보더 | `--app-border` | `#cbcbcb` | `#313131` |
| 보더 (인풋) | `--app-input-border` | `#d4d4d4` | `#303030` |
| 보더 (인풋 포커스) | `--app-input-border-focus` | `#8f8f8f` | `#737373` |
| 배경 (인풋) | `--app-input-bg` | `#fafafa` | `#000000` |

- **표면 1 = 표면 2다.** 토큰을 둘로 유지하는 건 나중에 다시 갈라야 할 때 컴포넌트를 안 고치기 위해서다
- 다크 본문은 순백이 아닌 `#ededed`. 순수 블랙 위의 순백은 대비가 과하다
- **인풋 보더는 일반 보더보다 한 단 옅다.** 라이트는 더 밝게, 다크는 더 어둡게.
  방향은 반대지만 "덜 드러난다"는 뜻은 같다. 다크 인풋 배경이 표면과 같은 순검정이라
  구분은 보더가 전담한다
- **"보더는 접근성상 반드시 있어야 한다"는 근거로 쓰지 않는다.** WCAG 1.4.11은 UI 컴포넌트
  경계에 3:1을 요구하는데, 순검정 대비로 현재 다크 보더 값은 거기에 못 미친다. 통과시키려면
  눈에 띄게 밝은 회색까지 올려야 하고 그러면 이 톤이 깨진다. 시각적 톤을 우선해 미달을
  감수한다. 올릴지 말지는 프로젝트별 판단으로 남긴다. 포커스 링(파랑)은 이 대비와 무관하게
  별도로 작동한다

---

## 강조 — 파랑 3단계

| 단계 | 유틸 | 라이트 | 다크 | 쓰는 곳 |
| --- | --- | --- | --- | --- |
| subtle (흐림) | `bg-accent-subtle` | `#e8f0fe` | `#10243f` | 뱃지, 태그 배경, 항목 하이라이트 |
| muted (중간) | `text-accent-muted` `bg-accent-muted` | `#7aa7f0` | `#2d5a9e` | 보조 강조 |
| strong (원색) | `text-accent-strong` `border-accent-strong` | `#0070f3` | `#0070f3` | 글자, 아이콘, 보더, 링크, 포커스 링 |
| hover | `text-accent-hover` | `#0060d9` | `#3291ff` | 강조 요소 hover |

원색은 라이트와 다크가 같고 hover만 방향이 반대다 (밝은 배경에선 어둡게, 어두운 배경에선 밝게).

**뱃지 패턴** — 역할 뱃지, 상태 뱃지가 공유한다.

```
rounded-full bg-accent-subtle text-accent-strong
px-2.5 py-0.5 text-[10px] font-semibold tracking-wide
```

**항목 하이라이트** — 딥링크로 특정 항목에 진입했을 때. `subtle` 에서 투명으로 빠지는
키프레임을 `index.css` 하단에 둔다.

```css
@keyframes item-highlight {
  from { background-color: var(--color-accent-subtle); }
  to { background-color: transparent; }
}
```

---

## 버튼

**기본은 outline이고, CTA만 채운다. 채움은 파랑이 아니라 무채색이다.**

| 종류 | variant | 스타일 | 쓰는 곳 |
| --- | --- | --- | --- |
| CTA | `default` | 다크=흰 채움/검은 글자, 라이트=검은 채움/흰 글자. hover `/80` | 화면의 주 액션, 보통 1개 |
| 보조 | `outline` | 보더만. 배경 없음. hover 시 배경 옅게 | 그 외 텍스트 버튼 |
| 아이콘 버튼 | `IconButton` | 보더와 배경 없음. hover 시 `--app-hover-icon` 배경 | 패널 토글, 닫기 등 |

- CTA hover는 별도 색이 아니라 **불투명도**(`bg-primary/80`)다. 배경이 비쳐 톤이 뜨고,
  라이트/다크에 hover 색을 따로 정의할 필요가 없다
- 컨트롤 높이는 **`h-10`(40px)** 통일. 버튼과 인풋이 같아야 나란히 놓았을 때 안 어긋난다.
  화면의 주인공이 되는 입력 하나만 그 화면에서 `h-12`
- 아이콘 버튼은 보더를 두지 않는다. 포커스 링만 유지. 공용 `components/IconButton.tsx`
- 버튼에 `cursor: pointer` 를 넣지 않는다 — 네이티브 커서를 따른다 (Base UI, shadcn 기본)

> **구현**: `components/ui/button.tsx` — `size.default` 를 `h-10 px-3` 으로,
> 공통 radius `rounded-md`, `outline` variant의 기본 배경 제거.

**hover 배경 2단계**

| 토큰 | 용도 | 라이트 | 다크 |
| --- | --- | --- | --- |
| `--app-hover-ghost` | ghost 버튼, 카드, 드롭다운 | `#f4f4f4` | `#1c1c1c` |
| `--app-hover-icon` | 아이콘 버튼, 목록 행 | `#ebebeb` | `#212121` |

**링크로 이동하는 버튼**

`Button` 을 쓰지 말고 `<Link>` 에 버튼 스타일을 직접 입힌다. 의미상 `<a>` 가 맞고,
Base UI는 `render` 에 `<a>` 를 넘기면 `nativeButton` 경고를 낸다 (프론트엔드 코드 규약).

```tsx
<Link
  to="/items/new"
  className="inline-flex h-10 items-center gap-1.5 rounded-md bg-primary px-3
             text-sm font-medium text-primary-foreground hover:bg-primary/80"
>
  새 항목
</Link>
```

---

## 인풋

| 항목 | 값 |
| --- | --- |
| 높이 | `h-10` (버튼과 동일) |
| radius | `rounded-md` (6px) |
| 보더 | `border-input-border` — 버튼 보더보다 옅게, **항상 표시** |
| 배경 | `bg-input-bg` — 아주 옅게 |
| 포커스 | **링 없음.** 보더만 `--app-input-border-focus` 로 진해진다 |
| invalid | 보더만 `--destructive`. 링 없음 |

링(ring)은 요소 바깥으로 번져 촘촘한 폼에서 서로 간섭한다. 보더 색만 바꾸면
레이아웃이 흔들리지 않고 변화도 충분히 읽힌다.

포커스에 일반 `--border` 가 아니라 **전용 토큰**을 쓴다. 일반 보더를 재사용하면
평상시 인풋 보더와 차이가 한 단뿐이라 포커스가 들어왔는지 안 읽힌다.

### 에러 상태 — 인풋 보더와 문구까지만

붉게 물드는 범위는 **인풋 보더**와 **그 아래 에러 문구** 둘뿐이다. 라벨은 그대로 둔다.

- `aria-invalid` 는 **인풋에만** 준다
- `Field` 에 `data-invalid` 를 주지 않는다. 주면 `FieldLabel` 까지 destructive로 물든다
- 에러 문구는 `role="alert"` + `text-sm text-destructive`. 인풋 바로 아래
- 문구가 없어졌다 생기며 아래 요소를 밀어내는 것은 허용한다. 자리를 미리 비워 두면
  정상 상태에서 빈 줄이 남는다

**라벨을 안 물들이는 이유**: 잘못된 것은 입력한 값이지 항목명이 아니다. 라벨까지 붉어지면
"이 값이 틀렸다"가 아니라 "이 필드 전체가 문제다"로 읽힌다.

```tsx
<Field>
  <FieldLabel htmlFor="url">URL</FieldLabel>
  <Input id="url" aria-invalid={Boolean(error)} … />
  {error && (
    <p role="alert" className="text-sm text-destructive">{error}</p>
  )}
</Field>
```

> **구현**: `components/ui/input.tsx` — `h-10`, `rounded-md`, 전용 토큰,
> 포커스 링 제거 후 `focus-visible:border-input-border-focus`. 에러 문구는 화면이 직접 그린다.

---

## 로고

| 종류 | 형태 | 쓰는 곳 |
| --- | --- | --- |
| 가로형 | `{ProjectName}` | 진입 화면, 푸터 |
| 축약형 | `{P}` | 파비콘, 좁은 자리 |

- 폰트는 **Geist** 통일 (중괄호 포함). 색은 **무채색**(`--app-fg-1`), 파랑을 쓰지 않는다
- 기본 `text-4xl`, 축약형 `text-lg`. 푸터에서는 `className` 으로 `text-xs` 를 덮어쓴다
- `components/Logo.tsx`. `short` 로 축약형, `as` 로 렌더 태그 전환
- **파비콘**은 검정 배경 + 흰 축약형 정방형 SVG다. 글자를 **path로 outline 변환**해 넣는다 —
  텍스트 노드로 두면 Geist가 없는 환경에서 대체 폰트로 그려져 16px 축소 시 형태가 무너진다

---

## radius

| 토큰 | 값 | 적용 |
| --- | --- | --- |
| `--radius-sm` | 6px | 버튼, 인풋, 목록 행 |
| `--radius-md` | 6px | 위와 같음 |
| `--radius-lg` | 8px | 카드보다 작은 묶음 |
| `--radius-xl` | 12px | 카드 |
| `--radius-ctl` | 6px | 컨트롤 별칭 |
| `--radius-card` | 12px | 카드 별칭 |
| `rounded-full` | 원형 | 아바타, 뱃지, 칩 안의 아이콘 버튼 |

shadcn이 참조하는 `--radius` 는 `8px` 이다. 컨트롤과 카드의 곡률이 같으면 위계가 안 생긴다.

---

## 폰트

```
Geist (라틴) → Pretendard (한글) → system-ui
```

둘 다 CDN (Geist는 Google Fonts, Pretendard는 jsDelivr). `@import` 는 CSS **최상단**.
Geist에 한글 글리프가 없어 한글은 Pretendard가 렌더한다.

```css
--font-sans: "Geist", "Pretendard", system-ui, sans-serif;
--font-heading: var(--font-sans);
```

---

## 한글 타이포그래피 규칙

한글은 같은 px에서 라틴보다 작아 보인다.

| 규칙 | 내용 |
| --- | --- |
| 크기 | 본문은 `text-sm`(14px) 기본, `text-xs`(12px)는 라벨과 캡션에만 |
| 줄간격 | 라틴보다 넉넉하게. `leading-relaxed` 계열 |
| 예외 | 코드, 경로, 숫자 등 라틴 전용 영역은 작게 써도 된다 |

---

## 다크 모드

`<html>` 에 `.dark` 클래스를 붙였다 뗀다 (shadcn 표준). `ThemeContext` 가 토글하고
`localStorage` 에 저장한다. 저장값이 없으면 OS 설정을 따른다.

```css
@custom-variant dark (&:where(.dark, .dark *));

:root { --app-surface-1: #ffffff; ... }
.dark { --app-surface-1: #000000; ... }
```

색은 전부 `--app-*` 로 두고 `.dark` 에서 **값만 교체**한다. 컴포넌트는 `bg-surface-1` 하나만
쓰고 다크 대응을 따로 하지 않는다.

**라이트 모드를 빼지 않는다.** 컴포넌트에 `dark:` 분기가 없는 구조에서 라이트 유지 비용은
거의 0이다. 값 튜닝이 번거로우면 튜닝을 미루되 구조는 건드리지 않는다.

---

## 전역 base

```css
html, body { @apply overscroll-none; }
body { @apply bg-surface-2 text-fg-1; }
* { @apply border-border outline-ring/50; }
```

`overscroll-none` 을 문서 루트에도 건다. 페이지 자체의 바운스와 당겨서 새로고침을 막는다.

---

## Tailwind 유틸

### 자체 토큰

| 유틸 | 값 |
| --- | --- |
| `bg-surface-1` `bg-surface-2` `bg-surface-3` | 표면 3단계 |
| `bg-hover-ghost` `bg-hover-icon` | 호버 배경 2단계 |
| `text-fg-1` `text-fg-2` `text-fg-3` | 텍스트 3단계 |
| `bg-accent-subtle` `*-accent-muted` `*-accent-strong` | 강조 3단계 |
| `text-accent-hover` | 강조 hover |
| `border-input-border` `border-input-border-focus` `bg-input-bg` | 인풋 전용 |

### shadcn 매핑

| shadcn 유틸 | 연결된 값 |
| --- | --- |
| `bg-primary` | **무채색 채움** (다크 흰색 / 라이트 검정) |
| `text-primary-foreground` | 반전색 |
| `bg-accent` | 호버 ghost — **강조색이 아니다** |
| `bg-background` | 표면 2 |
| `bg-card` `bg-popover` | 표면 1 |
| `bg-muted` `bg-secondary` | 표면 3 |
| `text-muted-foreground` | 텍스트 2 |
| `border-border` `border-input` | 보더 |
| `ring` | 강조 파랑 |
| `bg-destructive` | 라이트 `#d83b3a` / 다크 `#e24b4a` |

> shadcn의 `accent` 는 강조색이 아니라 "은은한 hover 배경"이다. 파란 강조는
> `accent-subtle/muted/strong` 을 쓴다. `primary` 도 파랑이 아니다.

---

## 크기

- 헤더 **52px** (`px-4 py-2.5` + 32px 콘텐츠)
- 푸터 **32px** (`h-8`)
- 컨트롤 (버튼, 인풋) **40px** (`h-10`)
- 아이콘 버튼 **32px** (`size-8`)
- 아바타 **32px**, 원형

---

## 보더를 두는 곳 / 안 두는 곳

| 위치 | 보더 |
| --- | --- |
| 헤더 | **스크롤 시에만** (`scrollY > 60`) |
| 리사이즈 가능한 좌우 패널 | 없음 (리사이즈 구분선이 대신) |
| 카드, 목록 행 | 있음 |
| 상단 알림 배너 | 아래쪽만 (`border-b`) |

전체 높이를 고정한 레이아웃(`h-dvh`)은 window 스크롤이 없어 헤더 보더가 뜨지 않는다 (의도).

**리사이즈 구분선이 보더 역할을 한다.** 컬럼 사이의 `Separator` 는 평소에는 보이지 않고
호버할 때만 드러난다. 항상 보이는 선을 그으면 세로선이 두 줄 생기고, 드래그 가능한
지점인지도 알 수 없다. 패널에 `border-l` 을 두면 구분선과 겹쳐 이중선이 된다.

---

## API 도구인 경우 — 메서드 뱃지와 변경 마커

OpenAPI를 다루는 프로젝트에만 적용한다.

### 메서드 뱃지

**라이트는 솔리드 (색 배경 + 흰 글자), 다크는 색 글자 + 같은 색 반투명 배경.**
목록에서 메서드가 세로로 늘어설 때 컬러 텍스트만으로는 스캔이 안 되고, 짧은 이름(GET)과
긴 이름(DELETE)의 무게가 어긋난다.

| 메서드 | 라이트 (배경) | 다크 (글자) |
| --- | --- | --- |
| GET | `#067a2e` | `#00cf39` |
| POST | `#0066cc` | `#00a4ff` |
| PUT | `#007a78` | `#00f1f0` |
| PATCH | `#9a3beb` | `#d16eff` |
| DELETE | `#d6006a` | `#ff358d` |

- 다크 배경은 **같은 색 + 알파 `26` (약 15%)**. 순검정 위에서 솔리드는 너무 튄다
- `--app-*-border` 는 전부 `transparent`. 배경이 있으면 보더가 이중선이 된다
- **가운데 정렬**, 폭 `min-w-[52px]` 로 목록에서 경로가 세로 정렬되게
- **저장값은 소문자, 표시만 대문자.** OAS Path Item의 키가 소문자다. 뱃지가 `uppercase`
  클래스로 올리고 호출부에서 `toUpperCase()` 를 부르지 않는다
- 5종 밖(`head`, `options`, `trace`)은 **무채색** `FallbackBadge` (`bg-surface-3 text-fg-2`).
  관례가 없는 메서드에 임의로 색을 주면 5종의 색 규칙이 흐려진다
- **PUT 시안, PATCH 보라는 Swagger UI 관례(주황, 민트)와 다르다.** 색상환에서 5종이 고르게
  벌어지는 배치를 우선했다. GET 초록, POST 파랑, DELETE 빨강은 관례대로다
- **`destructive` 는 DELETE 색과 다르다.** DELETE는 마젠타, `destructive` 는 붉은색이다.
  에러 문구와 파괴적 액션에만 쓴다

### 변경 마커

엔드포인트의 변경 상태 `+` `~` `-`. 취소선을 쓰지 않고 색과 기호로만 구분한다.

| 마커 | 뜻 | 색 |
| --- | --- | --- |
| `+` | 추가 | 초록 (GET 계열) |
| `~` | 수정 | 노랑/주황 계열 — 프로젝트에서 확정 |
| `-` | 삭제 | 빨강 (`destructive` 계열) |

DELETE 메서드 색(마젠타)과 삭제 마커 색(빨강)이 다르다는 점에 주의한다.
