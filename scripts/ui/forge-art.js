// 대장간 그림: 황금 모루와 망치(기본 1종 + 이스터에그 6종). 모두 SVG로 직접 그렸습니다.
// 망치는 머리가 위, 자루가 아래인 세로 그림(viewBox 100x130)이며 연출 쪽에서 눕혀서 씁니다.
// 모든 머리는 x 10~90 폭이고 머리 중심이 y≈26이라 어떤 망치든 같은 위치에서 아이템에 닿습니다.

export const HAMMER_NAMES = ["대장장이 망치", "룬 쌍두 망치", "무한의 문장 망치", "매듭 부리 망치", "날개 달린 드워프 망치", "톱니 독수리 망치", "용머리 망치"];

const DEFS = `<defs>
<linearGradient id="fa-st" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#eef2f6"/><stop offset=".45" stop-color="#9aa5b3"/><stop offset="1" stop-color="#4a525e"/></linearGradient>
<linearGradient id="fa-sd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8e99a8"/><stop offset="1" stop-color="#363d48"/></linearGradient>
<linearGradient id="fa-gd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff0b0"/><stop offset=".5" stop-color="#e0a93c"/><stop offset="1" stop-color="#8a5a14"/></linearGradient>
<linearGradient id="fa-wd" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9a6a46"/><stop offset=".5" stop-color="#6a4328"/><stop offset="1" stop-color="#3a2216"/></linearGradient>
<linearGradient id="fa-lr" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#a45a44"/><stop offset=".5" stop-color="#7a3a2c"/><stop offset="1" stop-color="#4a2018"/></linearGradient>
<pattern id="fa-dia" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0 4 L4 0 L8 4 L4 8Z" fill="none" stroke="#2b313a" stroke-width="1"/></pattern>
<pattern id="fa-scl" width="8" height="6" patternUnits="userSpaceOnUse"><path d="M0 6 Q4 -1 8 6" fill="none" stroke="#1f6f78" stroke-width="1.2"/></pattern>
</defs>`;
const OUT = `stroke="#232830" stroke-width="1.6" stroke-linejoin="round"`;
const G = `fill="url(#fa-gd)" ${OUT}`, S = `fill="url(#fa-st)" ${OUT}`, SD = `fill="url(#fa-sd)" ${OUT}`, W = `fill="url(#fa-wd)" ${OUT}`, L = `fill="url(#fa-lr)" ${OUT}`;
const pommel = `<path d="M38 118 H62 L58 130 H42Z" ${SD}/>`;
const band = y => `<rect x="41" y="${y}" width="18" height="6" rx="2" ${G}/>`;

const ART = [
  // 0 기본: 강철 머리에 금 장식, 나무 자루
  `<rect x="44" y="46" width="12" height="74" rx="3" ${W}/>${band(56)}${band(108)}${pommel}
   <rect x="10" y="4" width="80" height="44" rx="5" ${S}/><rect x="10" y="4" width="14" height="44" rx="4" ${SD}/><rect x="76" y="4" width="14" height="44" rx="4" ${SD}/>
   <path d="M26 10 H74 M26 42 H74" stroke="url(#fa-gd)" stroke-width="2.4" fill="none"/><path d="M30 20 H70" stroke="#fff" stroke-opacity=".35" stroke-width="2"/>`,
  // 1 룬 쌍두: 양쪽 마름모 무늬 머리, 가운데 주황 X 룬
  `<rect x="44" y="48" width="12" height="66" rx="3" ${W}/><rect x="36" y="46" width="28" height="8" rx="3" ${G}/>${pommel}
   <rect x="10" y="6" width="22" height="42" rx="6" ${SD}/><rect x="10" y="6" width="22" height="42" rx="6" fill="url(#fa-dia)"/><rect x="68" y="6" width="22" height="42" rx="6" ${SD}/><rect x="68" y="6" width="22" height="42" rx="6" fill="url(#fa-dia)"/>
   <rect x="30" y="2" width="40" height="46" rx="3" ${S}/><path d="M38 12 L62 40 M62 12 L38 40" stroke="#f2a43a" stroke-width="5" stroke-linecap="round"/><path d="M38 12 L62 40 M62 12 L38 40" stroke="#ffe0a0" stroke-width="1.5" stroke-linecap="round"/>`,
  // 2 무한 문장: 사각 머리, 금 테두리와 무한 기호, 가죽 감은 자루
  `<rect x="43" y="48" width="14" height="70" rx="3" ${L}/><path d="M43 58 L57 64 M43 70 L57 76 M43 82 L57 88 M43 94 L57 100 M43 106 L57 112" stroke="#2a120e" stroke-width="2.2"/>${pommel}
   <rect x="34" y="44" width="32" height="8" rx="2" ${SD}/><rect x="10" y="2" width="80" height="44" rx="4" ${S}/><rect x="18" y="8" width="64" height="32" rx="2" fill="#6f7b8a" stroke="url(#fa-gd)" stroke-width="2.2"/>
   <path d="M33 24 C33 12 46 12 50 24 C54 36 67 36 67 24 C67 12 54 12 50 24 C46 36 33 36 33 24Z" fill="none" stroke="#ffcf5a" stroke-width="3.2"/>
   <g fill="url(#fa-gd)" stroke="#232830" stroke-width=".8"><circle cx="15" cy="7" r="2.6"/><circle cx="85" cy="7" r="2.6"/><circle cx="15" cy="41" r="2.6"/><circle cx="85" cy="41" r="2.6"/></g>`,
  // 3 매듭 부리: 매듭 조각 머리와 오른쪽 부리
  `<rect x="44" y="52" width="12" height="62" rx="3" ${L}/><rect x="36" y="112" width="28" height="16" rx="2" ${SD}/><rect x="36" y="46" width="28" height="8" rx="2" ${G}/>
   <path d="M10 6 H62 L94 18 V30 L62 42 V48 H10Z" ${S}/><path d="M62 6 L94 18 V30 L62 42Z" fill="#fff" fill-opacity=".14"/>
   <path d="M18 14 L40 38 M40 14 L18 38 M24 10 H46 L54 24 L46 40 H24 L16 24Z" fill="none" stroke="#7fe0ee" stroke-width="2.2" stroke-linejoin="round"/>
   <path d="M18 8 H20 M18 46 H20" stroke="#ffe7a8" stroke-width="2"/>`,
  // 4 날개 달린 드워프: 금 날개와 얼굴, 양쪽 원통 머리
  `<rect x="44" y="50" width="12" height="66" rx="3" ${SD}/>${[58, 70, 82, 94, 106].map((y, i) => `<rect x="41" y="${y}" width="18" height="7" rx="2" ${i % 2 ? SD : G}/>`).join("")}<path d="M38 116 H62 L50 130Z" ${G}/>
   <rect x="8" y="12" width="26" height="36" rx="7" ${SD}/><rect x="66" y="12" width="26" height="36" rx="7" ${SD}/><path d="M14 18 V42 M20 18 V42 M26 18 V42 M74 18 V42 M80 18 V42 M86 18 V42" stroke="#2b313a" stroke-width="2"/>
   <rect x="32" y="12" width="36" height="36" rx="3" ${G}/>
   <path d="M50 14 L30 2 L8 4 L22 10 L6 14 L24 16 L12 22 L32 22Z M50 14 L70 2 L92 4 L78 10 L94 14 L76 16 L88 22 L68 22Z" ${G}/>
   <circle cx="50" cy="26" r="10" ${S}/><path d="M43 29 Q50 46 57 29 Z" fill="#b8742c" stroke="#232830" stroke-width="1"/><circle cx="46" cy="24" r="1.6" fill="#232830"/><circle cx="54" cy="24" r="1.6" fill="#232830"/>`,
  // 5 톱니 독수리: 톱니, 금 날개, 청록 비늘 판, 에메랄드
  `<rect x="44" y="48" width="12" height="62" rx="3" ${SD}/><path d="M44 66 L56 72 L44 78 L56 84 L44 90 L56 96" fill="none" stroke="url(#fa-gd)" stroke-width="3"/><rect x="40" y="46" width="20" height="6" rx="2" ${G}/>
   <path d="M38 110 H62 L66 124 L58 118 L50 130 L42 118 L34 124Z" ${G}/>
   <circle cx="50" cy="12" r="12" fill="none" stroke="url(#fa-gd)" stroke-width="6" stroke-dasharray="4.2 3.3"/><circle cx="50" cy="12" r="8" fill="#2c323b"/>
   <rect x="10" y="14" width="80" height="34" rx="4" ${S}/><rect x="24" y="26" width="52" height="20" rx="2" fill="#2a8c96" stroke="#232830" stroke-width="1.2"/><rect x="24" y="26" width="52" height="20" fill="url(#fa-scl)"/>
   <path d="M50 22 L30 12 L8 16 L22 20 L10 26 L28 28 L34 36Z M50 22 L70 12 L92 16 L78 20 L90 26 L72 28 L66 36Z" ${G}/>
   <path d="M50 24 L58 36 L50 48 L42 36Z" fill="#2fd58f" stroke="url(#fa-gd)" stroke-width="2"/><path d="M50 27 L54 36 L50 42" fill="none" stroke="#c9ffe6" stroke-width="1.2"/>`,
  // 6 용머리: 금 용머리 머리, 강철 가시, 붉은 가죽 자루
  `<rect x="43" y="50" width="14" height="64" rx="3" ${L}/><path d="M43 58 L57 66 M43 70 L57 78 M43 82 L57 90 M43 94 L57 102" stroke="#e8b84a" stroke-width="2"/><path d="M57 58 L43 66 M57 70 L43 78 M57 82 L43 90 M57 94 L43 102" stroke="#2a120e" stroke-width="1.2"/>
   <rect x="38" y="46" width="24" height="10" rx="3" ${G}/><rect x="38" y="108" width="24" height="10" rx="3" ${G}/><path d="M42 118 H58 L50 130Z" ${SD}/>
   <path d="M66 14 L99 22 L66 32Z" ${S}/>
   <path d="M10 14 Q14 4 32 4 H64 Q70 10 70 20 L70 34 Q66 46 46 48 H20 Q10 44 10 30Z" ${G}/>
   <path d="M44 10 Q52 14 50 22 M56 10 Q64 14 62 24 M46 28 Q54 32 52 40 M58 28 Q66 32 64 40" fill="none" stroke="#7a4e12" stroke-width="1.6"/>
   <rect x="14" y="12" width="20" height="28" rx="2" fill="#1d3a4c" stroke="#232830" stroke-width="1.2"/><path d="M19 30 Q24 16 30 24 Q24 34 19 30Z" fill="none" stroke="#8fe4f0" stroke-width="1.6"/>
   <circle cx="42" cy="16" r="3" fill="#e8402c" stroke="#232830" stroke-width=".8"/><path d="M26 46 L30 40 L34 46 M38 46 L42 40 L46 46 M50 46 L54 40 L58 46" fill="#fff" stroke="#232830" stroke-width=".8"/>`
];

export const hammerSvg = (kind = 0) => `<svg class="npcs-hammer-art" viewBox="0 0 100 130" aria-hidden="true">${DEFS}${ART[kind] ?? ART[0]}</svg>`;

/** 황금 모루(제공된 모루 그림을 바탕으로: 왼쪽 뿔, 받침 블록, 잘록한 몸통, 불꽃 문양이 있는 받침) */
export const anvilSvg = () => `<svg class="npcs-anvil" viewBox="0 -10 300 160" aria-hidden="true">
<defs>
<linearGradient id="an-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff2b8"/><stop offset=".48" stop-color="#e2b04a"/><stop offset=".5" stop-color="#f6d77c"/><stop offset="1" stop-color="#8d6216"/></linearGradient>
<linearGradient id="an-l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff6cc"/><stop offset="1" stop-color="#c9922c"/></linearGradient>
<linearGradient id="an-d" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a87820"/><stop offset="1" stop-color="#5b3c0c"/></linearGradient>
<radialGradient id="an-f" cx=".5" cy=".85" r=".8"><stop offset="0" stop-color="#fff3c0"/><stop offset=".5" stop-color="#ff9a3c"/><stop offset="1" stop-color="#c2410c"/></radialGradient>
</defs>
<path class="line" d="M28 128 H300 L292 131 H52Z" fill="url(#an-l)" opacity=".85"/>
<path d="M10 30 Q34 14 92 14 V46 Q50 42 10 30Z" fill="url(#an-g)" stroke="#3b2808" stroke-width="1.6" stroke-linejoin="round"/>
<path d="M18 28 Q44 18 92 18" fill="none" stroke="#fff6cc" stroke-opacity=".8" stroke-width="1.6"/>
<rect x="92" y="10" width="22" height="38" rx="2" fill="url(#an-l)" stroke="#3b2808" stroke-width="1.6"/>
<path d="M97 14 V44" stroke="#fff" stroke-opacity=".5" stroke-width="1.4"/>
<path d="M114 14 H292 Q292 30 268 38 Q236 48 232 76 L258 102 H146 L172 76 Q168 48 136 38 Q114 30 114 14Z" fill="url(#an-g)" stroke="#3b2808" stroke-width="1.8" stroke-linejoin="round"/>
<g fill="#fff" opacity=".16"><path d="M202 40 L114 14 L146 14Z"/><path d="M202 40 L186 102 L148 102Z"/></g><g fill="#000" opacity=".14"><path d="M202 40 L292 14 L248 14Z"/><path d="M202 40 L220 102 L258 102Z"/></g>
<path class="top" d="M114 14 H292" stroke="#fff7d0" stroke-width="2.2" fill="none"/>
<path d="M112 104 H292 V124 H112Z" fill="url(#an-d)" stroke="#3b2808" stroke-width="1.8" stroke-linejoin="round"/>
<path d="M112 104 H174 V124 H112Z M230 104 H292 V124 H230Z" fill="url(#an-g)" stroke="#3b2808" stroke-width="1.6" stroke-linejoin="round"/>
<path d="M178 124 V112 Q178 104 202 104 Q226 104 226 112 V124Z" fill="#241a0a" stroke="#3b2808" stroke-width="1.4"/>
<path class="flame" d="M202 108 C195 115 191 119 195 123 C199 126 205 126 209 123 C213 119 209 113 202 108Z" fill="url(#an-f)"/>
<path class="flame2" d="M202 115 C199 118 198 120 200 122 C202 123 204 123 205 121 C206 119 204 117 202 115Z" fill="#fff3c0"/>
<g class="sparkle" fill="#ffe7a8"><path d="M24 4 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2z"/><path class="s2" d="M284 56 l1.6 4 4 1.6 -4 1.6 -1.6 4 -1.6 -4 -4 -1.6 4 -1.6z"/><path class="s3" d="M262 -4 l1.4 3.4 3.4 1.4 -3.4 1.4 -1.4 3.4 -1.4 -3.4 -3.4 -1.4 3.4 -1.4z"/></g>
<g stroke="#ffe7a8" stroke-width="2" stroke-linecap="round" opacity=".85"><path d="M82 8 L74 -2"/><path d="M92 4 L92 -8"/><path d="M102 6 L110 -4"/></g>
</svg>`;
