// 임의 NPC 생성 시 쓰는 이미지 폴더. 서비스 종류마다 하위 폴더가 있습니다. (새 서비스를 추가하면 여기에도 한 줄 추가하세요)
export const DEFAULT_TOKEN_DIR = "modules/pf2e-npc-services/assets/tokens";
export const DEFAULT_PORTRAIT_DIR = "modules/pf2e-npc-services/assets/portraits";
export const SERVICE_FOLDERS = {
  smith: "대장장이", blessing: "사제", uncurse: "사제", guild: "모험가조합", loan: "모험가조합", rental: "모험가조합",
  fortune: "점술가", harrow: "해로우점술가", mage: "마법사", adventurer: "모험가", merchant: "희귀물품상인", devotee: "교관", informant: "정보상"
};
export const folderOf = (type, label = "") => SERVICE_FOLDERS[type] ?? (String(label).replace(/\s*\(.*\)\s*$/, "").replace(/\s+/g, "") || String(type));
export const IMAGE_EXT = /\.(png|webp|jpe?g|svg|gif|avif)$/i;
