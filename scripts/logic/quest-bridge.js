// 퀘스트 모듈(fvtt-quest-journal) 연동.
// 이 모듈은 공개 API에 퀘스트 생성 함수가 없어서, 모듈의 store.js/logic.js를 직접 불러와 GM 클라이언트에서 퀘스트를 만들고 완료 처리합니다.
// 다른 퀘스트 모듈은 api.createInstantQuest / createQuest / completeQuest가 있으면 그것을 씁니다. 어떤 경우든 훅으로도 알립니다.
//   훅: "pf2e-npc-services.questCreated"(data, result), "pf2e-npc-services.questCompleted"(questId, data)
import { ID, getConfig } from "./core.js";

export const QJ = "fvtt-quest-journal";
const customId = () => String(getConfig().questModuleId ?? "").trim();
const activeModule = id => { const m = game.modules.get(id); return m?.active ? m : null; };
const modUrl = file => (foundry.utils.getRoute?.(`modules/${QJ}/scripts/${file}`)) ?? `/modules/${QJ}/scripts/${file}`;
const load = async () => {
  if (globalThis.__questJournal) return globalThis.__questJournal; // 테스트용
  const [S, L] = await Promise.all([import(modUrl("store.js")), import(modUrl("logic.js"))]);
  return { S, L };
};
function findApi() {
  const custom = customId();
  for (const id of custom && custom !== QJ ? [custom] : ["quest-log", "fvtt-quest-log", "pf2e-quest-log", "questlog"]) {
    const m = activeModule(id);
    if (m?.api) return { id, api: m.api };
  }
  return null;
}
export const questModuleName = () => (activeModule(customId() || QJ) && (!customId() || customId() === QJ) ? QJ : findApi()?.id ?? "");
const useJournal = () => (!customId() || customId() === QJ) && !!activeModule(QJ);

/** 퀘스트 저널 형식의 퀘스트 객체 */
export function journalQuest(L, data) {
  const objective = { ...L.newObjective("manual"), text: data.objectives?.[0]?.text ?? "" };
  return L.newQuest({
    title: data.title, description: data.description ?? "", status: "active", assigneeIds: [...(data.assignees ?? [])],
    giver: { type: "Actor", uuid: data.giver?.actorId ? `Actor.${data.giver.actorId}` : "", name: data.giver?.name ?? "", img: data.giver?.img ?? "", sourceUuid: "" },
    objectives: [objective], rewards: [],
    options: { ...L.newQuest().options, turnIn: "auto" },
    gmNotes: `${ID} 자동 생성`
  });
}

export async function createQuest(data) {
  let result = { linked: false, id: null };
  try {
    if (useJournal()) {
      const { S, L } = await load();
      const q = journalQuest(L, data);
      await S.GM.save(q, q);
      result = { linked: true, id: q.id };
    } else {
      const found = findApi();
      const fn = found?.api.createInstantQuest ?? found?.api.createQuest;
      if (fn) {
        const q = await fn.call(found.api, data);
        result = { linked: true, id: q?.id ?? (typeof q === "string" ? q : null) };
      }
    }
  } catch (err) { console.warn(`${ID} | 퀘스트 모듈 연동 실패`, err); }
  Hooks.callAll(`${ID}.questCreated`, data, result);
  return result;
}
export async function completeQuest(questId, data) {
  if (questId) {
    try {
      if (useJournal()) {
        const { S } = await load();
        await S.GM.patch(questId, q => { for (const o of q.objectives) o.done = true; });
        await S.GM.status(questId, "completed");
      } else {
        const found = findApi();
        if (found?.api.completeQuest) await found.api.completeQuest(questId, { actorId: data.actorId });
      }
    } catch (err) { console.warn(`${ID} | 퀘스트 완료 연동 실패`, err); }
  }
  Hooks.callAll(`${ID}.questCompleted`, questId, data);
}
