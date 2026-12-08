// 희귀 상인: GM이 만든 영구 수정치 상품(금화/카르마/신용으로 구매)과 제거 물약 고정 판매
import { ID, uid, num, fail, updateState, getActor, getPC, assertOwner, findService, flagsOf, fmtGp, toCp, levelOf, registerAction, notify, getServices, setServices, quantityOf } from "./core.js";
import { charge } from "./impression.js";
import { spendKarma, karmaOf } from "./faith.js";
import { creditOf } from "./loans.js";
import { adjustCredit } from "./loans.js";
import { createEffect, rollTexts, deleteItems } from "./grant.js";
import { describeOps } from "./effects.js";

export const CURRENCIES = { gp: "금화(GP)", karma: "카르마", credit: "신용" };
export const productsOf = s => (s.config.products ?? []).filter(p => p?.name);
export const purifierOf = s => (s.config.purifier?.on ? s.config.purifier : null);
export const pricesOf = p => Object.keys(CURRENCIES).filter(k => num(p?.[k]) > 0).map(k => ({ cur: k, amount: num(p[k]) }));
export const ownedCount = (pc, productId) => pc.items.filter(i => i.type === "effect" && flagsOf(i).kind === "merchant" && flagsOf(i).productId === productId).length;
export const permanentEffects = pc => pc.items.filter(i => i.type === "effect" && flagsOf(i).kind === "merchant");
export const purifiers = pc => pc.items.filter(i => flagsOf(i).kind === "purifier" && quantityOf(i) > 0);

async function pay(state, pc, npc, cur, amount) {
  if (cur === "gp") return charge(state, pc, npc.id, toCp(amount));
  if (cur === "karma") { await spendKarma(state, pc, amount); return { paidCp: 0, free: "" }; }
  if (cur === "credit") {
    if (creditOf(state, pc.id, npc.id) < amount) fail(`신용이 부족합니다. (필요: ${amount})`);
    adjustCredit(state, pc.id, npc.id, -amount);
    return { paidCp: 0, free: "" };
  }
  return fail("지원하지 않는 결제 수단입니다.");
}
const priceFor = (item, cur) => { const a = num(item?.[cur]); if (!(a > 0)) fail("이 수단으로는 판매하지 않습니다."); return a; };

async function buy({ serviceId, actorId, productId, currency }, user) {
  const service = findService(serviceId, "merchant");
  const pc = getPC(actorId); assertOwner(pc, user);
  const npc = getActor(service.npcId);
  const product = productsOf(service).find(p => p.id === productId) ?? fail("판매하지 않는 상품입니다.");
  const amount = priceFor(product, currency);
  if (ownedCount(pc, productId) >= Math.max(1, num(service.config.perPc, 1))) fail("이미 보유한 한도에 도달했습니다.");
  return updateState(async state => {
    const paid = await pay(state, pc, npc, currency, amount);
    const ops = rollTexts([product.effect], levelOf(pc));
    await createEffect(pc, {
      name: product.name, img: product.img || "icons/svg/aura.svg", ops, lines: [product.desc, "영구 효과 (제거 물약으로만 없앨 수 있음)"],
      flags: { kind: "merchant", productId, serviceId, locked: true, order: Date.now() }
    });
    await notify(pc, "희귀 상품 구매", [`${pc.name}이(가) ${npc.name}에게서 '${product.name}'을(를) 샀습니다.`, `대가: ${paid.free ? "받지 않음" : currency === "gp" ? fmtGp(paid.paidCp) : `${CURRENCIES[currency]} ${amount}`}`, describeOps(ops)]);
    return { name: product.name };
  });
}
async function buyPurifier({ serviceId, actorId, currency }, user) {
  const service = findService(serviceId, "merchant");
  const pc = getPC(actorId); assertOwner(pc, user);
  const npc = getActor(service.npcId), p = purifierOf(service) ?? fail("제거 물약을 팔지 않습니다.");
  const amount = priceFor(p, currency);
  return updateState(async state => {
    await pay(state, pc, npc, currency, amount);
    const held = purifiers(pc)[0];
    if (held) await held.update({ "system.quantity": quantityOf(held) + 1 });
    else await pc.createEmbeddedDocuments("Item", [{
      name: p.name || "제거 물약", type: "consumable", img: "icons/svg/regen.svg",
      system: { description: { value: "<p>영구 수정치 효과 하나를 제거합니다. 상인 창에서 사용하세요.</p>" }, quantity: 1, category: "potion", traits: { value: ["potion"] }, level: { value: 1 }, price: { value: { gp: 0 } } },
      flags: { [ID]: { kind: "purifier" } }
    }]);
    await notify(pc, "제거 물약 구매", [`${pc.name}이(가) ${p.name || "제거 물약"}을(를) 샀습니다.`]);
    return {};
  });
}
async function purge({ actorId, effectId }, user) {
  const pc = getPC(actorId); assertOwner(pc, user);
  const effect = permanentEffects(pc).find(e => e.id === effectId) ?? fail("제거할 수 없는 효과입니다.");
  const potion = purifiers(pc)[0] ?? fail("제거 물약이 없습니다.");
  const name = effect.name;
  if (quantityOf(potion) > 1) await potion.update({ "system.quantity": quantityOf(potion) - 1 }); else await deleteItems(pc, [potion]);
  await deleteItems(pc, [effect]);
  await notify(pc, "제거 물약 사용", [`${pc.name}의 '${name}' 효과가 사라졌습니다.`]);
  return { name };
}
/** GM: 상품·제거 물약 저장 */
async function saveProducts({ serviceId, products, purifier }) {
  const services = getServices(), s = services.find(x => x.id === serviceId && x.type === "merchant") ?? fail("서비스를 찾을 수 없습니다.");
  s.config.products = (products ?? []).filter(p => String(p.name ?? "").trim()).map(p => ({
    id: p.id || uid(), name: String(p.name).trim(), img: p.img ?? "", desc: p.desc ?? "", effect: p.effect ?? "",
    gp: Math.max(0, num(p.gp)), karma: Math.max(0, Math.floor(num(p.karma))), credit: Math.max(0, Math.floor(num(p.credit)))
  }));
  if (purifier) s.config.purifier = { on: !!purifier.on, name: purifier.name || "제거 물약", gp: Math.max(0, num(purifier.gp)), karma: Math.max(0, Math.floor(num(purifier.karma))), credit: Math.max(0, Math.floor(num(purifier.credit))) };
  await setServices(services);
}
export function registerMerchantActions() {
  registerAction("merchant.buy", buy);
  registerAction("merchant.buyPurifier", buyPurifier);
  registerAction("merchant.purge", purge);
  registerAction("merchant.save", saveProducts, { gm: true });
}
export { karmaOf };
