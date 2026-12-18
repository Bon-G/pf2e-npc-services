// 모험가 조합 구조: 사망한 PC를 확률에 따라 부활시켜 조합 NPC의 옆으로 송환합니다. (GM 클라이언트에서만 동작)
import { ID, getState, getServices, num, flagsOf } from "./core.js";
import { membership, TEAMS } from "./guild.js";

const DEAD_SLUGS = ["dead", "dying", "unconscious"];

/** 이 PC가 받을 수 있는 가장 좋은 구조: { chance, team, service, rankName } (없으면 null) */
export function bestRescue(actor, state = getState(), services = getServices()) {
  let best = null;
  for (const s of services) {
    if (s.type !== "guild" || s.enabled === false || !game.actors.get(s.npcId)) continue;
    const m = membership(s, state, actor.id);
    if (!m.rank || !(m.rank.rescue > 0)) continue;
    if (!best || m.rank.rescue > best.chance) best = { chance: m.rank.rescue, team: m.rank.team, service: s, rankName: m.rank.name };
  }
  return best;
}

async function revive(actor) {
  const conds = actor.items.filter(i => i.type === "condition" && DEAD_SLUGS.includes(i.system?.slug ?? i.slug));
  if (conds.length) await actor.deleteEmbeddedDocuments("Item", conds.map(i => i.id));
  await actor.update({ "system.attributes.hp.value": 1 });
}

/** 조합 NPC의 토큰 옆으로 옮깁니다. 다른 장면이면 그 장면에 토큰을 새로 만듭니다. */
export async function summonTo(actor, npcId) {
  const scenes = [...game.scenes];
  const npcScene = scenes.find(s => s.id === canvas.scene?.id && s.tokens.some(t => t.actorId === npcId)) ?? scenes.find(s => s.tokens.some(t => t.actorId === npcId));
  const npcTok = npcScene?.tokens.find(t => t.actorId === npcId);
  if (!npcTok) return null;
  const size = npcScene.grid?.size ?? 100;
  const taken = new Set(npcScene.tokens.map(t => `${Math.round(t.x / size)},${Math.round(t.y / size)}`));
  const cx = Math.round(npcTok.x / size), cy = Math.round(npcTok.y / size);
  const spots = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [2, 0], [-2, 0]];
  const [dx, dy] = spots.find(([x, y]) => !taken.has(`${cx + x},${cy + y}`)) ?? spots[0];
  const x = (cx + dx) * size, y = (cy + dy) * size;
  const mine = scenes.flatMap(s => s.tokens.filter(t => t.actorId === actor.id).map(t => ({ scene: s, tok: t })));
  const here = mine.find(m => m.scene.id === npcScene.id);
  if (here) await here.tok.update({ x, y });
  else {
    const data = (mine[0]?.tok ?? actor.prototypeToken).toObject();
    delete data._id; Object.assign(data, { x, y, actorId: actor.id, actorLink: true });
    await npcScene.createEmbeddedDocuments("Token", [data]);
  }
  for (const m of mine) if (m.scene.id !== npcScene.id) await m.scene.deleteEmbeddedDocuments("Token", [m.tok.id]);
  return npcScene;
}

export async function rescueOnDeath(actor, rng = Math.random) {
  if (actor.type !== "character" || !actor.hasPlayerOwner) return null;
  const best = bestRescue(actor);
  if (!best) return null;
  const npc = game.actors.get(best.service.npcId), team = TEAMS[best.team] ?? "모험가 조합 구조대";
  const ok = rng() * 100 < best.chance;
  let text;
  if (ok) {
    await revive(actor);
    const where = await summonTo(actor, npc.id);
    text = `<strong>${team}</strong>가 ${actor.name}을(를) 구조했습니다! (구조 확률 ${best.chance}%) ${where ? `${npc.name} 곁으로 송환되었습니다.` : `${npc.name}에게 갈 수 없어 현장에서 소생했습니다.`}`;
  } else text = `<strong>${team}</strong>가 ${actor.name}을(를) 찾아 나섰지만 끝내 늦고 말았습니다. (구조 확률 ${best.chance}%)`;
  await ChatMessage.create({ content: `<p>${text}</p>`, speaker: ChatMessage.getSpeaker({ actor: npc }) });
  return { ok, chance: best.chance, team };
}

export function registerRescueHook() {
  Hooks.on("createItem", (item, _opts, userId) => {
    if (!game.users.activeGM?.isSelf) return;
    const actor = item.parent;
    if (item.type !== "condition" || (item.system?.slug ?? item.slug) !== "dead" || !actor?.hasPlayerOwner) return;
    setTimeout(() => rescueOnDeath(actor).catch(err => console.error(ID, "구조 실패", err)), 300);
  });
}
