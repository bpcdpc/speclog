// prompts.ts — 터미널에서 묻고 답을 받는다 (FR-1.8)
// 묻는 함수들은 Prompt 하나를 같이 쓴다. 질문마다 readline을 새로 열면
// 먼저 들어와 있던 입력을 잃는다

import { createInterface } from "node:readline";
import { probeSpec, type SpecCandidate } from "../poller/port-scanner.js";

export type Prompt = {
  ask: (question: string) => Promise<string>;
  say: (line: string) => void;
  close: () => void;
};

// 답을 받기 전에 입력이 닫혔다 — Ctrl+C, Ctrl+D
export class PromptClosedError extends Error {
  constructor() {
    super("입력을 취소했습니다");
  }
}

export function openPrompt(): Prompt {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  // readline이 Ctrl+C를 가로채므로 직접 닫아 줘야 질문에서 빠져나온다
  rl.on("SIGINT", () => {
    // 질문 줄에서 줄을 바꿔 다음 출력이 그 뒤에 붙지 않게 한다
    process.stdout.write("\n");
    rl.close();
  });
  return {
    ask: (question) =>
      new Promise((resolve, reject) => {
        const onClose = () => reject(new PromptClosedError());
        rl.once("close", onClose);
        rl.question(question, (answer) => {
          rl.off("close", onClose);
          resolve(answer);
        });
      }),
    say: (line) => console.log(line),
    close: () => rl.close(),
  };
}

// 스캔으로 찾은 후보 중 하나를 고르게 한다. 하나면 Y/n, 여럿이면 번호.
// 거부하면 null이다. 자동으로 고르지 않는다 — 다른 프로젝트의 서버일 수 있다
export async function chooseCandidate(
  prompt: Prompt,
  candidates: SpecCandidate[],
): Promise<SpecCandidate | null> {
  if (candidates.length === 0) {
    return null;
  }
  if (candidates.length === 1) {
    prompt.say(`스펙을 찾았습니다: ${describeCandidate(candidates[0])}`);
    for (;;) {
      const answer = (await prompt.ask("이 주소를 쓸까요? (Y/n) "))
        .trim()
        .toLowerCase();
      if (answer === "" || answer === "y" || answer === "yes") {
        return candidates[0];
      }
      if (answer === "n" || answer === "no") {
        return null;
      }
    }
  }

  prompt.say("스펙을 찾았습니다.");
  candidates.forEach((candidate, index) => {
    prompt.say(`  ${index + 1}) ${describeCandidate(candidate)}`);
  });
  for (;;) {
    const answer = (
      await prompt.ask("번호를 고르세요 (직접 입력은 0): ")
    ).trim();
    if (!/^\d+$/.test(answer)) {
      continue;
    }
    const choice = Number(answer);
    if (choice === 0) {
      return null;
    }
    if (choice <= candidates.length) {
      return candidates[choice - 1];
    }
  }
}

// 주소를 직접 입력받는다. 저장하기 전에 한 번 요청해 보고, 스펙을 받지 못하면
// 이유를 보여주고 다시 묻는다 — 잘못된 주소가 저장되면 계속 실패한다
export async function promptSpecUrl(prompt: Prompt): Promise<string> {
  for (;;) {
    const answer = (
      await prompt.ask(
        "스펙 주소를 입력하세요 (예: http://localhost:3000/api-json): ",
      )
    ).trim();
    if (answer === "") {
      continue;
    }
    // "localhost:3000/api-json" 은 URL로는 localhost: 스킴으로 읽힌다.
    // 그래서 "://" 가 있는지로 스킴 유무를 가른다
    const url = answer.includes("://") ? answer : `http://${answer}`;
    if (!isHttpUrl(url)) {
      prompt.say("http 또는 https 주소가 아닙니다");
      continue;
    }
    const result = await probeSpec(url);
    if (result.ok) {
      prompt.say(`확인했습니다: ${describeCandidate(result.candidate)}`);
      return url;
    }
    prompt.say(`스펙을 받지 못했습니다: ${result.reason}`);
  }
}

function describeCandidate(candidate: SpecCandidate): string {
  const title = candidate.title ?? "(제목 없음)";
  return `${candidate.url} — ${title} (${candidate.endpointCount}개)`;
}

function isHttpUrl(value: string): boolean {
  if (!URL.canParse(value)) {
    return false;
  }
  const { protocol } = new URL(value);
  return protocol === "http:" || protocol === "https:";
}
