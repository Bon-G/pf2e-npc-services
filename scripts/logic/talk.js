// 대화: 거리 판정, 말 거는 캐릭터 선택, 성격별 대사
import { ID, getConfig, getState } from "./core.js";
import { getDeity, npcFaith } from "./faith.js";

export const PERSONALITIES = {
  polite: "정중한", loud: "시끄러운", bright: "밝은", timid: "소심한", silent: "과묵한",
  hearty: "호쾌한", elegant: "우아한", mad: "정신나간", scary: "무서운", kind: "친절한",
  mystic: "신비로운", child: "어린", stealthy: "은밀한",
  jolly: "유쾌한", pro: "전문적인", orator: "언변가"
};

/** 말투(성격)별 기본 대사. {pc}는 말을 건 캐릭터 이름. 키워드 조합 대사는 다음 단계에서 이 위에 얹습니다. */
const LINES = {
  neutral: {
    greet: ["어서 오세요, {pc}.", "무슨 일로 오셨습니까?", "안녕하세요."],
    ask: ["무엇을 도와드릴까요?", "용건을 말씀해 주세요."]
  },
  polite: {
    greet: ["어서 오십시오, {pc} 님. 이렇게 찾아 주셔서 영광입니다.", "{pc} 님이시군요. 먼 길 오시느라 수고 많으셨습니다.", "안녕하십니까, {pc} 님. 편히 말씀하십시오."],
    ask: ["무엇을 도와드리면 좋겠습니까?", "필요하신 것이 있으시면 말씀해 주십시오."]
  },
  loud: {
    greet: ["어이쿠, {pc}! 왔구나, 왔어! 목소리가 여기까지 들렸다고!", "{pc}! 마침 심심하던 참이었는데 잘 왔어, 하하!", "야아! 거기 멈춰! 아니, 멈추지 말고 이리 와!"],
    ask: ["그래서, 뭘 해 줄까? 크게 말해, 크게!", "자자, 용건이 뭐야? 빨리빨리 말해 봐!"]
  },
  bright: {
    greet: ["어서 와요, {pc}! 오늘도 좋은 하루네요!", "와, {pc}! 보고 싶었어요!", "안녕하세요! 날씨도 좋은데 기분 좋게 시작해요!"],
    ask: ["오늘은 뭐가 필요하세요? 뭐든 말해 봐요!", "자, 무엇부터 해 볼까요?"]
  },
  timid: {
    greet: ["아, 앗… {pc} 님이시군요. 안녕하세요…", "저, 저기… 저한테 볼일이 있으신 건가요…?", "어, 어서 오세요… 놀라서 죄송해요…"],
    ask: ["저, 저기… 뭘 도와드리면 될까요…?", "필요한 게 있으시면… 작게라도 말씀해 주세요…"]
  },
  silent: {
    greet: ["…왔나.", "…{pc}.", "…앉아라."],
    ask: ["…용건은.", "…말해라."]
  },
  hearty: {
    greet: ["하하하! {pc}, 잘 왔다! 자, 시원하게 들어오게!", "오오, {pc}! 자네를 기다리고 있었네!", "이거 반갑군! 거리낌 없이 말해 보게!"],
    ask: ["자, 뭘 도와줄까? 통 크게 말해 보게!", "시원시원하게 용건부터 듣지!"]
  },
  elegant: {
    greet: ["어머, {pc} 님. 이렇게 뵙게 되어 기쁩니다.", "아름다운 날에 귀한 걸음을 하셨군요, {pc} 님.", "어서 오세요. 편히 앉으시지요."],
    ask: ["무엇을 원하시는지 들려주시겠어요?", "작은 도움이라도 되어 드리고 싶군요."]
  },
  mad: {
    greet: ["히히… {pc}? {pc} 맞지? 아니, 달이 그렇다고 했어!", "어서 와, 어서 와! 방금 벽이 네가 올 거라고 속삭였지!", "크크큭, 오늘은 목요일이니까 괜찮아! 아마도!"],
    ask: ["뭐가 필요해? 필요한 건 필요하지 않은 거야, 맞지?", "말해 봐, 말해 봐! 그림자도 듣고 있어!"]
  },
  scary: {
    greet: ["…{pc}. 제 발로 찾아왔군.", "그림자가 길어지는 걸 보니, 오긴 왔군.", "두려워 말게. 아직은 말이야."],
    ask: ["원하는 것을 말해라. 값은 치르게 될 테니.", "무엇을 바라는가… 신중히 고르는 게 좋을 거야."]
  },
  kind: {
    greet: ["어서 오세요, {pc} 님! 먼 길 오느라 힘드셨죠?", "반가워요, {pc} 님. 편하게 쉬었다 가세요.", "어머, 안색이 좀 안 좋아 보이는데 괜찮으세요?"],
    ask: ["무엇을 도와드릴까요? 뭐든 편하게 말씀하세요.", "필요한 게 있으면 사양 말고 말씀해 주세요."]
  }
};
LINES.jolly = {
  greet: ["어이쿠, {pc}! 마침 웃을 일이 없었는데 잘 왔어요, 하하!", "어서 와요, {pc}! 오늘도 모험은 즐겁게, 계약은 깔끔하게!", "{pc}! 얼굴 보니 벌써 기분이 좋아지네요, 하하하!"],
  ask: ["자, 오늘은 무슨 재미난 일을 도와드릴까요?", "뭐든 말해 봐요! 안 되는 일도 웃으면서 안 된다고 해 드릴게요, 하하!"]
};
LINES.pro = {
  greet: ["어서 오십시오, {pc} 님. 용건을 말씀해 주시면 신속히 처리하겠습니다.", "{pc} 님이시군요. 오늘 필요하신 업무가 무엇입니까?", "안녕하십니까. 접수는 이쪽입니다, {pc} 님."],
  ask: ["어떤 업무를 처리해 드릴까요?", "사안을 간단히 요약해 주시면 절차를 안내하겠습니다."]
};
LINES.orator = {
  greet: ["오오, {pc} 님! 이 만남이야말로 오늘 하루를 빛낼 한 줄의 서문이로군요!", "이런, 발걸음 소리만으로도 {pc} 님인 줄 알았습니다. 귀한 걸음, 감사드립니다!", "{pc} 님, 잘 오셨습니다! 이야기는 길어도 좋고, 짧아도 좋으니 앉으시지요."],
  ask: ["자, 어떤 이야기부터 풀어 볼까요? 저는 밤새도록도 들을 준비가 되어 있습니다!", "무엇이든 청하십시오. 말이 필요한 자리라면 제가 빠질 수 없지요!"]
};
LINES.mystic = {
  greet: ["…왔구나, {pc}. 별이 네 이름을 미리 일러 주었다네.", "안개 속에서 발소리가 들리더니, 역시 {pc}였군.", "어서 오게. 오늘의 징조는 퍽 흥미롭다네."],
  ask: ["무엇을 알고자 하는가? 별은 물음 속에 답을 숨긴다네.", "말해 보게. 운명이 귀 기울이고 있으니."]
};
LINES.child = {
  greet: ["어, {pc}다! 와아, 안녕안녕!", "헤헤, 나랑 놀러 왔어? 아니면 뭐 사러 왔어?", "어서 와! 나 오늘 신기한 거 주웠어!"],
  ask: ["뭐 해 줄까? 나 잘할 수 있어!", "뭐가 필요해? 말해 봐, 말해 봐!"]
};
LINES.stealthy = {
  greet: ["…쉿. {pc}인가. 들어와, 문은 조용히 닫고.", "…따라온 사람은 없겠지. 앉아.", "…목소리를 낮춰. 벽에도 귀가 있어."],
  ask: ["…용건은 짧게, 작게.", "…필요한 게 뭐지. 이름은 대지 말고."]
};
export const lineKinds = ["greet", "ask"];

export function lineFor(kind, personality, vars = {}, rng = Math.random) {
  const pool = (LINES[personality] ?? LINES.neutral)[kind] ?? LINES.neutral[kind];
  return pool[Math.floor(rng() * pool.length)].replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
}

/* ---------- 거리 ---------- */
export const rectOf = (token, size = canvas.grid.size) => {
  const d = token.document ?? token;
  return { x: d.x, y: d.y, w: d.width * size, h: d.height * size };
};
/** 두 토큰 사이의 빈 칸 수(맞닿으면 0, 대각선으로 맞닿아도 0) */
export function rectGap(a, b, size = canvas.grid.size) {
  const dx = Math.max(0, a.x - (b.x + b.w), b.x - (a.x + a.w));
  const dy = Math.max(0, a.y - (b.y + b.h), b.y - (a.y + a.h));
  return Math.max(dx, dy) / size;
}
/** range=1: 맞닿아야 함, 2: 한 칸 떨어져도 가능 */
export const inRange = (gap, range = 1) => gap <= Math.max(0, Number(range) - 1) + 0.05;

const isPC = t => t.actor?.type === "character";

/**
 * 말을 거는 캐릭터를 정합니다. 플레이어는 자신이 소유한 캐릭터 토큰 중 NPC와 인접한 것(선택한 토큰 우선),
 * GM은 선택한 캐릭터 토큰을 씁니다(거리 제한 무시 설정이 켜져 있으면 선택하지 않아도 됨).
 */
export function findSpeaker(npcToken, user = game.user) {
  const cfg = getConfig();
  const controlled = canvas.tokens.controlled.filter(isPC);
  if (user.isGM && cfg.gmIgnoreRange) return { ok: true, token: controlled[0] ?? null, actor: controlled[0]?.actor ?? null };
  const candidates = (user.isGM ? controlled : canvas.tokens.placeables.filter(t => isPC(t) && t.actor.testUserPermission(user, "OWNER") && !t.document.hidden));
  if (!candidates.length) return { ok: false, message: "대화할 캐릭터 토큰이 없습니다. 자신의 캐릭터 토큰을 선택해 주세요." };
  const npcRect = rectOf(npcToken);
  const scored = candidates.map(t => ({ t, gap: rectGap(rectOf(t), npcRect), pick: controlled.includes(t) ? 0 : 1 }))
    .filter(c => inRange(c.gap, cfg.talkRange)).sort((a, b) => a.pick - b.pick || a.gap - b.gap);
  if (!scored.length) return { ok: false, message: `${npcToken.actor?.name ?? "NPC"}와(과) 대화하려면 캐릭터가 인접해야 합니다. (대화 가능 거리 ${cfg.talkRange}칸)` };
  return { ok: true, token: scored[0].t, actor: scored[0].t.actor };
}

/* ---------- 이름 옆 설명: "직업, 신앙" ---------- */
export const isFaithKnown = (state, actorId, npcId) => !!state.known?.[actorId]?.[npcId];
export function infoLine(npc, speakerActor, state = getState()) {
  const job = String(npc.getFlag(ID, "job") ?? "").trim();
  const faith = getDeity(npcFaith(npc));
  const known = speakerActor ? isFaithKnown(state, speakerActor.id, npc.id) : true;
  const faithText = !known ? "불명" : faith ? faith.name : speakerActor ? "무신앙" : "신앙 없음";
  return [job, faithText].filter(Boolean).join(", ");
}
