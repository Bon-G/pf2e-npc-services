import { ID, esc, clone, giveCp, takeCp, walletCp, flagsOf, levelOf } from "./core.js";
import { toRules, describeOps, rollAlternative, resolveOps, mergeOps, parseEffect } from "./effects.js";

export const ICONS = {
  blessing: "icons/svg/angel.svg", curse: "icons/svg/terror.svg", fortune: "icons/svg/eye.svg",
  harrow: "icons/svg/book.svg", loan: "icons/svg/coins.svg", relic: "icons/svg/item-bag.svg"
};

/** 골드·영웅 점수처럼 즉시 적용되는 항목 */
export async function applyInstant(actor, ops) {
  for (const o of ops) {
    if (o.kind === "gold") {
      if (o.cp > 0) await giveCp(actor, o.cp);
      else await takeCp(actor, Math.min(-o.cp, walletCp(actor)));
    }
    if (o.kind === "hero") {
      const hp = actor.system?.resources?.heroPoints;
      if (hp) await actor.update({ "system.resources.heroPoints.value": Math.max(0, Math.min(hp.max ?? 3, (hp.value ?? 0) + o.value)) });
    }
  }
}

export async function createEffect(actor, { name, img, ops = [], lines = [], flags, hidden = false, level }) {
  const html = [...lines, describeOps(ops)].filter(Boolean).map(l => `<p>${esc(l)}</p>`).join("");
  const data = {
    name, type: "effect", img,
    system: {
      description: { value: html }, rules: toRules(ops, name), level: { value: Math.min(30, level ?? levelOf(actor)) },
      duration: { value: -1, unit: "unlimited", expiry: null, sustained: false },
      tokenIcon: { show: !hidden }, unidentified: hidden, traits: { value: [] }
    },
    flags: { [ID]: flags }
  };
  const [item] = await actor.createEmbeddedDocuments("Item", [data]);
  return item;
}

export const moduleEffects = (actor, kind) => actor.items.filter(i => i.type === "effect" && flagsOf(i).kind === kind);
export async function deleteItems(actor, items) {
  const ids = items.map(i => i.id).filter(id => actor.items.get(id));
  if (ids.length) await actor.deleteEmbeddedDocuments("Item", ids, { [ID]: true });
}

/** 여러 효과 문장을 각각 굴려 합칩니다. */
export function rollTexts(texts, level, rng = Math.random) {
  return mergeOps(texts.filter(Boolean).flatMap(t => resolveOps(rollAlternative(t, rng), level)));
}

/** 성물 아이템의 규칙: 레벨 비례 수치는 착용자 레벨을 따라가도록 수식으로 저장합니다. */
export function relicRules(text, name) {
  const ops = parseEffect(text)[0] ?? [];
  return ops.flatMap(op => {
    if (["note", "gold", "hero"].includes(op.kind)) return [];
    const flat = Math.max(1, Math.floor(op.perLevel ? 1 : op.n));
    const rules = toRules([{ ...op, type: op.type ?? "item", value: op.sign * flat }], name);
    if (op.perLevel) for (const r of rules) r.value = `${op.sign < 0 && r.key === "FlatModifier" ? "-" : ""}max(1, floor(@actor.level * ${op.n}))`;
    return clone(rules);
  });
}
