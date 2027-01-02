# speclog

OpenAPI 스펙을 git 이력과 결합해 엔드포인트 단위 변경 이력을 보여주는 로컬 CLI. npm `speclog`. 단독 개발.

## 기준 문서

`docs/` 가 기준이다. 추측하지 말고 해당 문서를 읽고 판단한다.

- 00-overview: 제품 정의, 원칙, 마일스톤
- 01-fr: 기능 요구사항 / 02-usecase / 03-wireframe
- 04-storage-schema: 비가역. 파일 포맷, 정규화 사양, 해시
- 05-functions: 함수 목록, 패키지 배치
- 06-api: HTTP API, MCP 도구
- 100-naming-conventions, 101-github-flow
- 500~502: 프론트엔드. M2부터

## 작업 절차: 단계별 승인

1. 작업 시작 전에 읽은 문서와 단계 목록을 제시하고 멈춘다. 승인 후 시작한다
2. 한 단계는 한 커밋 단위다. 단계가 끝나면 변경 파일, 핵심 변경 요약, 빌드/테스트 결과를 보고하고 멈춘다
3. 승인 없이 다음 단계로 넘어가지 않는다. 묻지 않은 다음 단계를 미리 구현하지 않는다
4. 커밋은 승인 후에 한다. push, 머지, 태그, npm publish는 명시 요청이 있을 때만 한다
5. docs/ 수정은 변경안을 먼저 보여주고 확인받는다. 수정하면 문서 버전표에 행을 추가한다
6. 문서에 없는 결정이 필요하면 구현하지 않고 선택지와 근거를 제시해 묻는다
7. 보고할 때 실제로 바뀌어야 하는 것과 논의 맥락을 구분한다

## 판단 기준

- 되돌릴 수 없는 것(수집, 저장 포맷, 해시, 키 설계)은 문서대로만 한다. 문서와 달라져야 하면 멈추고 묻는다
- 되돌릴 수 있는 것(UI, 표시, 기능 추가)은 미룬다
- 수집은 넉넉하게, 표시는 걸러서
- 유지보수 표면적이 시간보다 중요하다. 요청하지 않은 기능, 추상화, 옵션, 의존성을 추가하지 않는다
- 데모용 판단은 끝났다. 실제 개발자의 문제를 푸는지로 판단한다

## 응답

- 한국어, 핵심만
- 동조하지 않는다. 근거 없는 말은 하지 않고 모르면 모른다고 한다
- 새 정보 없이 반박당하면 입장을 바꾸지 말고 근거를 되묻는다
- 파일을 읽지 않고 구조를 단정하지 않는다. 문서 버전은 실제 번호를 확인하고 인용한다
- 새 개념(npm, Node 툴체인 등)이 나오면 짧게 설명한다
- 가운뎃점(·)을 쓰지 않는다

## 기술 스택

- Node >= 22, ESM 전용("type": "module"), 단일 패키지
- 빌드는 tsc만 쓴다. import 경로에 `.js` 확장자를 붙인다
- tsconfig에 `"types": ["node"]` 필수 (TS 6은 @types/node를 자동 포함하지 않는다)
- 테스트는 node:test로 컴파일된 dist를 실행한다. `node --test "dist/**/*.test.js"` 처럼 글롭으로 넘긴다. 디렉터리 인자는 실패한다
- Prettier 기본, ESLint + typescript-eslint recommended. `docs/` 는 prettier 대상이 아니다
- 네이티브 의존성 금지. 런타임 의존성 0을 유지한다. ULID는 직접 구현한다. 긴 숫자 보존은 `JSON.parse` reviver의 `source` 와 `JSON.rawJSON` 으로 한다
- 배치: src/core(파일시스템과 git만 의존), poller, server, mcp, cli, web(M2). 코어는 어댑터를 모르고 어댑터끼리도 서로 모른다

## 명령

- 빌드: `npm run build`
- 테스트: `npm test` (빌드 포함)
- 린트: `npm run lint`
- 포맷: `npm run format` (레포 전체. `docs/` 와 `dist` 는 .prettierignore)

## 문서와 주석

- 번역투 금지. 동작을 자연스러운 우리말 어순으로 쓴다
- 문서는 공식 한국어 산문, 결과 중심. 교차 참조는 파일 번호 대신 문서 이름으로
- 문서 표의 열 폭을 맞추지 않는다. 바꾼 줄만 diff에 남게 한다

## git

- Conventional Commits. 헤더 한 줄 + 본문에 왜 그렇게 했는지 한국어 산문
- 브랜치 `<타입>/<설명>` kebab-case
- 머지는 `--no-ff` 머지 커밋. squash 금지. PR 생략 가능

## 폐기된 선택지 (재제안 금지)

- openapi-diff(npm): 파라미터 변경 누락, OAS 3.1 거부
- oasdiff(Go): 플랫폼별 바이너리 필요
- SQLite: 로컬 DB는 공유되지 않고, 파일을 커밋하면 바이너리라 머지 불가. 텍스트 + git으로 수렴
- gzip: git 델타 압축 무력화
- 순번 ID: 브랜치 머지 충돌
- 디바운스, 스냅샷 개수 상한: 되돌릴 수 없는 손실
- 마일스톤 플래그: 가변 값을 불변 파일에 넣을 수 없음
- origin 태그: 값이 하나뿐인 필드
- 임베딩/벡터 DB: 과설계
- 프레임워크별 미들웨어 어댑터: 얇을 수 없음
- AI 흐름 제안: 레포 이해 문제가 아님
- 호출 대행형 MCP, Try it out 서버 프록시: 요청 중계기가 됨
- git hook 설치, 자동 커밋, 머지 드라이버 자동 설치: 사용자 git 흐름과 설정에 개입. 설치한 사람과 안 한 사람의 동작이 갈림
- 정적 HTML 내보내기: 보류
- 무손실 JSON 파서(lossless-json 등): `1.0` 과 `1` 을 다른 바이트로 내서 정규화가 아님
- spec.json에 merge=union: 중첩 구조를 이어붙여 깨진 JSON이 됨
- spec.json을 커밋 시점에만 갱신(폴러는 snapshots/에만): 로컬에 붙는 의미가 사라짐
- 폴러 비교 기준을 파일로: 브랜치 이동 직후 서버 리로드 전에 옛 스펙을 새 파일에 쓰는 경쟁이 생겨 규칙이 늘어남
- 뷰어가 폴러 메모리를 읽음: 소스가 둘이 되어 미커밋 표시와 MCP가 어긋남
- 기록에 상태와 스레드(이슈 기능): 실시간 알림이 없는데 인터페이스가 실시간 기대를 만듦
- speclog resolve의 checkout 처리: dirty한 spec.json은 버릴 게 아니라 커밋할 것
- SpecNote SaaS 복귀: 가입, 접속, 정보 외부 유출, 비핵심 기능 완성도 부담
- GitHub Issues를 저장소로: 복잡도
- diff에서 `required` 같은 배열을 집합으로 비교(순서 무시): git이 diff로 잡는 변경을 speclog만 숨기게 됨

## 현재 상태 (바뀌면 갱신)

- M0 완료. speclog@0.0.1 배포. 문서는 2027-01-02 기준 (04 v0.6, 01 v0.9, 02 v0.4, 05 v0.10, 06 v0.2, 00 v0.2)
- 구현 전 미결은 전부 닫혔다. 원자적 쓰기, CRLF, 긴 숫자, 되돌림 감지 한계, M1 실행 범위, UC-3 표기
- M1 구현 완료, 배포 전. `speclog`(스캔과 선택, 폴링, 터미널 출력), `speclog init`, `speclog resolve` 가 동작한다. npm에는 아직 0.0.1(init만)이 올라가 있다
- 폴러 배포 전에 정할 것: 재시작마다 값이 바뀌는 스펙의 안내 방식(README가 후보). 넣을 내용은 NestJS의 `default: new Date()`, FastAPI의 `default=datetime.now()` 와 `default=uuid4()`, 대안인 `default_factory`, 서버 프로세스가 여럿이면 폴링마다 바뀐다는 점
- M1 검증 결과: NestJS 12는 재시작, 재빌드, watch 리로드, 다른 경로 재설치에서 정규화 해시가 같았다. swagger CLI 플러그인을 켠 구성도 같다. macOS, Node 24에서만 봤다. 샘플은 이 레포 옆의 `speclog-sample-nest`(로컬 전용), `scripts/verify.sh` 로 다시 돌린다. 데코레이터의 `default: new Date()` 와 `example: new Date()` 는 재시작마다 스펙을 바꾸며 정규화로 흡수할 수 없다
- M1 검증 결과(FastAPI): FastAPI 0.170, Pydantic 2.14는 재시작, `--reload` 리로드, 워커 2개, 다른 경로 재설치에서 원본 해시까지 같았다. 실제 `speclog` 를 붙이고 서버를 세 번 재시작해도 `spec.json` 이 다시 쓰이지 않았다. macOS, Python 3.13에서만 봤다. 집합 기본값은 Pydantic이 정렬해서 내보내므로 흔들리지 않는다. 2^53을 넘는 정수는 그대로 보존된다. 샘플은 이 레포 옆의 `speclog-sample-fastapi`(로컬 전용, `uv` 필요), `scripts/verify.sh` 로 다시 돌린다. `default=datetime.now()`, `examples=[datetime.now()]`, `default=uuid4()` 는 서버가 뜰 때의 값이 스펙에 굳어 재시작마다 바뀌고, 워커가 여럿이면 폴링마다 바뀔 수 있다. `default_factory` 는 스펙에 값이 나오지 않아 괜찮다
- M1 검증 남은 것: git show 성능 — 합성 이력으로. 재시작마다 배열 순서가 흔들리는 프레임워크가 나오면 정규화에서 정렬할지 그때 다시 본다. NestJS와 FastAPI에서는 나오지 않았다. diff 부담은 linguist-generated로 해결되어 검증 대상에서 뺐다
- 다음 마일스톤 순서는 개요 15절 그대로. 이력이 중심이고 기록은 설명뿐이다
- M3 미결: 엔드포인트 밖의 변경(`info`, `servers`, 최상위 `tags`, 안 쓰이는 스키마)만 있는 커밋을 시간축에서 어떻게 보일지
