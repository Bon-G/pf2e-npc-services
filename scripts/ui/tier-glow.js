// 강화 단계에 따라 아이템 이름에 빛 효과를 입힙니다 (캐릭터 시트의 아이템 목록, 아이템 창 제목).
import { ID } from "../logic/core.js";

const AF = "pf2e-action-forge";
export function tierFor(item) {
  const f = item?.flags?.[ID]?.forgeTier ?? item?.getFlag?.(ID, "forgeTier");
  if (f >= 1) return Math.min(10, Math.floor(f));
  return (item?.flags?.[AF]?.grants?.length ?? 0) > 0 ? 2 : 1;
}
const apply = (el, tier) => {
  if (!el) return;
  [...el.classList].filter(c => c.startsWith("npcs-tier-")).forEach(c => el.classList.remove(c));
  if (tier >= 2) el.classList.add(`npcs-tier-${tier}`, "npcs-tier-name");
  else el.classList.remove("npcs-tier-name");
};

export function paintTiers(app, html) {
  const root = html instanceof HTMLElement ? html : html?.[0] ?? app.element;
  if (!root?.querySelectorAll) return;
  const doc = app.document ?? app.actor ?? app.item;
  if (!doc) return;
  if (doc.items?.contents || doc.items?.get) {
    for (const item of doc.items) {
      const tier = tierFor(item);
      if (tier < 2) continue;
      for (const row of root.querySelectorAll(`[data-item-id="${item.id}"]`)) {
        apply(row.querySelector(".item-name .item-link, .item-name h4 a, .item-name h4, .item-name a, .item-name, h4 a, h4, .name"), tier);
      }
    }
  } else if (doc.documentName === "Item" || doc.type) {
    const tier = tierFor(doc);
    apply(root.querySelector(".window-title"), tier);
    apply(root.querySelector('header input[name="name"], .sheet-header input[name="name"]'), tier);
  }
}
