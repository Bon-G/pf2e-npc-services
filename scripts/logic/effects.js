// 한글 효과 문장 → PF2e 규칙 요소 변환기.
// "혹은" = 무작위 택1, 쉼표 = 동시 적용, "레벨x2.5" = 레벨 비례. 해석하지 못한 문장은 설명으로만 남습니다.

export const SKILLS = {
  acrobatics: ["곡예"], arcana: ["주문학", "비전학", "비전"], athletics: ["운동"], crafting: ["제작"], deception: ["기만"],
  diplomacy: ["외교"], intimidation: ["협박", "위협"], medicine: ["의학"], nature: ["자연"], occultism: ["오컬트", "오컬트학"],
  performance: ["공연"], religion: ["종교학", "종교"], society: ["사회학", "사회"], stealth: ["은신"], survival: ["생존"], thievery: ["도둑질", "절도"]
};
export const TARGETS = {
  ...SKILLS,
  fortitude: ["인내 내성", "인내"], reflex: ["반사 내성", "반사"], will: ["의지 내성", "의지"],
  "saving-throw": ["모든 내성", "내성"], "skill-check": ["모든 기술"], perception: ["지각"], initiative: ["선제권", "우선권"],
  ac: ["AC", "방어도"], "attack-roll": ["공격", "명중"], "spell-attack-roll": ["주문 공격"], damage: ["피해"], "land-speed": ["이동속도", "이동 속도"]
};
export const DAMAGE_TYPES = {
  "all-damage": ["모든 피해"], physical: ["물리"], fire: ["화염"], cold: ["냉기"], electricity: ["전기"], acid: ["산성", "산"], sonic: ["음파"],
  poison: ["독"], mental: ["정신"], void: ["공허"], vitality: ["활력"], force: ["역장"], spirit: ["영혼"],
  bludgeoning: ["타격"], piercing: ["관통"], slashing: ["참격"], bleed: ["출혈"]
};
export const BONUS_TYPES = { status: "상태", circumstance: "상황", item: "아이템", untyped: "무유형" };

const squash = s => s.replace(/\s+/g, "").toLowerCase();
const lookup = table => {
  const map = new Map();
  for (const [key, names] of Object.entries(table)) for (const n of [key, ...names]) map.set(squash(n), key);
  return map;
};
const TARGET_MAP = lookup(TARGETS);
const DAMAGE_MAP = lookup(DAMAGE_TYPES);
const TYPE_MAP = lookup(Object.fromEntries(Object.entries(BONUS_TYPES).map(([k, v]) => [k, [v]])));

const NUM = "(?:(?:레벨|level)\\s*(?:[x×*]\\s*(\\d+(?:\\.\\d+)?))?|(\\d+(?:\\.\\d+)?)\\s*(?:[x×*]\\s*(?:레벨|level))|(\\d+(?:\\.\\d+)?))";
const amountOf = (m, i) => {
  const [a, b, c] = [m[i], m[i + 1], m[i + 2]];
  if (c !== undefined) return { n: Number(c), perLevel: false };
  return { n: Number(a ?? b ?? 1), perLevel: true };
};
const RE = {
  gold: new RegExp(`^([+-])?\\s*${NUM}\\s*(?:gp|골드)$`, "i"),
  hp: new RegExp(`^(임시\\s*최대\\s*체력|최대\\s*체력|임시\\s*hp|임시\\s*체력|영웅\\s*점수)\\s*([+-])?\\s*${NUM}$`, "i"),
  iwr: new RegExp(`^(.+?)\\s*(저항|약점)\\s*\\+?\\s*${NUM}$`, "i"),
  mod: new RegExp(`^(.+?)\\s*([+-])\\s*${NUM}(?:\\s*(?:ft|피트))?$`, "i")
};

export function parsePart(raw) {
  const text = raw.trim().replace(/[.。]$/, "");
  let m;
  if ((m = text.match(RE.gold))) return { kind: "gold", sign: m[1] === "-" ? -1 : 1, ...amountOf(m, 2) };
  if ((m = text.match(RE.hp))) {
    const name = squash(m[1]);
    const kind = name.includes("영웅") ? "hero" : name.includes("최대") ? "maxhp" : "temphp";
    return { kind, sign: m[2] === "-" ? -1 : 1, ...amountOf(m, 3) };
  }
  if ((m = text.match(RE.iwr))) {
    const dt = DAMAGE_MAP.get(squash(m[1]));
    if (dt) return { kind: m[2] === "저항" ? "resist" : "weak", target: dt, sign: 1, ...amountOf(m, 3) };
  }
  if ((m = text.match(RE.mod))) {
    let name = m[1].trim();
    let type = null;
    const first = name.split(/\s+/)[0];
    const t = TYPE_MAP.get(squash(first));
    if (t && name.length > first.length) { type = t; name = name.slice(first.length).trim(); }
    name = name.replace(/\s*(보너스|페널티|판정)$/, "").trim();
    const target = TARGET_MAP.get(squash(name));
    if (target) return { kind: "mod", target, type, sign: m[2] === "-" ? -1 : 1, ...amountOf(m, 3) };
  }
  return { kind: "note", text };
}

/** 문장 → 선택지 배열(각 선택지는 항목 배열) */
export function parseEffect(text) {
  return String(text ?? "").split(/\s*(?:혹은|또는)\s*/).map(alt =>
    alt.split(/\s*[,，\n]\s*/).filter(s => s.trim()).map(parsePart)).filter(a => a.length);
}

export const rollAlternative = (text, rng = Math.random) => {
  const alts = parseEffect(text);
  return alts.length ? alts[Math.floor(rng() * alts.length)] : [];
};

const valueOf = (op, level) => Math.max(1, Math.floor(op.perLevel ? Math.max(1, level) * op.n : op.n));

/** 레벨을 반영해 확정 수치로 바꿉니다. */
export function resolveOps(ops, level) {
  return ops.map(op => {
    if (op.kind === "note") return { ...op };
    if (op.kind === "gold") return { kind: "gold", cp: op.sign * Math.round((op.perLevel ? Math.max(1, level) * op.n : op.n) * 100) };
    return { kind: op.kind, target: op.target, type: op.type ?? null, value: op.sign * valueOf(op, level) };
  });
}

/** 같은 대상·유형의 항목은 합산합니다(추가 효과가 PF2e 중첩 규칙에 묻히지 않도록). */
export function mergeOps(ops, defaultType = "status") {
  const out = [], index = new Map();
  for (const op of ops) {
    if (op.kind === "note" || op.kind === "gold" || op.kind === "hero") { out.push({ ...op }); continue; }
    const o = { ...op, type: op.kind === "mod" ? (op.type ?? defaultType) : null };
    const key = `${o.kind}|${o.target}|${o.type}`;
    if (index.has(key)) index.get(key).value += o.value;
    else { index.set(key, o); out.push(o); }
  }
  return out.filter(o => o.value !== 0);
}

/** 저주용 반전: 보너스→페널티, 저항→약점, 획득→상실 */
export function invertOps(ops) {
  return ops.flatMap(op => {
    if (op.kind === "note") return [];
    if (op.kind === "gold") return [{ ...op, cp: -Math.abs(op.cp) }];
    if (op.kind === "resist") return [{ ...op, kind: "weak" }];
    if (op.kind === "weak") return [{ ...op, kind: "resist" }];
    if (op.kind === "temphp") return [{ ...op, kind: "maxhp", value: -Math.abs(op.value) }];
    return [{ ...op, value: -Math.abs(op.value) }];
  });
}

export function toRules(ops, label) {
  const rules = [];
  for (const o of ops) {
    if (o.kind === "mod") {
      const selector = o.target === "damage" ? "strike-damage" : o.target;
      rules.push({ key: "FlatModifier", selector, type: o.type ?? "status", value: o.value, label });
    } else if (o.kind === "maxhp") rules.push({ key: "FlatModifier", selector: "hp", type: "untyped", value: o.value, label });
    else if (o.kind === "temphp" && o.value > 0) rules.push({ key: "TempHP", value: o.value });
    else if (o.kind === "resist" || o.kind === "weak")
      rules.push({ key: o.kind === "resist" ? "Resistance" : "Weakness", type: o.target, value: Math.abs(o.value) });
  }
  return rules;
}

const signed = n => (n >= 0 ? `+${n}` : `${n}`);
export function describeOp(o) {
  const tn = t => TARGETS[t]?.[0] ?? t;
  switch (o.kind) {
    case "mod": return `${o.type ? BONUS_TYPES[o.type] + " " : ""}${tn(o.target)} ${signed(o.value)}`;
    case "maxhp": return `최대 체력 ${signed(o.value)}`;
    case "temphp": return `임시 HP ${signed(o.value)}`;
    case "resist": return `${DAMAGE_TYPES[o.target][0]} 저항 ${Math.abs(o.value)}`;
    case "weak": return `${DAMAGE_TYPES[o.target][0]} 약점 ${Math.abs(o.value)}`;
    case "gold": return `${signed(o.cp / 100)} GP`;
    case "hero": return `영웅 점수 ${signed(o.value)}`;
    default: return o.text;
  }
}
export const describeOps = ops => ops.map(describeOp).join(", ") || "효과 없음";

/** 편집기 미리보기용 */
export function previewEffect(text, level = 5) {
  const alts = parseEffect(text);
  const notes = alts.flat().filter(o => o.kind === "note").map(o => o.text);
  const line = alts.map(a => describeOps(resolveOps(a, level))).join("  /  혹은  /  ");
  return { line, notes };
}
