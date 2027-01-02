# SpecLog 기능 정의서 (함수 목록)

| 버전 | 일시 | 변경 내용 |
| --- | --- | --- |
| v0.1 | 2026.09.07 MON | 최초 작성. 기능 요구사항 문서 v0.1, 저장 스키마 문서 v0.1 기준 |
| v0.2 | 2026.09.19 SAT | `normalizeSpec` 긴 숫자 보존. 읽기 함수 CR 제거. `isSpecConflicted`, `stageSpec`, `runResolve` 추가 |
| v0.3 | 2026.09.19 SAT | `writeWorkingSpec`, `writeSnapshot` 원자적 쓰기. `runDefault` M1 범위 |
| v0.4 | 2027.01.01 FRI | `isOversize` 응답 바이트 기준, 호출 순서. `checkHead` M1 범위. `resolveSpeclogDir` 비동기, `readRepoRoot`, `writeIfAbsent` 추가 |
| v0.5 | 2027.01.01 FRI | `readRepoConfig` 높은 `version` 과 읽을 수 없는 파일에서 던짐. `writeRepoConfig` 인자 |
| v0.6 | 2027.01.01 FRI | 폴러: 간격 기준, 백오프 방식, 타임아웃 10초, 받는 도중 크기 확인, 쓰기 순서, 문제 종류, `status` 이벤트 시점 |
| v0.7 | 2027.01.01 FRI | 폴러: `createPollerState`, `nextPollDelay` 추가, `state` 항목 |
| v0.8 | 2027.01.02 SAT | 포트 스캔 목록과 방식, `probeSpec` 추가. `confirmCandidate` 를 `chooseCandidate` 로. `promptSpecUrl` 확인 절차. 폴러 상태의 원인 문구 |
| v0.9 | 2027.01.02 SAT | `probeSpec` 반환, `scanTargets`, `openPrompt`, `formatEvent` 추가. 묻는 함수의 인자. `status` 이벤트 순서와 요청 실패의 원인 |
| v0.10 | 2027.01.02 SAT | `isSpecConflicted` 를 `readSpecConflict` 로. `readSpecAt` 의 `:3` 과 원본 출력. `runResolve` 의 충돌 상태와 선택 순서 |

실제로 작성할 함수의 목록이다. 시그니처는 TypeScript로 적되 세부 타입은 생략한다.
API 명세 문서 의 HTTP 엔드포인트와 MCP 도구는 여기의 코어 함수를 그대로 노출한다.
네이밍은 네이밍 컨벤션 문서 — 함수는 camelCase 동사, 파일은 kebab-case 명사.
부록 A가 UC마다 호출 순서를 추적한다.

---

## 0. 패키지 배치

```
src/
  core/         # 순수 로직. 파일시스템과 git만 의존. HTTP, MCP를 모른다
  poller/       # 수집 루프
  server/       # 웹 UI용 HTTP 서버
  mcp/          # MCP 서버
  cli/          # 진입점
  web/          # 프론트엔드 (SpecNote 이관)
```

코어는 어댑터를 모르고, 어댑터끼리도 서로 모른다. 어댑터가 코어를 부를 때 폴러 상태처럼
프로세스에만 있는 값은 인자로 넘긴다.

---

## 1. core/ — 공통

### `ids.ts`

| 함수 | 시그니처 | 역할 |
| --- | --- | --- |
| `newUlid` | `() => string` | |
| `ulidToTime` | `(ulid) => Date` | 스냅샷 파일명에서 시각 |
| `makeEndpointKey` | `(method, path) => string` | `"get /courses/{id}"` |

### `hash.ts`

| 함수 | 시그니처 | 역할 |
| --- | --- | --- |
| `sha256Hex` | `(text) => string` | 64자. `specHash` 와 폴링 비교 |
| `shortHash` | `(hex) => string` | 앞 12자. 파일명 |

### `normalizer.ts`

| 함수 | 시그니처 | 역할 |
| --- | --- | --- |
| `normalizeSpec` | `(raw) => string` | 파싱 → 키 재귀 정렬(배열 제외) → 2칸 들여쓰기 → 끝 줄바꿈. 유효숫자 16자리 이상 숫자 리터럴은 원문 보존. 스키마 2절 |
| `sortKeysDeep` | `(value) => unknown` | |

### `git.ts`

시스템 git을 자식 프로세스로 실행한다. git이 없거나 저장소가 아니면 `null` 또는 빈 배열을
돌려주고 던지지 않는다 — FR-4.11의 근거.

| 함수 | 시그니처 | 역할 |
| --- | --- | --- |
| `isGitRepo` | `(dir) => Promise<boolean>` | FR-4.11 |
| `readRepoRoot` | `(dir) => Promise<string \| null>` | `git rev-parse --show-toplevel` |
| `readHeadSha` | `(dir) => Promise<string \| null>` | 커밋 감지 (폴러가 5초마다 비교) |
| `readUserEmail` | `(dir) => Promise<string \| null>` | FR-2.9 |
| `listSpecCommits` | `(dir) => Promise<Commit[]>` | `git log -- .speclog/spec.json`. sha, author, date, subject, body. 최신 위 |
| `readSpecAt` | `(dir, ref) => Promise<string \| null>` | `git show <ref>:.speclog/spec.json`. `HEAD`, sha, 태그. 충돌 중에는 `:3` 으로 상대 쪽을 읽는다. 출력을 다듬지 않고 받는다 — 끝 줄바꿈이 빠지면 해시가 달라진다. CR 제거 (FR-2.14) |
| `isSpecModified` | `(dir) => Promise<boolean>` | `git status --porcelain -- .speclog/spec.json` |
| `didCommitTouchSpec` | `(dir, sha) => Promise<boolean>` | FR-4.10 판정용 |
| `readSpecConflict` | `(dir) => Promise<string \| null>` | `git status --porcelain` 에서 `.speclog/spec.json` 의 충돌 상태 코드. `UU`, `AA`, `UD`, `DU` 같은 두 글자이고 충돌이 아니면 `null`. FR-9.4 |
| `stageSpec` | `(dir) => Promise<void>` | `git add .speclog/spec.json`. FR-9.4 |

---

## 2. core/ — 저장

### `paths.ts`

| 함수 | 시그니처 | 역할 |
| --- | --- | --- |
| `resolveSpeclogDir` | `(cwd) => Promise<string>` | git 루트의 `.speclog`. git 저장소가 아니면 `cwd` 기준 |
| `snapshotFileName` | `(id, hash) => string` | `<ulid>-<hash12>.json` |

### `jsonl.ts`

| 함수 | 시그니처 | 역할 |
| --- | --- | --- |
| `appendLine` | `(file, record) => Promise<void>` | LF 종결 |
| `readLines` | `<T>(file) => Promise<T[]>` | `id` dedupe, meta 제외, 모르는 `t` 무시 |
| `initJsonl` | `(file) => Promise<void>` | meta 줄만 |

### `spec-store.ts`

| 함수 | 시그니처 | 역할 |
| --- | --- | --- |
| `readWorkingSpec` | `(dir) => Promise<string \| null>` | 워킹 트리 `spec.json`. 없으면 `null`. CR 제거 (FR-2.14) |
| `writeWorkingSpec` | `(dir, normalized) => Promise<void>` | 임시 파일에 쓰고 rename. FR-1.4 |
| `writeSnapshot` | `(dir, normalized, hash) => Promise<void>` | 같은 해시 파일이 있으면 만들지 않는다. 임시 파일에 쓰고 rename |
| `isOversize` | `(bytes) => boolean` | 응답의 바이트 수가 50MB(50 × 1024 × 1024)를 넘는지. 정규화 전에 본다. FR-1.5 |

### `entry-store.ts`

| 함수 | 시그니처 | 역할 |
| --- | --- | --- |
| `createEntry` | `(dir, { specHash, endpointKey?, text }) => Promise<EntryRecord>` | id, author, createdAt 채워 append. 빈 text 거부. FR-5.1~5.3 |
| `createRelink` | `(dir, { from, to }) => Promise<RelinkRecord>` | FR-8.1 |
| `readEntries` | `(dir) => Promise<EntryRecord[]>` | 원본 |
| `readRelinks` | `(dir) => Promise<RelinkRecord[]>` | |
| `buildAliasMap` | `(relinks) => AliasMap` | from → to. 최신 우선, 추이적. 스키마 5절 |
| `resolveKey` | `(key, aliasMap, specIndex) => string` | 그 스펙 버전에 from과 to가 공존하면 적용 안 함 (FR-8.6) |

### `config-store.ts`

| 함수 | 시그니처 | 역할 |
| --- | --- | --- |
| `readRepoConfig` | `(dir) => Promise<RepoConfig \| null>` | 없으면 `null`. `version` 이 아는 값보다 높으면 업그레이드 안내를 담아 던진다 (FR-2.15). 그 밖에 읽을 수 없어도 던진다 (FR-2.16) |
| `writeRepoConfig` | `(dir, { specUrl }) => Promise<void>` | `version` 은 이 SpecLog가 아는 값으로 쓴다. FR-1.9 |
| `readAiKey` | `() => string \| null` | `process.env.ANTHROPIC_API_KEY` |
| `initSpeclogDir` | `(dir) => Promise<void>` | 디렉터리, `.gitignore`, `.gitattributes`, `entries.jsonl`. FR-2.10 |

### `fs-utils.ts`

| 함수 | 시그니처 | 역할 |
| --- | --- | --- |
| `writeIfAbsent` | `(file, content) => Promise<void>` | 없을 때만 쓴다. `initSpeclogDir` 와 `initJsonl` 의 멱등성. FR-2.10 |

---

## 3. core/ — 스펙 해석

### `spec-index.ts`

| 함수 | 시그니처 | 역할 |
| --- | --- | --- |
| `parseSpec` | `(text) => ParsedSpec \| null` | 파싱 실패면 `null`. FR-2.13 |
| `buildSpecIndex` | `(parsed) => SpecIndex` | `Map<endpointKey, operation>` + components + info. 경로 수준 파라미터를 각 메서드에 합친다 |
| `listEndpoints` | `(index) => EndpointSummary[]` | key, tags, summary. 원본 순서 |
| `summarizeEndpoint` | `(index, key) => EndpointBrief` | 요청/응답/에러 형태 요약. MCP 1층 |
| `getOperation` | `(index, key) => Operation \| null` | |
| `expandOperation` | `(index, key) => ExpandedOperation` | `$ref` 를 푼 operation. 비교용. 순환은 이름으로 대체 |

### `ref-resolver.ts`, `example-builder.ts`

SpecNote 이관. `createRefResolver(components)`, `buildExample(schema, resolver)`.

---

## 4. core/ — diff

### `spec-differ.ts`

| 함수 | 시그니처 | 역할 |
| --- | --- | --- |
| `diffSpecs` | `(before: SpecIndex, after: SpecIndex, aliasMap) => SpecDiff` | 엔드포인트 단위. `expandOperation` 으로 비교. 별칭 맵으로 이름 바뀐 키를 짝짓는다. FR-4.1 |
| `diffOperation` | `(before, after) => OperationChange[]` | 파라미터, 바디, 응답 |
| `diffSchema` | `(before, after) => SchemaChange[]` | 재귀 |
| `summarizeDiff` | `(diff) => { added, modified, removed }` | "+2 ~1 -1" |

`SpecDiff` 는 `Map<endpointKey, { kind, renamedFrom?, changes }>`. breaking 판정 없음 —
나중에 `classifyBreaking(diff)` 한 함수로 얹는다.

### `rename-candidates.ts`

| 함수 | 시그니처 | 역할 |
| --- | --- | --- |
| `findRenameCandidates` | `(diff, before, after) => RenamePair[]` | 사라진 키 × 생긴 키. FR-8.2 |
| `scoreSimilarity` | `(opA, opB) => number` | 정렬에만 쓴다 |

---

## 5. core/ — 이력 (파생값)

스키마 7~8절. 저장 없이 git과 파일에서 계산한다.

### `history.ts`

| 함수 | 시그니처 | 역할 |
| --- | --- | --- |
| `loadHistory` | `(dir) => Promise<History>` | 스펙 커밋 목록, 각 커밋의 스펙 해시, entries, 별칭 맵, 워킹 트리 스펙, HEAD 스펙을 한 번에 |
| `resolveCurrentSpec` | `(history) => string \| null` | 워킹 트리 `spec.json`. 없으면 HEAD의 것 |
| `getTimeline` | `(history) => TimelineRow[]` | 스펙 커밋 행 — sha, author, date, subject, 변경 요약 |
| `getCommitDetail` | `(history, sha) => CommitDetail` | body, 직전 스펙 커밋 대비 diff, 그 `specHash` 의 기록, 재연결 후보 |
| `getEndpointHistory` | `(history, key) => EndpointHistoryItem[]` | 이 키(별칭 포함)가 바뀐 커밋만. diff 조각 + subject + 기록 |
| `getUncommittedChanges` | `(history) => SpecDiff` | 워킹 트리 대 HEAD. FR-4.6 |
| `listHistoricalEndpoints` | `(history) => endpointKey[]` | 과거 키 합집합 − 현재 키. FR-3.4 |
| `getSpecAt` | `(history, ref) => SpecIndex` | 시점 보기. FR-4.7 |
| `compareRefs` | `(history, a, b \| 'current') => Comparison` | diff + 구간 커밋 + 기록. FR-4.9 |
| `findRemovalCommit` | `(history, key) => Commit \| null` | 이 키가 사라진 커밋. 삭제 엔드포인트에서 재연결 시작 시 |
| `detectStagingMiss` | `(dir, prevHead, newHead) => Promise<boolean>` | 커밋이 스펙을 안 건드렸는데 워킹 트리가 수정 상태. FR-4.10 |

`History` 의 커밋별 스펙 본문은 필요할 때 `readSpecAt` 으로 읽고 프로세스 안에서 캐시한다.
sha 기준이라 캐시 무효화가 필요 없다.

---

## 6. core/ — AI

| 파일 | 함수 | 시그니처 | 역할 |
| --- | --- | --- | --- |
| `question-builder.ts` | `buildTemplateQuestion` | `(change) => string` | 키 없을 때 |
| | `buildAiQuestion` | `(change, commit, apiKey) => Promise<string>` | diff + 커밋 메시지. FR-6.2 |
| `changelog-builder.ts` | `buildChangelog` | `(comparison, apiKey \| null) => Promise<string>` | 키 없으면 diff 목록만. FR-6.3 |

---

## 7. poller/

### `poller.ts`

| 함수 | 시그니처 | 역할 |
| --- | --- | --- |
| `startPoller` | `(dir, specUrl, onEvent) => PollerHandle` | 앞 요청이 끝난 뒤 5초 간격의 루프. 첫 폴링은 즉시 한다. `stop`, `getStatus` |
| `pollOnce` | `(state) => Promise<PollResult>` | 요청(받는 도중 크기 확인) → 1차 해시 → 정규화 → 2차 해시 → `writeSnapshot` → `writeWorkingSpec`. 스냅샷을 먼저 쓴다 — 그 사이에 죽어도 재시작하면 `spec.json` 이 다시 쓰이고 스냅샷은 남아 있다. 직전 해시는 쓰기가 끝난 뒤 갱신한다. 요청이 실패하면 간격을 두 배씩 최대 60초까지 늘리고 응답을 받으면 5초로 복귀 |
| `checkHead` | `(state) => Promise<boolean>` | `readHeadSha` 로 직전 값과 비교. **HTTP 백오프와 무관하게 5초 고정.** 바뀌면 `detectStagingMiss` 후 `head` 이벤트. M1은 `detectStagingMiss` 없이 `head` 이벤트만. HEAD를 읽지 못한 경우는 변화로 치지 않는다 |
| `fetchSpec` | `(url) => Promise<string>` | 타임아웃 10초. 받은 바이트를 세다가 `isOversize` 가 참이 되면 요청을 끊는다. 요청 실패와 크기 초과를 가려서 던진다 |
| `createPollerState` | `(dir, specUrl) => Promise<PollerState>` | 시작 상태. 비교 기준을 `readWorkingSpec` 의 해시로 잡는다. 읽지 못하면 기준 없이 시작한다 |
| `nextPollDelay` | `(state) => number` | 다음 요청까지의 간격. 요청 실패 횟수로 계산한다 |
| `getPollerStatus` | `(state) => PollerStatus` | 연결 여부, 마지막 성공 시각, 문제 종류(요청 실패, JSON 아님, 크기 초과, 쓰기 실패)와 원인 문구, 스테이징 누락 경고. FR-1.7 |

`state` — 직전 원본 해시, 직전 정규화 해시, 직전 HEAD sha, 연결 여부, 마지막 성공 시각, 연속 실패 횟수, 문제 종류.
시작 시 `readWorkingSpec` 의 해시로 초기화한다 (FR-1.6). 폴러는 `spec`, `head`, `status`
세 종류의 이벤트를 `onEvent` 로 낸다. `status` 는 상태가 바뀔 때만 낸다. 마지막 성공 시각은
응답을 받아 정규화까지 된 때다 — 내용이 직전과 같아 일찍 끝난 경우도 성공이다.
`status` 는 `spec` 보다 먼저 낸다. 요청 실패는 원인이 달라져도 다시 알린다.

### `port-scanner.ts`

| 함수 | 시그니처 | 역할 |
| --- | --- | --- |
| `scanForSpec` | `() => Promise<SpecCandidate[]>` | 열린 포트를 먼저 찾고 그 포트에만 경로를 요청한다. 제목, 엔드포인트 수 포함. FR-1.8 |
| `probeSpec` | `(url) => Promise<ProbeResult>` | 주소 하나를 요청해 후보인지 본다. JSON 객체이고 `openapi` 문자열과 `paths` 객체가 있어야 한다. 타임아웃 2초. 아니면 이유를 돌려준다 |
| `scanTargets` | `(ports, paths) => Promise<SpecCandidate[]>` | `scanForSpec` 의 본체. 포트와 경로를 받는다 |

포트는 3000~3009, 8000~8009, 8080~8089, 4000, 5000이다. 경로는 `/api-json`, `/docs-json`,
`/swagger-json`, `/openapi.json`, `/v3/api-docs`, `/swagger/v1/swagger.json`, `/openapi/v1.json`,
`/documentation/json` 이다. 목록에 없는 구성은 직접 입력한다. `swagger: "2.0"` 문서는 후보로 보지 않는다.

---

## 8. server/

| 파일 | 함수 | 시그니처 | 역할 |
| --- | --- | --- | --- |
| `server.ts` | `startServer` | `(dir, poller, port) => Promise<{ url, stop }>` | `127.0.0.1` 바인딩. FR-10.1 |
| `events.ts` | `startEventStream` | `(req, res, poller) => void` | `GET /events` SSE. 폴러의 `spec`, `head`, `status` 이벤트를 브라우저에 민다. 단방향 |
| `security.ts` | `checkHost` | `(req) => boolean` | FR-10.2 |
| | `checkOrigin` | `(req) => boolean` | 변경 요청. FR-10.3 |

핸들러 목록은 API 명세 문서 에서 확정한다. 핸들러는 5절과 2절의 함수를 감쌀 뿐이다.

## 9. mcp/

| 함수 | 시그니처 | 역할 |
| --- | --- | --- |
| `startMcpServer` | `(dir) => Promise<void>` | stdio. FR-7.1 |
| `registerTools` | `(server, dir) => void` | 3~5개. 각 도구는 3절, 5절 함수 호출 |

## 10. cli/

| 함수 | 시그니처 | 역할 |
| --- | --- | --- |
| `runDefault` | `(cwd) => Promise<void>` | init 확인 → 설정 확보 → 폴러 + 서버 → 브라우저. FR-9.1. M1은 폴러만, 터미널 출력 |
| `runInit` | `(cwd) => Promise<void>` | FR-9.2 |
| `runMcp` | `(cwd) => Promise<void>` | FR-9.3 |
| `chooseCandidate` | `(prompt, candidates) => Promise<SpecCandidate \| null>` | 하나면 Y/n, 여럿이면 번호로 고른다. 거부하면 `null` |
| `promptSpecUrl` | `(prompt) => Promise<string>` | 후보가 없거나 거부했을 때. `http://` 가 빠지면 붙인다. `probeSpec` 이 실패하면 이유를 보여주고 다시 묻는다 |
| `openPrompt` | `() => Prompt` | 터미널 입력 하나를 열어 묻는 함수들이 같이 쓴다 |
| `formatEvent` | `(event) => string` | 폴러 이벤트 하나를 터미널 한 줄로. M1 |
| `openBrowser` | `(url) => Promise<void>` | |
| `runResolve` | `(cwd) => Promise<void>` | `readSpecConflict` 가 `null` 이면 종료. `UU`, `AA`, `UD`, `DU` 가 아니면 다루지 않는다고 알리고 종료. `fetchSpec` 과 `normalizeSpec` 이 되면 그것을, 안 되면 `readSpecAt('HEAD')`, 그것도 없으면 `readSpecAt(':3')` 을 `writeWorkingSpec`. 그 뒤 `stageSpec`. `config.json` 은 `readRepoConfig` 로 읽는다 (FR-2.15, 2.16). FR-9.4 |

---

## 부록 A. UC × 함수 추적표

`web/` 는 브라우저 안에서 끝나는 동작이다.

| UC | 단계 | 함수 |
| --- | --- | --- |
| **1 최초 설정** | 실행 | `runDefault` → `resolveSpeclogDir` → `initSpeclogDir` (→ `initJsonl`) |
| | 설정 확보 | `readRepoConfig` → 없으면 `scanForSpec` (→ `probeSpec`) → `chooseCandidate` → 거부/실패 시 `promptSpecUrl` (→ `probeSpec`) → `writeRepoConfig` |
| | 기동 | `startPoller` → `startServer` → `openBrowser` |
| | E2 git 아님 | `isGitRepo` → 이력 비활성 |
| **2 자동 수집** | 초기화 | `readWorkingSpec` → `sha256Hex` → state |
| | 매 주기 | `pollOnce` → `fetchSpec` (→ `isOversize`) → `sha256Hex` → `normalizeSpec` → `sha256Hex` → `writeSnapshot` (→ `newUlid`, `shortHash`, `snapshotFileName`) → `writeWorkingSpec` |
| | 커밋 감지 | `checkHead` (→ `readHeadSha`) → 바뀌면 `detectStagingMiss` (→ `didCommitTouchSpec`, `isSpecModified`) → `head` 이벤트 |
| | 예외 | `getPollerStatus` 에 반영 |
| **3 스펙 열람** | 목록 | `loadHistory` → `resolveCurrentSpec` → `parseSpec` → `buildSpecIndex` → `listEndpoints` |
| | 개요 | `getPollerStatus`, `getUncommittedChanges`, `getTimeline`, `listHistoricalEndpoints` |
| | 상세 | `getOperation` → `createRefResolver` → `buildExample` |
| | 이력 | `getEndpointHistory` |
| | 파싱 불가 | `parseSpec` → `null` → 안내 |
| **4 Try it out** | 전부 | `web/`. 대상은 `readRepoConfig` 의 origin |
| **5 커밋과 공유** | 미커밋 표시 | `getUncommittedChanges` → 사이드바 마커, 개요 블록 |
| | 커밋 후 | `checkHead` → `head` 이벤트 → `startEventStream` 이 브라우저에 전달 → 브라우저가 `getTimeline` 재요청 |
| | 누락 경고 | `detectStagingMiss` → `getPollerStatus` |
| | 머지 충돌 | `runResolve` (→ `readSpecConflict`, `readRepoConfig`, `fetchSpec` 또는 `readSpecAt`, `normalizeSpec`, `writeWorkingSpec`, `stageSpec`) |
| **6 이력 탐색** | 시간축 | `getTimeline` (→ `listSpecCommits`, 커밋마다 `readSpecAt` → `diffSpecs` → `summarizeDiff`) |
| | 펼침 | `getCommitDetail` (→ `diffSpecs`, entries 조인, `findRenameCandidates`) |
| | 시점 보기 | `getSpecAt` → `listEndpoints`, 마커는 `diffSpecs`(직전 대비) |
| **7 커밋 비교** | 전부 | `compareRefs` (→ `readSpecAt` ×2, `diffSpecs`, 구간 커밋, entries) |
| **8 기록 추가** | 질문 | `readAiKey` → `buildAiQuestion` 또는 `buildTemplateQuestion` |
| | 저장 | `createEntry` (→ `readUserEmail`, `newUlid`, `sha256Hex` 로 `specHash`) |
| **9 재연결** | 후보 | 커밋 행: `getCommitDetail` 의 후보. 삭제 엔드포인트: `findRemovalCommit` → `findRenameCandidates` → `scoreSimilarity` |
| | 확정 | `createRelink` → 이후 `buildAliasMap` → `resolveKey`, `diffSpecs` 에 적용 |
| **10 CHANGELOG** | 전부 | `compareRefs` → `readAiKey` → `buildChangelog` |
| **11 클론한 사람** | 실행 | `runDefault` → 설정 있음 → `startPoller`(연결 실패, 상태만) → UC-3 |
| | 현재 | `resolveCurrentSpec` (워킹 트리 = HEAD) |
| **12 MCP** | 기동 | `runMcp` → `startMcpServer` → `registerTools` |
| | 도구 | `listEndpoints` + `summarizeEndpoint`, `getOperation`, `getEndpointHistory`, `compareRefs` |

### 추적으로 남은 빈틈

| # | 내용 | 성격 |
| --- | --- | --- |
| ~~G1~~ | 닫힘 — HTTP 실패 시 백오프(5초 → 최대 60초). HEAD 확인은 5초 고정이라 서버 없는 사람도 pull 후 5초 안에 시간축이 갱신된다 | 해결 |
| G2 | `getTimeline` 이 커밋마다 `readSpecAt` 과 `diffSpecs` 를 한다. 커밋 수백 개면 첫 로딩이 느릴 수 있다. sha 기준 캐시로 두 번째부터는 빠르다. 첫 로딩 실측 후 판단 | 성능 |
| ~~G3~~ | 닫힘 — SSE(`GET /events`). 서버→브라우저 단방향이면 충분하고 로컬은 연결 하나라 비용이 없다. git hook은 사용자 git에 개입하므로 쓰지 않는다 | 해결 |

이전 설계의 빈틈 아홉 개 중 저장 관련(gitSha 통로, 실패 구간 커밋 오염, 로컬 등록부)은
모델 변경으로 소멸했고, 나머지는 함수로 채웠다.
