// NPC 상호작용 메뉴 규칙 (2026-12-27 세계관 감사, 27번 데이터화)
// 메뉴 게이트 정의(라벨·직업/역할 조건·provider·세계관 근거)는
// data/npc-menus.json이 단일 출처다. 여기서는 형식 검증과 게이트 판정
// 순수 규칙만 둔다 (economy.ts가 items.json을 다루는 방식과 같다).
// 메뉴 조립·실행은 actions.js + 각 시스템 모듈(provider)이 한다.
// 새 메뉴를 추가할 때는 JSON에 행을 먼저 넣고 provider를 연결한다.
// 게임 미러: src/game/npc-menus.js. 설계: docs/npc-menus.md.

export interface MenuGate {
  id: string;
  label: string;
  jobs?: string[];
  roles?: string[];
  nameIncludes?: string[];
  ids?: string[];
  where: "hub" | "wilderness" | "any";
  provider: string;
  note: string;
}

export const MENU_WHERE = ["hub", "wilderness", "any"] as const;

/** data/npc-menus.json 검증. */
export function validateNpcMenus(data: unknown): string[] {
  const errors: string[] = [];
  const d = data as { schemaVersion?: number; gates?: MenuGate[] };
  if (!d || d.schemaVersion !== 1)
    errors.push("npc-menus schemaVersion이 1이 아니다");
  if (!Array.isArray(d?.gates)) return [...errors, "gates가 배열이 아니다"];
  if (d.gates.length < 10)
    errors.push(`메뉴 게이트가 ${d.gates.length}행뿐이다 (최소 10행)`);
  const seen = new Set<string>();
  for (const g of d.gates) {
    const at = `gate[${g?.id ?? "?"}]`;
    if (!g.id || !g.label || !g.provider || !g.note) {
      errors.push(`${at}: id/label/provider/note 누락`); continue;
    }
    if (seen.has(g.id)) errors.push(`${at}: id 중복`);
    seen.add(g.id);
    if (!MENU_WHERE.includes(g.where))
      errors.push(`${at}: 모르는 where "${g.where}"`);
    for (const key of ["jobs", "roles", "nameIncludes", "ids"] as const) {
      const v = g[key];
      if (v !== undefined &&
          (!Array.isArray(v) || !v.length || v.some((x) => typeof x !== "string" || !x)))
        errors.push(`${at}: ${key}가 비어 있거나 문자열 배열이 아니다`);
    }
  }
  for (const id of ["station_carriage", "station_horse", "treat", "duel",
                    "sect_founding", "talk"])
    if (!seen.has(id)) errors.push(`핵심 게이트 ${id} 없음`);
  return errors;
}

export const menuGateById = (id: string, gates: MenuGate[]) =>
  gates.find((g) => g.id === id) ?? null;

export interface MenuNpcInfo {
  id?: string; name?: string; job?: string | null; role?: string;
  /** 원래 직함(인물 레이어 적용 뒤에도 이름 키워드 게이트 호환). */
  roleTitle?: string | null; title?: string | null;
}
/**
 * 이 NPC에게 이 메뉴가 붙어도 되는가. jobs/roles/nameIncludes/ids 중
 * 하나라도 선언돼 있으면 그중 하나에 맞아야 한다. 아무것도 선언 안 된
 * 메뉴(상점·전수처럼 provider가 따로 판정)는 여기서 막지 않는다.
 */
export function menuAllowed(id: string, npc: MenuNpcInfo,
  gates: MenuGate[]): boolean {
  const gate = menuGateById(id, gates);
  if (!gate) return false;
  const checks: boolean[] = [];
  if (gate.jobs) checks.push(!!npc.job && gate.jobs.includes(npc.job));
  if (gate.roles) checks.push(!!npc.role && gate.roles.includes(npc.role));
  if (gate.nameIncludes)
    checks.push(gate.nameIncludes.some((w) =>
      (`${npc.name || ""} ${npc.roleTitle || npc.title || ""}`).includes(w)));
  if (gate.ids) checks.push(!!npc.id && gate.ids.includes(npc.id));
  return !checks.length || checks.some(Boolean);
}
