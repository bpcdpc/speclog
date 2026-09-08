# 프론트엔드 기술 스택과 세팅

| 버전 | 일시 | 변경 내용 |
| --- | --- | --- |
| v0.1~0.8 | 2026.07~08 | 특정 프로젝트의 스택, 세팅, 진행 기록 |
| v0.9 | 2026.09.08 TUE | 프로젝트 독립 개정. 진행 기록(구현 순서, 배관, 배포)을 전부 걷어내고 스택 선택과 세팅 절차만 남김 |

이 스택을 쓰는 프로젝트의 시작 절차다. 새 프로젝트에서 그대로 따라 한다.
프로젝트별로 필요 없는 항목(인증, 마크다운 등)은 뺀다.

---

## 기술 스택

| 항목 | 선택 | 필수 |
| --- | --- | --- |
| 빌드 | Vite + React + TypeScript | ✓ |
| 스타일 | Tailwind CSS v4 (`@tailwindcss/vite`) | ✓ |
| 컴포넌트 | shadcn/ui (Base UI 프리미티브, Nova 프리셋, Lucide 아이콘) | ✓ |
| 라우팅 | React Router (`createBrowserRouter`) | ✓ |
| 서버 상태 | TanStack Query | ✓ |
| 클라이언트 상태 | `useState` / Context | ✓ |
| HTTP | `fetch` 래퍼 자체 구현 (`lib/api/client.ts`). axios 없음 | ✓ |
| 폰트 | Geist(라틴) + Pretendard(한글), CDN | ✓ |
| 다크모드 | `<html>` 에 `.dark` 클래스 토글 | ✓ |
| 인증 | JWT, `localStorage` 보관 | 인증이 있을 때 |
| 리사이즈 패널 | `react-resizable-panels` v4 | 다중 컬럼 화면이 있을 때 |
| 마크다운 렌더 | `react-markdown` | 마크다운 표시가 있을 때 |

**HTTP 라이브러리를 넣지 않는 이유.** 필요한 것이 인증 헤더 자동 첨부와 에러 형태 통일
둘뿐이다. 백엔드의 실패 응답 형태가 일정하면 응답을 `ApiError` 하나로 좁히는 데 30줄이면
된다. 인터셉터 체인이나 취소 토큰을 쓸 일이 없어 의존성 값이 안 나온다.

**`react-resizable-panels` 는 v4다.** v3에서 API가 전부 바뀌었다. 검색으로 나오는 예제
대부분이 v3라 그대로 쓰면 안 된다.

---

## 세팅 순서

**1. Vite 프로젝트 생성**

```bash
npm create vite@latest -- --template react-ts
```

`App.tsx` 와 `App.css` 는 삭제한다. `main.tsx` 가 `RouterProvider` 를 직접 렌더한다.

**2. 라우터**

```bash
npm install react-router-dom
```

**3. Tailwind CSS v4**

```bash
npm install tailwindcss @tailwindcss/vite
```

```ts
// vite.config.ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({ plugins: [react(), tailwindcss()] });
```

v4에는 `tailwind.config.js` 가 없다. `postcss.config.js` 도, content glob 설정도 불필요하다.

**4. 경로 별칭 `@/*`**

```bash
npm install -D @types/node
```

`tsconfig.json` 과 `tsconfig.app.json` 양쪽에 `"paths": { "@/*": ["./src/*"] }` 를 넣고,
`vite.config.ts` 에 `resolve.alias: { "@": path.resolve(__dirname, "./src") }` 를 추가한다.
`baseUrl` 은 넣지 않는다 (최신 TS에서 deprecated).

**5. shadcn/ui**

```bash
npx shadcn@latest init
```

- Component library → **Base** (Recommended)
- Preset → **Nova** (Lucide / Geist)

경로 별칭(4)이 먼저 잡혀 있어야 한다. init이 `components.json`, `lib/utils.ts`,
`index.css` 색 변수 블록을 생성하고 Base UI 프리미티브를 설치한다.

> `@fontsource-variable/geist` 는 쓰지 않는다. 폰트는 CDN으로 불러온다.

**6. 디자인 토큰 — `src/styles/index.css`**

shadcn이 넣은 색 변수를 우리 토큰에 매핑하고 다크 방식과 폰트를 정리한다.
`components/ui/` 의 버튼, 인풋 스타일 값도 이 단계에서 함께 맞춘다.
값과 대상 파일은 디자인 토큰 문서.

`main.tsx` 에서 `import "@/styles/index.css";`.

**7. 개발 서버 프록시**

```ts
// vite.config.ts
server: {
  proxy: { "/api": "http://localhost:3000" },
}
```

API 경로는 항상 상대경로 `/api` 다. 개발에서는 이 프록시가, 배포에서는 정적 파일을 서빙하는
쪽이 백엔드로 넘긴다. 브라우저가 보는 오리진은 어느 쪽이든 하나라 **환경변수 분기가 없다.**
`VITE_API_URL` 같은 것을 두지 않는다.

프론트와 API 서버가 같은 프로세스인 프로젝트(로컬 도구 등)는 프록시 자체가 필요 없다.

**8. 필요에 따라 추가**

```bash
npm install @tanstack/react-query     # 데이터 배관 시작 시
npm install react-resizable-panels    # 다중 컬럼 리사이즈 (v4)
npm install react-markdown            # 마크다운 표시
```

---

## 권장 구현 순서

화면을 목 데이터로 먼저 세우고, 실 API 연결은 **도메인 단위**로 따로 끊는다.
한 화면을 통째로 교체하면 그 화면이 쓰는 도메인 전부가 한 커밋에 들어와 되돌리기 어렵다.

| 순서 | 내용 |
| --- | --- |
| 0 | 디자인 토큰, 폰트, 다크 — `styles/index.css` |
| 1 | shadcn 세팅, 토큰 매핑, 경로 별칭 |
| 2 | 뼈대 배선 — `ThemeProvider` + `RouterProvider` |
| 3 | 라우터 + stub 페이지 |
| 4 | 레이아웃 — 헤더, 푸터, 레이아웃 컴포넌트 |
| 5 | 공용 UI — 뱃지, 로고, 빈 상태, 제목 |
| 6~ | 화면들 (목 데이터) |
| 배관 | 타입 정리 → `client.ts` + `QueryClientProvider` → 도메인별 API 교체 |
