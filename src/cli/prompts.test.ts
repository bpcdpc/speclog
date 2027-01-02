// prompts.test.ts — 후보 고르기와 주소 직접 입력 검증
// 답을 미리 정해 둔 가짜 Prompt로 돌린다. 주소 확인은 테스트 서버에 실제로 요청한다

import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { SpecCandidate } from "../poller/port-scanner.js";
import { chooseCandidate, promptSpecUrl, type Prompt } from "./prompts.js";

// 준비한 답을 차례로 돌려준다. 답이 떨어졌는데 또 물으면 테스트가 실패한다
function scripted(answers: string[]) {
  const said: string[] = [];
  const asked: string[] = [];
  const prompt: Prompt = {
    ask: async (question) => {
      asked.push(question);
      const answer = answers.shift();
      assert.notEqual(answer, undefined, `준비한 답이 없다: ${question}`);
      return answer as string;
    },
    say: (line) => said.push(line),
    close: () => {},
  };
  return { prompt, said, asked };
}

const A: SpecCandidate = {
  url: "http://localhost:3000/api-json",
  title: "수강신청 시스템",
  endpointCount: 24,
};
const B: SpecCandidate = {
  url: "http://localhost:3001/api-json",
  title: null,
  endpointCount: 51,
};

async function serveSpec(t: TestContext): Promise<number> {
  const server = createServer((req, res) => {
    if (req.url === "/api-json") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end('{"openapi":"3.0.0","info":{"title":"결제"},"paths":{}}');
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return (server.address() as AddressInfo).port;
}

test("후보가 하나면 제목과 개수를 보여주고 Y/n으로 묻는다", async () => {
  const { prompt, said } = scripted(["y"]);
  assert.equal(await chooseCandidate(prompt, [A]), A);
  assert.deepEqual(said, [
    "스펙을 찾았습니다: http://localhost:3000/api-json — 수강신청 시스템 (24개)",
  ]);
});

test("그냥 엔터는 수락이다", async () => {
  const { prompt } = scripted([""]);
  assert.equal(await chooseCandidate(prompt, [A]), A);
});

test("n이면 거부다", async () => {
  const { prompt } = scripted([" N "]);
  assert.equal(await chooseCandidate(prompt, [A]), null);
});

test("Y/n이 아닌 답에는 다시 묻는다", async () => {
  const { prompt, asked } = scripted(["뭐지", "yes"]);
  assert.equal(await chooseCandidate(prompt, [A]), A);
  assert.equal(asked.length, 2);
});

test("후보가 여럿이면 번호를 붙여 보여주고 번호로 고른다", async () => {
  const { prompt, said } = scripted(["2"]);
  assert.equal(await chooseCandidate(prompt, [A, B]), B);
  assert.deepEqual(said, [
    "스펙을 찾았습니다.",
    "  1) http://localhost:3000/api-json — 수강신청 시스템 (24개)",
    "  2) http://localhost:3001/api-json — (제목 없음) (51개)",
  ]);
});

test("0을 고르면 거부다", async () => {
  const { prompt } = scripted(["0"]);
  assert.equal(await chooseCandidate(prompt, [A, B]), null);
});

test("없는 번호나 숫자가 아닌 답에는 다시 묻는다", async () => {
  const { prompt, asked } = scripted(["3", "-1", "y", "", "1"]);
  assert.equal(await chooseCandidate(prompt, [A, B]), A);
  assert.equal(asked.length, 5);
});

test("후보가 없으면 묻지 않고 null이다", async () => {
  const { prompt, asked } = scripted([]);
  assert.equal(await chooseCandidate(prompt, []), null);
  assert.equal(asked.length, 0);
});

test("입력한 주소에서 스펙을 받으면 그 주소를 돌려준다", async (t) => {
  const port = await serveSpec(t);
  const url = `http://localhost:${port}/api-json`;
  const { prompt, said } = scripted([url]);
  assert.equal(await promptSpecUrl(prompt), url);
  assert.deepEqual(said, [`확인했습니다: ${url} — 결제 (0개)`]);
});

test("http:// 가 빠진 주소에는 붙여 준다", async (t) => {
  const port = await serveSpec(t);
  const { prompt } = scripted([`  localhost:${port}/api-json  `]);
  assert.equal(
    await promptSpecUrl(prompt),
    `http://localhost:${port}/api-json`,
  );
});

test("스펙을 받지 못하면 이유를 보여주고 다시 묻는다", async (t) => {
  const port = await serveSpec(t);
  const good = `http://localhost:${port}/api-json`;
  const { prompt, said } = scripted([
    "",
    "ftp://localhost/api-json",
    `http://localhost:${port}/wrong`,
    good,
  ]);
  assert.equal(await promptSpecUrl(prompt), good);
  assert.deepEqual(said, [
    "http 또는 https 주소가 아닙니다",
    "스펙을 받지 못했습니다: 응답 상태 404",
    `확인했습니다: ${good} — 결제 (0개)`,
  ]);
});
