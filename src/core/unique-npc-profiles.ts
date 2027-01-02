// unique-npc-profiles.ts — 고유 인물 9명 프로필 코어 미러 (원본: data/unique-npc-profiles.json)
// tools/embed-unique-npc-profiles.mjs가 생성한다. 직접 고치지 말고 데이터 파일을 고쳐 다시 생성하라.
export interface UniqueNpcProfile {
  id: string; name: string; epithet?: string; title: string;
  gender: "m" | "f"; age: number; origin: string;
  stats: { martial: number; innerQi: number; lightness: number; medicine: number; grit: number };
  personality: string; background: string;
  relations: Array<{ targetId: string; type: string; note: string }>;
}
export const UNIQUE_NPC_PROFILES: UniqueNpcProfile[] = [
  {
    "age": 58,
    "background": "약관에 교에 들어와 서열 사다리를 피로 오르고 마흔에 교주전을 이겨 자리에 앉았다. 교율을 제 손으로 고쳐 파벌 다툼을 서열전 하나로 묶었고, 정파가 교를 두려워하는 만큼 교도들도 그 침묵을 두려워한다. 천마전 앞에서는 누구에게도 먼저 말을 걸지 않는다.",
    "epithet": "천마(天魔)",
    "gender": "m",
    "id": "magyo_leader",
    "name": "천무극",
    "origin": "곤륜",
    "personality": "냉혹하고 계산이 빠름",
    "relations": [
      {
        "note": "한갑보의 충성을 값으로 사지 않고 서열로 묶어 둔다",
        "targetId": "magyo_hq_npc1",
        "type": "좌호법"
      },
      {
        "note": "동방두배의 야심을 알면서도 곁에 두어 서로를 견제하게 한다",
        "targetId": "magyo_rank_rightguardian",
        "type": "우호법"
      }
    ],
    "stats": {
      "grit": 96,
      "innerQi": 98,
      "lightness": 88,
      "martial": 97,
      "medicine": 34
    },
    "title": "천마신교 교주"
  },
  {
    "age": 23,
    "background": "청운표국 표두 설무극의 딸로, 열셋에 아버지가 맹주령을 빼돌렸다는 누명을 쓰는 광경을 봤다. 무림맹 전령으로 강호를 돌며 그날 표행의 흔적을 모으고 있고, 청운패를 공개적으로 되찾아 집안 이름을 씻는 일에만 매달린다. 부탁할 때도 빚을 지우는 법이 없어 표국 사람들 사이에서 신용이 두텁다.",
    "gender": "f",
    "id": "story_seol_yeonhwa",
    "name": "설연화",
    "origin": "개봉",
    "personality": "곧고 집요함",
    "relations": [
      {
        "note": "구무진만이 그날 밤을 봤다고 믿으면서도 그 입을 온전히 믿지는 못한다",
        "targetId": "story_gu_mujin",
        "type": "표행 생존자"
      },
      {
        "note": "적소천의 행적이 패의 행방과 겹친다는 심증을 놓지 않는다",
        "targetId": "story_jeok_socheon",
        "type": "추적 상대"
      }
    ],
    "stats": {
      "grit": 84,
      "innerQi": 58,
      "lightness": 71,
      "martial": 62,
      "medicine": 30
    },
    "title": "무림맹 전령 · 청운표국 표두의 딸"
  },
  {
    "age": 41,
    "background": "청운표국 표사로 일하다 습격에서 혼자 살아남았고, 그 뒤로 하오문에 붙어 정보 장사로 연명한다. 동생을 빼내는 데 진 빚이 목까지 차올라 패의 행방까지 팔 궁리를 하지만, 죽은 동료들 이름 앞에서는 농담이 끊긴다. 낙양 개방 골목에서 술값과 정보값을 같은 장부에 적는다.",
    "gender": "m",
    "id": "story_gu_mujin",
    "name": "구무진",
    "origin": "낙양",
    "personality": "능청맞고 셈이 빠름",
    "relations": [
      {
        "note": "설연화를 보면 빚쟁이보다 먼저 그날 밤 얼굴들이 떠올라 말을 아낀다",
        "targetId": "story_seol_yeonhwa",
        "type": "옛 표두의 딸"
      },
      {
        "note": "적소천이 내미는 값을 재면서도 그 뒤에 교가 있다는 걸 안다",
        "targetId": "story_jeok_socheon",
        "type": "거래 상대"
      }
    ],
    "stats": {
      "grit": 57,
      "innerQi": 39,
      "lightness": 66,
      "martial": 44,
      "medicine": 22
    },
    "title": "하오문 정보상 · 그날 표행의 생존자"
  },
  {
    "age": 34,
    "background": "교에서 서열 십위권까지 올랐으나 하극상에 져 자리를 잃고 중원으로 밀려났다. 개봉 홍등가에 몸을 숨긴 채 청운패를 교에 바쳐 서열을 되찾을 기회만 노리며, 정파끼리 서로를 의심하게 만드는 일을 제일 값싼 칼로 여긴다. 퉁소를 불 때는 곡조가 늘 중간에서 끊긴다.",
    "epithet": "혈소(血簫)",
    "gender": "m",
    "id": "story_jeok_socheon",
    "name": "적소천",
    "origin": "곤륜",
    "personality": "조용하고 독함",
    "relations": [
      {
        "note": "천무극 앞에 다시 서는 날만을 셈하며 중원의 겨울을 난다",
        "targetId": "magyo_leader",
        "type": "교주"
      },
      {
        "note": "설연화의 집요함이 패를 끌어낼 미끼가 된다고 본다",
        "targetId": "story_seol_yeonhwa",
        "type": "이용 상대"
      }
    ],
    "stats": {
      "grit": 88,
      "innerQi": 74,
      "lightness": 80,
      "martial": 78,
      "medicine": 18
    },
    "title": "천마신교 잠입자 · 서열에서 밀려난 자"
  },
  {
    "age": 67,
    "background": "성도 약재 골목 끝에서 독과 약을 같은 저울에 다는 노인으로, 해독제 값을 부르는 법이 없어 소문이 흉하다. 젊어서 사천 당문과 독 대결을 벌이다 한쪽 눈을 잃었고, 그 뒤로 제자는 값을 치르고 독을 다루는 법부터 배워야 한다고 못 박았다. 뜰에 심은 약초마다 이름표 대신 해독법을 적어 둔다.",
    "epithet": "독왕(毒王)",
    "gender": "m",
    "id": "poison_master_npc",
    "name": "구양독",
    "origin": "성도",
    "personality": "괴팍하고 정확함",
    "relations": [
      {
        "note": "황보담란의 서점에서 독서와 약서를 함께 사들이며 값을 깎지 않는다",
        "targetId": "cd_bookseller",
        "type": "약재 거래"
      }
    ],
    "stats": {
      "grit": 73,
      "innerQi": 79,
      "lightness": 55,
      "martial": 82,
      "medicine": 96
    },
    "title": "사파 스승 · 독공 고수"
  },
  {
    "age": 39,
    "background": "소주 운하 가에서 잎사귀 떨어지는 소리로 비수를 던지는 여인으로, 청부 일을 받되 약속한 자리와 시각은 어긴 적이 없다. 신용 없는 자에게는 비수 한 자루도 팔지 않으며, 제자에게는 손보다 먼저 눈을 단련시킨다. 비단 소매 안에 비수를 몇 자루 숨겼는지는 아무도 세지 못했다.",
    "epithet": "비수객(匕首客)",
    "gender": "f",
    "id": "dart_master_npc",
    "name": "유엽",
    "origin": "소주",
    "personality": "차분하고 신용을 중시함",
    "relations": [
      {
        "note": "염표상과는 서로의 영역을 건드리지 않는 암묵의 선을 지킨다",
        "targetId": "sz_officer",
        "type": "묵인"
      }
    ],
    "stats": {
      "grit": 69,
      "innerQi": 72,
      "lightness": 91,
      "martial": 80,
      "medicine": 26
    },
    "title": "사파 스승 · 암기 고수"
  },
  {
    "age": 52,
    "background": "흑도 뒷골목에서 조직의 우두머리가 아니라 이름값으로 서는 사내로, 제자를 조직원으로 부리지 않는다는 원칙을 평생 지켰다. 세 번의 칼부림에서 살아남은 흉터가 목에 남아 있고, 신용을 어긴 자는 두 번 다시 문턱을 넘지 못한다. 뒷골목 분쟁은 대개 그 탁자 앞에서 끝난다.",
    "epithet": "흑도 거두(黑道巨頭)",
    "gender": "m",
    "id": "black_master_npc",
    "name": "마삼도",
    "origin": "낙양",
    "personality": "묵직하고 의리를 따짐",
    "relations": [
      {
        "note": "윤복열의 객잔에서 술을 마실 때는 조직 이야기는 입에 올리지 않는다",
        "targetId": "heukdo_innkeeper",
        "type": "뒷골목 이웃"
      }
    ],
    "stats": {
      "grit": 90,
      "innerQi": 76,
      "lightness": 63,
      "martial": 84,
      "medicine": 20
    },
    "title": "사파 스승 · 흑도 고수"
  },
  {
    "age": 47,
    "background": "장강 물길에서 자라 수로채 두목 자리에 오른 사내로, 강 위에서는 그 이름이 통행증이라는 말을 스스로 증명하며 산다. 배를 털 때도 목숨은 건드리지 않는다는 채규를 세웠고, 제자에게는 칼보다 먼저 물살과 여울을 읽는 법을 가르친다. 술자리에서는 뱃노래 한 소절로 분위기를 잡는다.",
    "epithet": "수적 두목(水賊頭目)",
    "gender": "m",
    "id": "river_master_npc",
    "name": "강표",
    "origin": "무한",
    "personality": "호탕하고 물길을 읽음",
    "relations": [
      {
        "note": "선우매진의 객잔에 외상 장부가 가장 두껍게 쌓인 손님이다",
        "targetId": "surochae_innkeeper",
        "type": "나루 이웃"
      }
    ],
    "stats": {
      "grit": 86,
      "innerQi": 70,
      "lightness": 74,
      "martial": 81,
      "medicine": 24
    },
    "title": "사파 스승 · 수로채 두목"
  },
  {
    "age": 61,
    "background": "객잔 마을 한쪽에 머물며 이름도 문파도 밝히지 않는 노인으로, 가르침은 있으나 공짜는 아니라는 말만 남긴다. 젊은 시절 어느 문파의 검을 들었는지는 아무도 모르지만, 검을 쥐는 손 모양만 보고도 고수들은 말을 아낀다. 비 오는 날이면 처마 밑에서 하루 종일 빗소리를 듣는다.",
    "gender": "m",
    "id": "sapa_master_npc",
    "name": "무명객",
    "origin": "객잔 마을",
    "personality": "말수가 적고 값을 매김",
    "relations": [
      {
        "note": "초표하와는 방값 셈을 월말마다 조용히 맞추는 사이",
        "targetId": "innkeeper",
        "type": "장기 투숙객"
      }
    ],
    "stats": {
      "grit": 82,
      "innerQi": 85,
      "lightness": 79,
      "martial": 88,
      "medicine": 41
    },
    "title": "사파 스승 · 이름 없는 고수"
  }
];
export const uniqueNpcProfile = (id: string): UniqueNpcProfile | null =>
  UNIQUE_NPC_PROFILES.find((p) => p.id === id) ?? null;
export const uniqueDisplayName = (id: string): string => {
  const p = uniqueNpcProfile(id);
  if (!p) return id;
  const epi = p.epithet ? p.epithet.replace(/\(.+\)$/, "") : "";
  return epi && !p.name.includes(epi) ? epi + " " + p.name : p.name;
};
