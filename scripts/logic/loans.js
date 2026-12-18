import { ID, esc, uid, num, rows, clamp, fail, getState, updateState, getActor, getPC, assertOwner, findService, flagsOf, toCp, fmtGp, giveCp, takeCp, physicalItems, priceCp, quantityOf, hasContents, itemCopy, registerAction, notify } from "./core.js";
import { LOAN_KINDS } from "../data/defaults.js";
import { createEffect, deleteItems, rollTexts, ICONS } from "./grant.js";

export const UNSETTLED = ["active", "overdue"];
export const STATUS = { active: "미상환", overdue: "연체", repaid: "상환 완료", forfeited: "담보 몰수", forgiven: "탕감" };

/* ---------- 신용 ---------- */
export const groupOf = npcId => game.actors.get(npcId)?.getFlag(ID, "group")?.trim() ?? "";
export function creditOf(state, actorId, npcId) {
  const c = state.credit[actorId] ?? {};
  const g = groupOf(npcId);
  const values = [c.npc?.[npcId], g ? c.group?.[g] : undefined].filter(v => v !== undefined);
  return values.length ? Math.max(...values) : 0;
}
export function adjustCredit(state, actorId, npcId, delta) {
  const c = (state.credit[actorId] ??= { npc: {}, group: {} });
  const g = groupOf(npcId);
  const base = creditOf(state, actorId, npcId);
  c.npc[npcId] = clamp((c.npc[npcId] ?? base) + delta, -100, 1000);
  if (g) c.group[g] = clamp((c.group[g] ?? base) + delta, -100, 1000);
}
/** 반복 대출·대여로 신용을 무한히 올리지 못하도록, 상승은 PC·NPC당 하루 한 번입니다. */
export function gainCredit(state, actorId, npcId, delta) {
  const key = `credit:${actorId}:${npcId}`;
  if (state.daily[key] === state.day || delta <= 0) return 0;
  state.daily[key] = state.day;
  adjustCredit(state, actorId, npcId, delta);
  return delta;
}
/* ---------- 아바다르의 축복 (신용 서비스) ---------- */
/** 아바다르 4단계(신용 등급 상향)·5단계(페널티·인베스트 무효) 축복. 만료되지 않은 것만 셉니다. */
export function abadarFx(state, actor) {
  const out = { gradeUp: 0, waive: false };
  for (const e of actor?.items?.filter?.(i => i.type === "effect" && flagsOf(i).kind === "blessing") ?? []) {
    const f = flagsOf(e).abadarBlessing, until = flagsOf(e).expiresDay;
    if (!f || (until != null && until <= state.day)) continue;
    out.gradeUp = Math.max(out.gradeUp, num(f.gradeUp)); out.waive ||= !!f.waive;
  }
  return out;
}
/** 표의 등급(행)을 steps단계 위로 올린 신용 점수. 이미 최고 등급이면 그대로 */
export function gradeUpScore(table, score, steps) {
  const th = rows(table).map(r => num(r[0])).sort((a, b) => a - b);
  if (!th.length || !(steps > 0)) return score;
  let idx = -1; th.forEach((t, i) => { if (score >= t) idx = i; });
  return Math.max(score, th[Math.min(th.length - 1, idx + steps)]);
}
/** 오늘 이 PC의 첫 대출/대여라면 아바다르 4단계 효과가 들어간 신용 점수. scope: "loan" | "rental" */
export function effectiveCredit(state, actor, npcId, table, scope) {
  const base = creditOf(state, actor.id, npcId);
  const fx = abadarFx(state, actor);
  const used = state.daily[`abadarGrade:${scope}:${actor.id}`] === state.day;
  if (!fx.gradeUp || used) return { score: base, boosted: false, base };
  const score = gradeUpScore(table, base, fx.gradeUp);
  return { score, boosted: score > base, base };
}
export function tableRow(table, score) {
  return rows(table).map(r => [num(r[0]), ...r.slice(1)]).filter(r => score >= r[0]).sort((a, b) => b[0] - a[0])[0] ?? null;
}

export const outstanding = (state, actorId, npcId, kind) => state.loans
  .filter(l => l.actorId === actorId && l.npcId === npcId && l.kind === kind && UNSETTLED.includes(l.status))
  .reduce((sum, l) => sum + Math.max(0, l.principalCp - l.paidCp), 0);

export function loanLimit(service, state, actorId, kind, item, score = null) {
  const c = service.config;
  if (kind === "collateral") return item ? Math.floor(priceCp(item) * num(c.collateralPct) / 100) : 0;
  const cap = kind === "credit" ? toCp(tableRow(c.creditTable, score ?? creditOf(state, actorId, service.npcId))?.[1] ?? 0) : toCp(c.normalMax);
  return Math.max(0, cap - outstanding(state, actorId, service.npcId, kind));
}

export const collateralCandidates = actor => physicalItems(actor).filter(i =>
  !flagsOf(i).collateral && !flagsOf(i).rental && priceCp(i) > 0 && !hasContents(actor, i));

export async function borrow({ serviceId, actorId, kind, amountGp, itemId }, user) {
  const service = findService(serviceId, "loan");
  const actor = getPC(actorId);
  assertOwner(actor, user);
  const npc = getActor(service.npcId);
  const c = service.config;
  if (!LOAN_KINDS[kind] || !c[kind]) fail("이 NPC가 제공하지 않는 대출입니다.");
  const amount = toCp(amountGp);
  if (!(amount > 0)) fail("대출 금액을 입력하세요.");
  return updateState(async state => {
    if (state.loans.some(l => l.actorId === actorId && l.npcId === npc.id && l.status === "overdue"))
      fail("연체 중인 대출을 먼저 갚아야 합니다.");
    let item = null;
    if (kind === "collateral") item = collateralCandidates(actor).find(i => i.id === itemId) ?? fail("담보로 맡길 수 있는 아이템을 선택하세요.");
    const eff = kind === "credit" ? effectiveCredit(state, actor, npc.id, c.creditTable, "loan") : { boosted: false };
    const limit = loanLimit(service, state, actorId, kind, item, eff.boosted ? eff.score : null);
    if (amount > limit) fail(`대출 한도는 ${fmtGp(limit)}입니다.`);
    if (eff.boosted) state.daily[`abadarGrade:loan:${actor.id}`] = state.day;
    const loan = {
      id: uid(), kind, actorId, actorName: actor.name, npcId: npc.id, npcName: npc.name, serviceId,
      principalCp: amount, dueCp: Math.round(amount * (1 + num(c.interest) / 100)), paidCp: 0,
      startDay: state.day, dueDay: state.day + Math.max(1, Math.floor(num(c.days, 7))), status: "active",
      itemId: item?.id ?? null, itemName: item?.name ?? "",
      waivedDay: null,
      terms: { penalty: c.penalty ?? "", penaltyName: c.penaltyName, penaltyAmount: Math.max(1, Math.floor(num(c.penaltyAmount, 1))), penaltyCount: Math.max(1, Math.floor(num(c.penaltyCount, 1))), creditGain: num(c.creditGain), creditLoss: num(c.creditLoss) }
    };
    if (item) await item.update({ [`flags.${ID}.collateral`]: loan.id });
    await giveCp(actor, amount);
    state.loans.push(loan);
    await createContract(actor, npc, loan, state.day);
    await notify(actor, `${LOAN_KINDS[kind]} 실행`, [eff.boosted ? `아바다르의 축복: 신용 등급 ${eff.base} → ${eff.score}로 취급` : "", `${actor.name} ← ${npc.name}: ${fmtGp(amount)}`, `상환액 ${fmtGp(loan.dueCp)} · ${loan.dueDay}일차까지`, item ? `담보: ${item.name}` : ""]);
    return loan;
  });
}

/** 대출을 받으면 장착 해제·수정·삭제가 안 되는 '계약서'가 강제로 인베스트됩니다. 완납(또는 GM 탕감) 때 사라집니다. */
export async function createContract(actor, npc, loan, day) {
  const kind = LOAN_KINDS[loan.kind] ?? "대출";
  const html = [
    `채무자 ${actor.name}은(는) 채권자 ${npc.name}에게 ${fmtGp(loan.principalCp)}에 해당하는 금액을 대출하였다.`,
    `(${day}일차)`,
    `${kind} · 상환액 ${fmtGp(loan.dueCp)}(원금 + 이자) · ${loan.dueDay}일차까지${loan.itemName ? ` · 담보: ${loan.itemName}` : ""}`,
    loan.kind === "collateral" ? "기한까지 상환하지 못하면 담보는 채권자의 것이 된다." : `기한까지 상환하지 못하면 무작위 기술 ${loan.terms?.penaltyCount ?? 1}개에 -${loan.terms?.penaltyAmount ?? 1} 페널티를 받는다.`
  ].map((t, i) => (i >= 2 ? `<p><small>${esc(t)}</small></p>` : `<p>${esc(t)}</p>`)).join("");
  const [item] = await actor.createEmbeddedDocuments("Item", [{
    name: "계약서", type: "equipment", img: "icons/svg/scroll.svg",
    system: {
      description: { value: html }, level: { value: 0 }, price: { value: { gp: 0 } }, quantity: 1, bulk: { value: 0 },
      usage: { value: "worn" }, equipped: { carryType: "worn", invested: true }, traits: { value: ["invested"], rarity: "common" }, rules: []
    },
    flags: { [ID]: { kind: "contract", loanId: loan.id, locked: true } }
  }]);
  return item;
}

async function releaseLoan(loan) {
  const actor = game.actors.get(loan.actorId);
  if (!actor) return;
  await deleteItems(actor, actor.items.filter(i => ["loan", "contract"].includes(flagsOf(i).kind) && flagsOf(i).loanId === loan.id));
  const item = loan.itemId && actor.items.get(loan.itemId);
  if (item && flagsOf(item).collateral === loan.id) await item.unsetFlag(ID, "collateral");
}

export async function repay({ loanId, amountGp }, user) {
  return updateState(async state => {
    const loan = state.loans.find(l => l.id === loanId && UNSETTLED.includes(l.status)) ?? fail("상환할 대출이 없습니다.");
    const actor = getPC(loan.actorId);
    assertOwner(actor, user);
    const remaining = loan.dueCp - loan.paidCp;
    const pay = Math.min(remaining, toCp(amountGp));
    if (!(pay > 0)) fail("상환 금액을 입력하세요.");
    await takeCp(actor, pay);
    loan.paidCp += pay;
    let gained = 0;
    if (loan.paidCp >= loan.dueCp) {
      if (loan.status === "active") gained = gainCredit(state, loan.actorId, loan.npcId, loan.terms.creditGain);
      else loan.late = true;
      loan.status = "repaid";
      loan.closedDay = state.day;
      await releaseLoan(loan);
    }
    await notify(actor, "대출 상환", [`${loan.npcName}에게 ${fmtGp(pay)} 상환`, loan.status === "repaid" ? "전액 상환했습니다." : `남은 금액 ${fmtGp(loan.dueCp - loan.paidCp)}`, gained ? `신용 +${gained}` : ""]);
    return loan;
  });
}

/** 기한 초과 처리. state는 호출자가 저장합니다. */
const ALL_SKILLS = ["곡예", "비전학", "운동", "제작", "기만", "외교", "위협", "의학", "자연", "오컬트", "공연", "종교", "사회", "은신", "생존", "도둑질"].map(ko => ({ ko }));
/** 무작위 기술 n개 (중복 없음) */
export function pickSkills(n, rng = Math.random) {
  const pool = [...ALL_SKILLS], out = [];
  while (out.length < Math.min(n, pool.length)) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  return out;
}

/* ---------- 아바다르 5단계: 체결한 계약 하나의 페널티·인베스트를 오늘 하루 없는 것으로 ---------- */
const loanItems = (actor, loan) => actor.items.filter(i => ["loan", "contract"].includes(flagsOf(i).kind) && flagsOf(i).loanId === loan.id);
export async function suspendLoan(actor, loan) {
  for (const item of loanItems(actor, loan)) {
    if (flagsOf(item).suspended) continue;
    if (flagsOf(item).kind === "contract") await item.update({ "system.equipped.invested": false, [`flags.${ID}.suspended`]: true });
    else await item.update({ [`flags.${ID}.stashRules`]: foundry.utils.deepClone(item.system.rules ?? []), "system.rules": [], [`flags.${ID}.suspended`]: true });
  }
}
export async function resumeLoan(actor, loan) {
  for (const item of loanItems(actor, loan)) {
    if (!flagsOf(item).suspended) continue;
    if (flagsOf(item).kind === "contract") await item.update({ "system.equipped.invested": true, [`flags.${ID}.suspended`]: false });
    else await item.update({ "system.rules": flagsOf(item).stashRules ?? [], [`flags.${ID}.suspended`]: false });
  }
}
/** 날이 바뀌면 어제 무효로 했던 계약을 되돌립니다. state는 호출자가 저장합니다. */
export async function restoreWaived(state) {
  for (const loan of state.loans) {
    if (loan.waivedDay == null || loan.waivedDay >= state.day) continue;
    const actor = game.actors.get(loan.actorId);
    if (actor && UNSETTLED.includes(loan.status)) await resumeLoan(actor, loan);
    loan.waivedDay = null;
  }
}
async function waiveAction({ loanId }, user) {
  return updateState(async state => {
    const loan = state.loans.find(l => l.id === loanId && UNSETTLED.includes(l.status)) ?? fail("무효로 만들 계약이 없습니다.");
    const actor = getPC(loan.actorId);
    assertOwner(actor, user);
    if (!abadarFx(state, actor).waive) fail("아바다르의 최상급 축복이 필요합니다.");
    if (state.daily[`abadarWaive:${actor.id}`] === state.day) fail("오늘은 이미 계약 하나를 무효로 했습니다.");
    state.daily[`abadarWaive:${actor.id}`] = state.day;
    loan.waivedDay = state.day;
    await suspendLoan(actor, loan);
    await notify(actor, "아바다르의 가호", [`${actor.name}: ${loan.npcName}과(와) 맺은 계약의 인베스트와 연체 페널티가 오늘 하루 사라집니다.`]);
    return loan;
  });
}

export async function defaultLoan(state, loan) {
  const actor = game.actors.get(loan.actorId);
  if (!actor) return null;
  adjustCredit(state, loan.actorId, loan.npcId, -loan.terms.creditLoss);
  if (loan.kind === "collateral") {
    const item = actor.items.get(loan.itemId);
    const npc = game.actors.get(loan.npcId);
    if (item && npc) {
      await npc.createEmbeddedDocuments("Item", [itemCopy(item, quantityOf(item))]);
      await deleteItems(actor, [item]);
      loan.status = "forfeited";
      loan.closedDay = state.day;
      return { actor, text: `${actor.name}: 담보 '${loan.itemName}'이(가) ${loan.npcName}에게 넘어갔습니다.` };
    }
  }
  loan.status = "overdue";
  // 연체 페널티: 무작위 기술 몇 개에 감소(기본 1개, -1) + (설정한 경우) 추가 효과
  const t = loan.terms, picks = pickSkills(t.penaltyCount ?? 1);
  loan.penaltySkills = picks.map(s => s.ko);
  const texts = picks.map(s => `상태 ${s.ko} -${t.penaltyAmount ?? 1}`);
  if (t.penalty) texts.push(t.penalty);
  const ops = rollTexts(texts, actor.level ?? 1);
  const effect = await createEffect(actor, {
    name: t.penaltyName || "대출 연체", img: ICONS.loan, ops, hidden: true,
    lines: [`${loan.npcName}에게 진 빚 연체`, `무작위 기술 페널티: ${loan.penaltySkills.map(k => `${k} -${t.penaltyAmount ?? 1}`).join(", ")}`], flags: { kind: "loan", loanId: loan.id, locked: true, expiresDay: null }
  });
  if (effect && loan.waivedDay === state.day) await suspendLoan(actor, loan);
  return { actor, text: `${actor.name}: ${loan.npcName}의 대출이 연체되었습니다. (${loan.penaltySkills.join(", ")} 페널티)` };
}

async function gmLoan({ loanId, op, dueDay }) {
  return updateState(async state => {
    const loan = state.loans.find(l => l.id === loanId) ?? fail("대출 기록이 없습니다.");
    const open = UNSETTLED.includes(loan.status);
    if (op === "forgive" && open) { loan.status = "forgiven"; loan.closedDay = state.day; await releaseLoan(loan); }
    else if (op === "default" && loan.status === "active") await defaultLoan(state, loan);
    else if (op === "due" && loan.status === "active") loan.dueDay = Math.max(state.day, Math.floor(num(dueDay, loan.dueDay)));
    else if (op === "delete" && !open) state.loans = state.loans.filter(l => l !== loan);
    else fail("현재 상태에서는 할 수 없는 작업입니다.");
  });
}

export function registerLoanActions() {
  registerAction("loan.waive", waiveAction);
  registerAction("loan.borrow", borrow);
  registerAction("loan.repay", repay);
  registerAction("loan.gm", gmLoan, { gm: true });
}
export const loanRecords = () => getState().loans;
