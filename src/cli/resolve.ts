// resolve.ts — spec.json의 머지 충돌을 정리한다 (FR-9.4)
// spec.json은 파생 데이터라 어느 쪽을 택해도 되고 다음 폴링이 다시 쓴다.
// 그래서 서버에서 다시 받을 수 있으면 그것을, 아니면 있는 쪽을 택한다.
// commit, checkout, push는 하지 않는다

import { readRepoConfig } from "../core/config-store.js";
import { readSpecAt, readSpecConflict, stageSpec } from "../core/git.js";
import { normalizeSpec } from "../core/normalizer.js";
import { resolveSpeclogDir } from "../core/paths.js";
import { writeWorkingSpec } from "../core/spec-store.js";
import { fetchSpec } from "../poller/poller.js";

// 양쪽 수정, 양쪽 추가, 한쪽 삭제. 모두 파일을 쓰고 스테이징하면 풀린다
const RESOLVABLE = new Set(["UU", "AA", "UD", "DU"]);

export async function runResolve(cwd: string): Promise<void> {
  const dir = await resolveSpeclogDir(cwd);
  const conflict = await readSpecConflict(dir);
  if (conflict === null) {
    console.log("spec.json은 충돌 상태가 아닙니다");
    return;
  }
  if (!RESOLVABLE.has(conflict)) {
    throw new Error(
      `spec.json의 충돌 상태(${conflict})는 speclog resolve가 다루지 않습니다. 직접 정리하세요`,
    );
  }

  // version이 높거나 읽을 수 없으면 여기서 던진다. 아무것도 쓰지 않는다
  // (FR-2.15, 2.16)
  const config = await readRepoConfig(dir);
  const picked = await pickSpec(dir, config?.specUrl ?? null);
  if (picked === null) {
    throw new Error("spec.json으로 쓸 내용을 찾지 못했습니다");
  }

  await writeWorkingSpec(dir, picked.content);
  await stageSpec(dir);
  console.log(`${picked.from} spec.json을 정리하고 스테이징했습니다`);
  console.log("나머지 충돌이 있으면 정리한 뒤 커밋하세요");
}

// 서버에서 받은 것, HEAD 쪽, 상대 쪽 순으로 찾는다. HEAD에 파일이 없는 것은
// 내 쪽에서 지우고 상대가 고친 경우다
async function pickSpec(
  dir: string,
  specUrl: string | null,
): Promise<{ content: string; from: string } | null> {
  if (specUrl !== null) {
    try {
      const content = normalizeSpec(await fetchSpec(specUrl));
      return { content, from: "서버에서 스펙을 다시 받아" };
    } catch {
      // 서버가 꺼져 있거나 응답을 쓸 수 없다. 저장소에 있는 쪽으로 넘어간다
    }
  }
  const why =
    specUrl === null ? "스펙 주소가 정해지지 않아" : "서버에서 받지 못해";
  const ours = await readSpecAt(dir, "HEAD");
  if (ours !== null) {
    return { content: ours, from: `${why} HEAD 쪽 내용으로` };
  }
  const theirs = await readSpecAt(dir, ":3");
  if (theirs !== null) {
    return { content: theirs, from: `${why} 상대 쪽 내용으로` };
  }
  return null;
}
