import { ID, getContent } from "./core.js";
import { TYPES } from "../data/defaults.js";
import { DEFAULT_TOKEN_DIR, DEFAULT_PORTRAIT_DIR, folderOf, IMAGE_EXT } from "../data/image-folders.js";

const FALLBACK = "icons/svg/mystery-man.svg";
const trim = p => String(p ?? "").trim().replace(/\/+$/, "");
export const tokenRoot = () => trim(game.settings.get(ID, "tokenDir")) || DEFAULT_TOKEN_DIR;
export const portraitRoot = () => trim(game.settings.get(ID, "portraitDir")) || DEFAULT_PORTRAIT_DIR;

const FP = () => foundry.applications?.apps?.FilePicker?.implementation ?? foundry.applications?.apps?.FilePicker ?? globalThis.FilePicker;
const decode = s => { try { return decodeURIComponent(s); } catch { return s; } };
const base = path => decode(String(path).split("/").pop() ?? "");
const stem = path => base(path).replace(/\.[^.]+$/, "").toLowerCase();

/** 폴더 안(하위 폴더 제외)의 이미지와 하위 폴더. 폴더가 없으면 빈 결과 */
export async function browse(dir) {
  try {
    const r = await FP().browse("data", dir);
    return { files: (r.files ?? []).filter(f => IMAGE_EXT.test(f.split("?")[0])), dirs: r.dirs ?? [] };
  } catch { return { files: [], dirs: [] }; }
}

/** 두 폴더의 같은 이름 이미지 쌍 [{token, portrait}] */
export function pairs(tokens, portraits) {
  const by = new Map(portraits.map(p => [stem(p), p]));
  return tokens.filter(t => by.has(stem(t))).map(t => ({ token: t, portrait: by.get(stem(t)) }));
}
const pick = (list, rng) => list[Math.floor(rng() * list.length)];

/**
 * 단계별 후보: ① 이 서비스의 하위 폴더 → ② 상위 폴더 → ③ 다른 서비스의 하위 폴더들.
 * 앞 단계에 '이름이 같은 토큰·초상화 쌍'이 없을 때만 다음 단계로 넘어갑니다.
 */
export async function imageLevels(type, tRoot = tokenRoot(), pRoot = portraitRoot()) {
  const mine = folderOf(type, TYPES[type]?.label);
  const [tTop, pTop] = await Promise.all([browse(tRoot), browse(pRoot)]);
  const name = d => base(d);
  const subOf = (top, dir) => top.dirs.find(d => name(d) === dir);
  const load = async (tDir, pDir) => {
    const [t, p] = await Promise.all([tDir ? browse(tDir) : { files: [] }, pDir ? browse(pDir) : { files: [] }]);
    return { tokens: t.files, portraits: p.files };
  };
  const levels = [await load(subOf(tTop, mine), subOf(pTop, mine)), { tokens: tTop.files, portraits: pTop.files }];
  const names = new Set([...tTop.dirs, ...pTop.dirs].map(name));
  for (const n of [...names].filter(n => n !== mine)) levels.push(await load(subOf(tTop, n), subOf(pTop, n)));
  return levels;
}

/** { token, portrait } 선택. 이미 다른 액터가 쓰는 이미지는 되도록 피합니다. */
export async function pickNpcImages(type, rng = Math.random, used = new Set()) {
  let levels;
  try { levels = await imageLevels(type); } catch (e) { console.warn(ID, "이미지 폴더 읽기 실패", e); return { token: FALLBACK, portrait: FALLBACK }; }
  for (const lv of levels) {
    const all = pairs(lv.tokens, lv.portraits);
    if (!all.length) continue;
    const fresh = all.filter(x => !used.has(x.token) && !used.has(x.portrait));
    return pick(fresh.length ? fresh : all, rng);
  }
  // 이름이 맞는 쌍이 어디에도 없으면, 같은 단계 순서대로 토큰·초상화를 따로 고릅니다.
  const first = key => levels.map(l => l[key]).find(l => l.length);
  const t = first("tokens"), p = first("portraits");
  return { token: t ? pick(t, rng) : p ? null : FALLBACK, portrait: p ? pick(p, rng) : t ? null : FALLBACK };
}

export function usedImages() {
  const s = new Set();
  for (const a of game.actors) { s.add(a.img); s.add(a.prototypeToken?.texture?.src); }
  return s;
}
