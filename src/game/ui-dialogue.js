// ui-dialogue.js — UI 키트 2단계 NPC 대화창 머리말 순수 헬퍼 (DOM 비의존, 노드 테스트 대상)
//  · npcPortraitGlyph : 이름표에서 초상 인장 글자 하나
//  · dispositionLabel / dispositionTone : 호감도(-100..100) → 친밀도 배지 문구·톤
//  · dialogueQuoteOf  : showMenu 제목(`${이름}: “${대사}”`)에서 대사 따옴표 부분 추출
/** 이름표에서 인장 글자 하나 — 한글/영문/숫자 첫 글자. 없으면 "俠". */
export function npcPortraitGlyph(name) {
  const m = String(name ?? "").match(/[가-힣A-Za-z0-9]/);
  return m ? m[0] : "俠";
}
/** 호감도 → 배지 문구. 숫자가 아니면 빈 문자열(배지 자체를 숨긴다). */
export function dispositionLabel(d) {
  if (typeof d !== "number" || !Number.isFinite(d)) return "";
  if (d >= 60) return "친밀";
  if (d >= 15) return "호감";
  if (d >= -15) return "낯섦";
  if (d >= -40) return "서먹";
  return "경계";
}
/** 호감도 배지 톤: liked(옥빛) | neutral(금빛) | wary(붉은빛). 숫자가 아니면 빈 문자열. */
export function dispositionTone(d) {
  if (typeof d !== "number" || !Number.isFinite(d)) return "";
  if (d >= 15) return "liked";
  if (d <= -15) return "wary";
  return "neutral";
}
/** 제목에서 대사 따옴표(“…”) 부분만 꺼낸다. 없으면 원문 그대로(빈 문자열은 빈 문자열). */
export function dialogueQuoteOf(title) {
  const s = String(title ?? "");
  const i = s.indexOf("“"), j = s.lastIndexOf("”");
  if (i >= 0 && j > i) return s.slice(i, j + 1);
  return s;
}
/** 프로필 이름표(npcf-profiles.js profileTitleLine 미러) — 보호 파일 actions.js 를 건드리지 않으려 ui 쪽에 둔다. */
function profileCallLine(p) {
  if (!p) return "";
  const base = `${p.name} (${p.title})`;
  return p.epithet ? `${base} · ${p.epithet}` : base;
}
/** 야외 길가 부지(민가·객잔) 거주 NPC 의 대화창 부제 — 인근 거점명("낙양") 대신 부지 라벨.
 *  상주 NPC 는 roadsideInnId(공통)·cottageSiteId(민가)에 부지 id(`roadside_cottage_…`/
 *  `roadside_inn_…`)를 들고 있다. 일반 거점 NPC 는 빈 문자열(기존 도시명 부제 유지). */
export function roadsidePlaceLabel(npc) {
  if (!npc) return "";
  const id = String(npc.cottageSiteId || npc.roadsideInnId || "");
  if (npc.cottageSiteId || id.startsWith("roadside_cottage_")) return "길가 민가";
  if (id.startsWith("roadside_inn_")) return "길가 객잔";
  return "";
}
/**
 * 메뉴 제목(`${이름}${성장표 · …}: “${대사}”`)이 NPC 대화인지 판별해 머리말 데이터로 나눈다.
 * npcs: S.npcs · info.locationName: 지금 거점 이름 · callNameOf: 선택(이름표 계산 함수, 기본은 profileCallLine/name).
 * 대화가 아니면(여러 줄 정보 카드 · 상점/설명 메뉴) null.
 */
export function matchNpcDialogueTitle(title, npcs, info = {}, callNameOf = null) {
  const s = String(title ?? "");
  if (!s || s.includes("\n")) return null;
  const m = s.match(/^(.+?): (“[\s\S]*”)$/);
  if (!m) return null;
  const namePart = m[1], quote = m[2];
  for (const n of npcs || []) {
    if (!n || n.active === false || n.dead) continue;
    const call = callNameOf ? callNameOf(n) : (n.profile ? profileCallLine(n.profile) : n.name);
    if (!call) continue;
    if (namePart !== call && !namePart.startsWith(call + " · ")) continue;
    const growth = namePart === call ? "" : namePart.slice(call.length).replace(/^ · /, "");
    const role = (n.profile && n.profile.title) || (n.roleTitle && n.roleTitle !== n.name ? n.roleTitle : "");
    // 야외 민가·객잔 거주 NPC 는 가까운 거점명("낙양") 대신 부지 라벨을 부제로 쓴다 (2027-01-02)
    const place = roadsidePlaceLabel(n) || info.locationName || "";
    return {
      npc: n, name: call,
      role: role && !String(call).includes(role) ? role : "",
      growth, quote,
      disposition: typeof n.disposition === "number" && Number.isFinite(n.disposition) ? n.disposition : null,
      sub: [place, growth].filter(Boolean).join(" · "),
    };
  }
  return null;
}
