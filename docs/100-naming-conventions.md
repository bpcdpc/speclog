# 네이밍 컨벤션

| 버전 | 일시 | 변경 내용 |
| --- | --- | --- |
| v0.1 | 2026.07.05 SUN | 최초 작성 |
| v0.2 | 2026.07.13 MON | NestJS 구성요소 접미사 표로 통합 |
| v0.3 | 2026.09.08 TUE | 프로젝트 독립 개정. 특정 프로젝트 이름과 도메인 예시 제거, 프레임워크 절을 조건부로, 배치 규칙을 구조 유형별로 |

프로젝트와 언어 스택에 관계없이 적용한다. TypeScript 기준으로 쓰되 원칙은 다른 언어에도 같다.

---

## 1. 함수명

- camelCase, 동사로 시작
  - 예: `fetchOrders`, `validateInput`, `resolveRef`, `parseFromUrl`
- boolean 반환 함수는 `is` / `has` / `can` 접두사
  - 예: `isValid`, `hasError`, `canEdit`

## 2. 변수명

- camelCase, 명사
  - 예: `rawJson`, `orderList`, `currentUser`
- boolean 변수는 `is` / `has` 접두사
  - 예: `isDeleted`, `hasChildren`
- 고정 상수만 UPPER_SNAKE_CASE
  - 예: `DEFAULT_TITLE`, `MAX_RETRY`

## 3. 타입 · 인터페이스 · 클래스명

- PascalCase, 명사
- 클래스: `OrderParser`, `UserService`
- 인터페이스 / 타입: `ParsedOrder`, `UserSummary`

## 4. enum

- 이름과 값 모두 UPPER_SNAKE_CASE, 명사
- 예: `ORDER_STATUS { PENDING, PAID, SHIPPED }`, `ROLE { OWNER, MEMBER }`
- TypeScript에서는 `enum` 키워드 대신 `as const` 배열 + 유니온 타입을 쓴다 (프론트엔드 코드 규약 참고)

## 5. 파일명

### 5-1. 순수 유틸 / 헬퍼 / 모듈

- kebab-case, 명사
- 파일은 명사로 식별하고, 동사는 내부 함수명이 담당
  - `ref-resolver.ts` (파일) 안에 `resolveRef()` (함수)
- 예: `date-utils.ts`, `ref-resolver.ts`, `input-validator.ts`

### 5-2. 프레임워크 구성요소 (해당 시)

NestJS처럼 역할별 파일 접미사 관행이 있는 프레임워크를 쓸 때만 적용한다.
프레임워크의 자동 생성 규칙(`nest g` 등)을 그대로 따른다.

- kebab-case + 점 구분 `<도메인|이름>.<역할>.ts`

| 역할 | 접미사 | 예시 |
| --- | --- | --- |
| 컨트롤러 | `.controller.ts` | `users.controller.ts` |
| 서비스 | `.service.ts` | `orders.service.ts` |
| 모듈 | `.module.ts` | `orders.module.ts` |
| DTO | `.dto.ts` | `create-user.dto.ts` |
| 타입 정의 | `.type.ts` | `order.type.ts` |
| 가드 | `.guard.ts` | `membership.guard.ts` |
| 데코레이터 | `.decorator.ts` | `role.decorator.ts` |
| 전략 (Passport) | `.strategy.ts` | `jwt.strategy.ts` |

프레임워크가 없는 프로젝트(CLI, 라이브러리)는 5-1만 쓴다.

### 5-3. React 컴포넌트 (해당 시)

- PascalCase, 컴포넌트명과 파일명 일치
- 예: `EndpointSidebar.tsx`, `MethodBadge.tsx`
- 훅은 `use` 접두사 camelCase: `useSpecCache.ts`

## 6. 폴더명

- kebab-case, 명사
- 기본은 복수형. `auth` 처럼 셀 수 없는 명사나 관행적인 폴더명은 단수 유지
- 예: `src/users/`, `src/orders/`, `src/auth/`, `src/common/`

## 7. 배치 규칙

구조 유형에 따라 둘 중 하나를 쓴다.

**도메인 폴더 구조** (백엔드, 프레임워크 기반)

- 여러 도메인이 공유하는 요소 → `src/common/` 하위 (`src/common/decorators/`, `src/common/utils/`)
- 특정 도메인 전용 요소 → 해당 도메인 폴더 내부 (`src/users/utils/`)

**계층 폴더 구조** (CLI, 도구, 라이브러리)

- 역할별로 최상위를 가른다 (`src/core/`, `src/cli/`, `src/server/`)
- 안쪽 계층이 바깥 계층을 모른다. 의존 방향은 한쪽이다
- 공유 유틸은 가장 안쪽 계층에 둔다

---

## 요약 표

| 대상 | 규칙 | 예시 |
| --- | --- | --- |
| 함수 | camelCase, 동사로 시작 | `fetchOrders`, `isValid` |
| 변수 | camelCase, 명사 | `rawJson`, `isDeleted` |
| 상수 | UPPER_SNAKE_CASE, 명사 | `MAX_RETRY` |
| 클래스/타입/인터페이스 | PascalCase, 명사 | `OrderParser`, `ParsedOrder` |
| enum (이름·값) | UPPER_SNAKE_CASE, 명사 | `ORDER_STATUS { PAID }` |
| 파일 (순수 유틸) | kebab-case, 명사 | `ref-resolver.ts` |
| 파일 (프레임워크 구성요소) | `<도메인\|이름>.<역할>.ts` | `orders.service.ts` |
| 파일 (React 컴포넌트) | PascalCase | `MethodBadge.tsx` |
| 폴더 | kebab-case, 명사, 기본은 복수형 | `orders/` |
