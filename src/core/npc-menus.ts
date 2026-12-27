// NPC 상호작용 메뉴 규칙 표 (2026-12-27 세계관 감사)
// 메뉴 조립은 actions.js + 각 시스템 모듈(provider)이 하지만, "누구에게
// 어떤 메뉴가 붙는가"의 게이트 규칙은 이 표가 단일 출처다. 새 메뉴를
// 추가할 때는 표에 행을 먼저 넣고 provider를 연결한다. 표에 없는
// 메뉴가 NPC에게 붙으면 감사에서 걸린다 (하네스 패리티·게이트 검사).
// 게임 미러: src/game/npc-menus.js. 설계: docs/npc-menus.md.

export interface MenuGate {
  id: string;
  label: string;        // 대표 라벨 (실제 라벨은 provider가 가격 등으로 채운다)
  jobs?: string[];      // 이 직업에게만
  roles?: string[];     // 이 역할에게만
  nameIncludes?: string[]; // 이름에 포함되면 허용 (마방 주인 등)
  ids?: string[];       // 특정 NPC id에게만
  where: "hub" | "wilderness" | "any";
  provider: string;     // 메뉴를 실제로 만드는 모듈/함수
  note: string;         // 세계관 근거
}

export const MENU_GATES: MenuGate[] = [
  { id: "station_horse", label: "🐎 말 구매·소유 운용", jobs: ["station_keeper"],
    nameIncludes: ["마방"], where: "hub", provider: "horse.stationHorseOptions",
    note: "말은 역참지기·마방 주인에게서만 산다. 역참 표지 상호작용도 같은 메뉴" },
  { id: "station_carriage", label: "🛒 역참 마차 타기", jobs: ["station_keeper"],
    nameIncludes: ["마방"], where: "hub",
    provider: "road-events.stationCarriageOptions",
    note: "마차는 역참지기/역참 표지에서만. 무림맹 제자 등 일반 NPC에게 붙으면 버그" },
  { id: "treat", label: "🌿 치료받기", jobs: ["pharmacist"], where: "hub",
    provider: "actions (시설 서비스)", note: "약방 주인만 치료한다" },
  { id: "sharpen", label: "⚒ 검 벼리기", jobs: ["smith"], where: "hub",
    provider: "actions (시설 서비스)", note: "대장장이만 벼린다" },
  { id: "gamble", label: "🎲 노름 한 판", jobs: ["gambling_host"], where: "hub",
    provider: "actions (시설 서비스)", note: "도박장 주인만 판을 연다" },
  { id: "info_trade", label: "🗞 정보 거래", jobs: ["informant"],
    where: "any", provider: "actions/systems.buyInfo",
    note: "정보상과 객잔 점소이(소문 귀)만 정보를 판다" },
  { id: "boat_fare", label: "⛵ 배편 타기", jobs: ["boatman"], where: "hub",
    provider: "river.portBoatmanMenuOptions", note: "나루터 뱃사공만 배편을 판다" },
  { id: "meal", label: "🍚 식사·술",
    jobs: ["innkeeper", "waiter", "restaurant_host", "tea_host", "gisaeng"],
    nameIncludes: ["점소이"], ids: ["innkeeper", "waiter"], where: "hub",
    provider: "actions.buyMeal", note: "객잔·주루·다루·기루에서만 식사·술을 판다" },
  { id: "inn_room", label: "🛏 객실 빌리기", jobs: ["innkeeper", "waiter"],
    nameIncludes: ["점소이"], ids: ["innkeeper"], where: "hub",
    provider: "actions (객실)", note: "객잔 주인·점소이만 방을 빌려준다" },
  { id: "shop", label: "🛒 물건 사고팔기", where: "any",
    provider: "economy.shopContextForNpc",
    note: "상점 주인 판정은 economy.shopKindForNpc (직업+이름 키워드). 무인·주민은 상점이 아니다" },
  { id: "duel", label: "⚔ 비무 신청", roles: ["martial", "sapa"], where: "any",
    provider: "actions.startDuel", note: "무인에게만 비무를 신청한다" },
  { id: "teach", label: "🙏 무공 전수 청하기", where: "hub",
    provider: "martial.teacherArtsHere",
    note: "지정 스승·전수 자격이 있는 NPC에게만 (martial 데이터)" },
  { id: "sect_join", label: "🏯 문파 입문·이탈", where: "hub",
    provider: "sects.sectMenuOptions", note: "본거지 접선 창구 NPC에게만" },
  { id: "sect_founding", label: "🏯 내 문파를 세운다 (개파 신고)",
    jobs: ["officer", "clerk", "innkeeper"], ids: ["innkeeper"], where: "hub",
    provider: "player-sect.playerSectFoundingOptions",
    note: "개파 신고는 관아 서리·관졸이나 객잔 주인(현판·소문 창구)에게만" },
  { id: "sect_recruit", label: "🏯 제자로 받는다", where: "hub",
    provider: "player-sect.playerSectRecruitOptions",
    note: "생업·소속 없는 자에게만 권유 메뉴가 뜬다" },
  { id: "gate_permit", label: "🚪 산문 출입 허락", jobs: ["guard"], where: "hub",
    provider: "sect-access.gateMenuOptions", note: "산문지기에게만 허락을 청한다" },
  { id: "magyo_rank", label: "⚔ 서열전·교내 의뢰", where: "hub",
    provider: "magyo.magyoMenuOptions", note: "마교 본산 감독·서열 상대에게만" },
  { id: "bounty_desk", label: "📜 현상금 확인·변제·자수",
    jobs: ["officer", "patrol", "ally_master", "beggar", "informant"],
    roles: ["beggar"], where: "hub", provider: "crime.crimeMenuOptions",
    note: "관아·순찰·무림맹 창구는 게시/변제/자수, 개방·정보상은 뒷거래만" },
  { id: "story", label: "★ 주이야기", jobs: ["story"], where: "hub",
    provider: "story.storyMenuOptions", note: "주이야기 인물 본인에게만" },
  { id: "road_event", label: "🐎 표행 호위·동승·통행료", where: "wilderness",
    provider: "road-events.roadEventMenuOptions",
    note: "길 위 사건 NPC(roadEventId)에게만" },
  { id: "roadside_inn", label: "🍚 길가 객잔 서비스", where: "wilderness",
    provider: "roadside-inn.roadsideMenuOptions",
    note: "길가 객잔 상주 NPC(roadsideInnId)에게만" },
  { id: "boat_crew", label: "⛵ 항해·수적 메뉴", where: "wilderness",
    provider: "river.boatMenuOptions", note: "승선 중 선원·수적에게만" },
  { id: "directions", label: "🧭 길 묻기", where: "hub",
    provider: "directions.askDirections",
    note: "거점 안 누구에게나 물을 수 있다 (정보상은 길값)" },
  { id: "talk", label: "말을 건다", where: "any", provider: "actions",
    note: "누구에게나 말을 건다" },
];

export const menuGateById = (id: string) =>
  MENU_GATES.find((g) => g.id === id) ?? null;

export interface MenuNpcInfo {
  id?: string; name?: string; job?: string | null; role?: string;
}
/**
 * 이 NPC에게 이 메뉴가 붙어도 되는가. jobs/roles/nameIncludes/ids 중
 * 하나라도 선언돼 있으면 그중 하나에 맞아야 한다. 아무것도 선언 안 된
 * 메뉴(상점·전수처럼 provider가 따로 판정)는 여기서 막지 않는다.
 */
export function menuAllowed(id: string, npc: MenuNpcInfo): boolean {
  const gate = menuGateById(id);
  if (!gate) return false;
  const checks: boolean[] = [];
  if (gate.jobs) checks.push(!!npc.job && gate.jobs.includes(npc.job));
  if (gate.roles) checks.push(!!npc.role && gate.roles.includes(npc.role));
  if (gate.nameIncludes)
    checks.push(gate.nameIncludes.some((w) => (npc.name || "").includes(w)));
  if (gate.ids) checks.push(!!npc.id && gate.ids.includes(npc.id));
  return !checks.length || checks.some(Boolean);
}
