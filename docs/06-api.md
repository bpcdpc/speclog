# SpecLog API 명세

| 버전 | 일시 | 변경 내용 |
| --- | --- | --- |
| v0.1 | 2026.09.07 MON | 최초 작성. 함수 목록 문서 v0.1 기준 |
| v0.2 | 2026.09.19 SAT | 5절: `head` 이벤트에 스펙도 다시 받음 |

웹 UI가 부르는 HTTP API와 AI 클라이언트가 부르는 MCP 도구. 둘 다 함수 목록 문서 의
코어 함수를 감싼다. 응답 형태는 코어의 반환 타입 그대로이며 여기서는 형태만 적는다.

---

## 0. 설계 규칙

1. **한 화면은 스펙 한 벌에서 그린다.** 엔드포인트 하나의 상세를 주는 API가 없다.
   `GET /api/spec` 이 스펙 전체를 주고, 브라우저가 목록과 상세를 거기서 파생한다.
   스펙이 바뀌면 SSE로 알리고 브라우저가 한 벌을 통째로 다시 받는다 (FR-3.14)
2. **시점은 인자로 든다.** 과거를 보는 요청은 전부 `ref` 를 명시한다. 기본값이 "현재"인
   API에 ref 없이 요청해 과거를 얻는 경로가 없다
3. **읽기는 GET, 쓰기는 POST.** 쓰기는 셋뿐이다 — 기록, 재연결, 설정
4. **변경 요청은 `Origin` 검사.** `127.0.0.1` 바인딩, `Host` 허용목록 (FR-10)
5. 모든 응답은 JSON. 오류는 `{ "error": "<code>", "message": "..." }` 와 4xx/5xx

---

## 1. 스펙

### `GET /api/spec?ref=<ref>`

스펙 한 벌. `ref` 없으면 현재(워킹 트리 `spec.json`, 없으면 HEAD).

```json
{
  "ref": "current" | "<sha>",
  "specHash": "ab12...",
  "spec": { ...정규화된 OpenAPI 전체... },
  "endpoints": [ { "key": "get /courses/{id}", "tags": ["courses"], "summary": "..." } ],
  "markers": { "get /courses/{id}": "~", "post /courses/{id}/waitlist": "+", "delete /courses/{id}/waitlist": "-" },
  "historical": [ "get /users/{id}" ]
}
```

| 필드 | 코어 |
| --- | --- |
| `spec` | `readWorkingSpec` 또는 `readSpecAt` |
| `endpoints` | `listEndpoints` |
| `markers` | 현재면 `getUncommittedChanges`, 과거면 직전 스펙 커밋 대비 diff (FR-4.6, 4.7) |
| `historical` | `listHistoricalEndpoints`. 현재일 때만 |

`spec.json` 이 파싱되지 않으면 `409 { "error": "spec_unparseable" }` (FR-2.13).
git 저장소가 아니면 `markers` 와 `historical` 이 비고 `ref` 는 `current` 만 허용 (FR-4.11).

## 2. 이력

### `GET /api/timeline`

스펙이 바뀐 커밋 목록. 최신 위 (FR-4.3).

```json
{
  "commits": [
    { "sha": "a3f9c2...", "author": "me@x.com", "date": "...", "subject": "feat: 대기열 기능 추가",
      "specHash": "ab12...", "summary": { "added": 2, "modified": 1, "removed": 1 } }
  ],
  "uncommitted": { "count": 2 }
}
```

코어: `getTimeline`. git 저장소가 아니면 `commits` 가 빈 배열이고 `"git": false`.

### `GET /api/timeline/:sha`

커밋 하나를 펼친 것 (FR-4.4).

```json
{
  "sha": "...", "body": "커밋 메시지 본문",
  "diff": { "get /courses/{id}": { "kind": "modified", "changes": [ ... ] }, ... },
  "entries": [ { "id": "...", "endpointKey": "...", "author": "...", "createdAt": "...", "text": "..." } ],
  "renameCandidates": [ { "from": "get /users/{id}", "to": "get /members/{id}", "score": 0.87 } ]
}
```

코어: `getCommitDetail`.

### `GET /api/history/:key`

엔드포인트 하나의 이력 (FR-4.5). `key` 는 URL 인코딩된 `endpointKey`.

```json
{
  "key": "get /courses/{id}",
  "aliasOf": "get /users/{id}" | null,
  "items": [
    { "sha": "...", "subject": "...", "date": "...", "change": { "kind": "modified", "changes": [...] },
      "entries": [ ... ] }
  ],
  "removedAt": "<sha>" | null
}
```

코어: `getEndpointHistory`, `findRemovalCommit`. `aliasOf` 는 재연결 띠 표시용 (FR-8.5).

### `GET /api/uncommitted`

워킹 트리 대 HEAD (FR-4.6). 개요의 미커밋 블록.

```json
{ "diff": { ... }, "stagingMiss": true | false }
```

코어: `getUncommittedChanges`, `detectStagingMiss` 결과(폴러 상태에서).

### `GET /api/compare?from=<ref>&to=<ref|current>`

두 시점 비교 (FR-4.9).

```json
{
  "from": "...", "to": "...",
  "diff": { ... },
  "commits": [ { "sha": "...", "subject": "..." } ],
  "entries": [ ... ]
}
```

코어: `compareRefs`.

## 3. 쓰기

### `POST /api/entries`

```json
{ "specHash": "ab12...", "endpointKey": "get /courses/{id}", "text": "폴링 방식..." }
```

`endpointKey` 생략 가능. `text` 비면 `400`. `specHash` 가 어느 스펙 커밋에도 없으면
`409 { "error": "not_committed" }` (FR-5.6). 응답은 추가된 `EntryRecord`.
코어: `createEntry`.

### `POST /api/relinks`

```json
{ "from": "get /users/{id}", "to": "get /members/{id}" }
```

해제는 `from` 과 `to` 를 바꿔 같은 API (FR-8.5). 코어: `createRelink`.

### `POST /api/config`

```json
{ "specUrl": "http://localhost:3000/api-json" }
```

FR-1.9. 코어: `writeRepoConfig`. 폴러가 다음 주기부터 새 URL을 쓴다.

## 4. AI

### `POST /api/ai/question`

```json
{ "sha": "...", "endpointKey": "get /courses/{id}" }
```

응답 `{ "question": "...", "source": "ai" | "template" }`. 키가 없으면 템플릿 (FR-6.2).
코어: `buildAiQuestion` 또는 `buildTemplateQuestion`.

### `POST /api/ai/changelog`

```json
{ "from": "<ref>", "to": "<ref|current>" }
```

응답 `{ "markdown": "...", "source": "ai" | "template" }` (FR-6.3). 코어: `buildChangelog`.

## 5. 상태와 이벤트

### `GET /api/status`

```json
{ "poller": { "connected": true, "lastSuccessAt": "...", "specUrl": "..." },
  "git": true, "aiKey": false }
```

코어: `getPollerStatus`, `isGitRepo`, `readAiKey`. 개요의 상태 줄과 AI 키 안내.

### `GET /events` (SSE)

| 이벤트 | 데이터 | 브라우저 |
| --- | --- | --- |
| `spec` | `{ "specHash": "..." }` | `GET /api/spec` 다시 받아 목록과 상세 동시 교체 |
| `head` | `{ "sha": "..." }` | `GET /api/spec`, `GET /api/timeline`, 열려 있는 이력 다시 받음. 브랜치를 옮기거나 pull 하면 워킹 트리 `spec.json` 이 바뀌므로 스펙도 새로 받는다 |
| `status` | `GET /api/status` 와 같은 형태 | 상태 줄 갱신 |

코어: `startEventStream`. 단방향. 브라우저 `EventSource` 가 끊기면 알아서 재접속한다.

---

## 6. MCP 도구

`speclog mcp`. stdio. 파일과 git만 읽는다 (FR-7). 넷이다.

| 도구 | 인자 | 반환 | 코어 |
| --- | --- | --- | --- |
| `list_endpoints` | `ref?` | 엔드포인트 요약 목록 — key, tags, summary, 요청/응답/에러 형태 한 줄씩 | `listEndpoints` + `summarizeEndpoint` |
| `get_endpoint` | `key`, `ref?` | operation 전체, `$ref` 푼 스키마 | `getOperation` + `expandOperation` |
| `get_endpoint_history` | `key` | 그 키가 바뀐 커밋마다 diff 조각, 커밋 메시지, 기록 | `getEndpointHistory` |
| `compare_specs` | `from`, `to?` | 두 시점의 엔드포인트별 diff, 구간 커밋, 기록 | `compareRefs` |

### 도구 설명문

모델은 이름과 설명만 보고 부를지 정한다 (개요 문서 11절).

```
list_endpoints
  이 프로젝트의 API 엔드포인트 전체를 요약한다. path, method, 한 줄 설명, 요청과 응답의
  형태를 준다. 이 백엔드가 무엇을 하는 서버인지 파악하거나 어떤 엔드포인트가 있는지 찾을 때
  먼저 부른다. 전체 스키마는 주지 않는다 — 필요한 것만 get_endpoint 로 펼친다.

get_endpoint
  엔드포인트 하나의 상세. 파라미터, 요청 바디, 응답 스키마를 참조를 푼 상태로 준다.
  호출 코드를 작성하거나 정확한 필드를 알아야 할 때.

get_endpoint_history
  엔드포인트 하나가 시간에 따라 어떻게 바뀌었는지. 바뀐 커밋마다 무엇이 달라졌는지와
  커밋 메시지, 개발자가 덧붙인 기록을 준다. "이 필드가 언제 왜 생겼나", "이 API가 왜 이렇게
  바뀌었나"를 물을 때.

compare_specs
  두 시점(커밋, 태그, 또는 현재) 사이에 어떤 엔드포인트가 어떻게 바뀌었는지. 배포 사이의
  변경을 훑거나 클라이언트 코드를 갱신할 범위를 잡을 때.
```

`ref` 를 생략하면 현재다. 워킹 트리 `spec.json` 이 없으면 HEAD.
