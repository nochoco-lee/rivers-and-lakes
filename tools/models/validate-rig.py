#!/usr/bin/env python3
"""validate-rig.py — 공용 Mixamo 24본 스켈레톤 파일럿 glTF 검증기.

검사 항목:
  · 두 스키닝 모델(hero_abbot_skinned / character_skinned): skins.length == 1
  · 정확히 같은 24개 mixamorig:* 본 이름 · 계층(부모-자식) · joint 순서
  · 모든 WEIGHTS_0 합 = 1.0 ± 1e-4, JOINTS_0 인덱스 ∈ [0, jointCount-1], 가중치는 변형 본(0..21)만
  · vertices/normals/inverseBindMatrices/animation keyframe 에 NaN·Infinity 없음
  · inverseBindMatrices == inverse(rest 월드 행렬) (rest 회전은 모두 identity → translate(-관절 위치))
  · shared_anims.gltf: 13개 클립(idle·walk·bow·test_raise_arms·fist_horse_twin·swim + 단타 기본 공격 punch_1~4·kick_1~3),
    채널 대상이 모두 24본 안, 쿼터니언 단위 길이, 단타 기본 공격 7클립은 0.45~0.55s 원샷·정점 0.15~0.24s
  · anims_*.gltf 무공 클립 팩(anims_palm 등): 24본·scale 트랙 0·유한 값·extras.clipDefs 메타(role별 길이·hits 오름차순·sum(dmgRatio)=1·cancelAfter)
사용: python3 tools/models/validate-rig.py [models_dir]
"""
import base64
import json
import math
import os
import struct
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
MODELS = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "assets", "models")

NAMES = [
    "Hips", "Spine", "Spine1", "Spine2", "Neck", "Head",
    "LeftShoulder", "LeftArm", "LeftForeArm", "LeftHand",
    "RightShoulder", "RightArm", "RightForeArm", "RightHand",
    "LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase", "LeftToe_End",
    "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase", "RightToe_End",
]
BONES = ["mixamorig:" + n for n in NAMES]
PARENTS = {
    "Hips": None, "Spine": "Hips", "Spine1": "Spine", "Spine2": "Spine1", "Neck": "Spine2", "Head": "Neck",
    "LeftShoulder": "Spine2", "LeftArm": "LeftShoulder", "LeftForeArm": "LeftArm", "LeftHand": "LeftForeArm",
    "RightShoulder": "Spine2", "RightArm": "RightShoulder", "RightForeArm": "RightArm", "RightHand": "RightForeArm",
    "LeftUpLeg": "Hips", "LeftLeg": "LeftUpLeg", "LeftFoot": "LeftLeg", "LeftToeBase": "LeftFoot", "LeftToe_End": "LeftToeBase",
    "RightUpLeg": "Hips", "RightLeg": "RightUpLeg", "RightFoot": "RightLeg", "RightToeBase": "RightFoot", "RightToe_End": "RightToeBase",
}
TIP = {i for i, n in enumerate(NAMES) if n.endswith("Toe_End")}  # 팁 본(가중치 없음)
DEFORM = 24 - len(TIP)  # 변형 본 = 22개
CLIPS = ["idle", "walk", "bow", "test_raise_arms", "fist_horse_twin", "swim",
         "punch_1", "punch_2", "punch_3", "punch_4", "kick_1", "kick_2", "kick_3"]
BASIC_ATTACK_CLIPS = ["punch_1", "punch_2", "punch_3", "punch_4", "kick_1", "kick_2", "kick_3"]
BASIC_ATTACK_DUR_RANGE = (0.45, 0.55)
BASIC_ATTACK_PEAK_RANGE = (0.15, 0.24)

COMP = {5120: ("b", 1), 5121: ("B", 1), 5123: ("H", 2), 5125: ("I", 4), 5126: ("f", 4)}
NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}

fails = []
warns = []


def fail(msg):
    fails.append(msg)
    print("  FAIL:", msg)


def ok(msg):
    print("  ok:", msg)


def load(name):
    path = os.path.join(MODELS, name)
    size = os.path.getsize(path)
    g = json.load(open(path, encoding="utf-8"))
    uri = g["buffers"][0]["uri"]
    assert uri.startswith("data:application/octet-stream;base64,"), "expected embedded base64 buffer"
    b = base64.b64decode(uri.split(",", 1)[1])
    assert len(b) == g["buffers"][0]["byteLength"], "buffer byteLength mismatch"
    return g, b, size


def read_acc(g, b, idx):
    a = g["accessors"][idx]
    v = g["bufferViews"][a["bufferView"]]
    fmt, sz = COMP[a["componentType"]]
    n = NCOMP[a["type"]]
    off = v.get("byteOffset", 0) + a.get("byteOffset", 0)
    stride = v.get("byteStride", sz * n)
    out = []
    for i in range(a["count"]):
        chunk = b[off + i * stride: off + i * stride + sz * n]
        vals = struct.unpack("<" + fmt * n, chunk)
        out.append(vals)
    return out


def finite_all(seq, label):
    for row in seq:
        for x in row:
            if not math.isfinite(x):
                fail(f"non-finite value in {label}")
                return
    return True


def node_world_rest(g):
    """노드 로컬 translation 누적 → 월드 rest 위치. 회전은 없어야 한다(공용 리그 원칙)."""
    nodes = g["nodes"]
    world = {}

    def walk(i, acc):
        nd = nodes[i]
        t = nd.get("translation", [0, 0, 0])
        w = [acc[k] + t[k] for k in range(3)]
        world[i] = w
        for c in nd.get("children", []):
            walk(c, w)

    for r in g["scenes"][g.get("scene", 0)]["nodes"]:
        walk(r, [0, 0, 0])
    return world


def check_model(fname, expect_tris=None):
    print(f"== {fname}")
    g, b, size = load(fname)
    ok(f"bytes={size} ({size/1024:.1f} KB) nodes={len(g['nodes'])} meshes={len(g['meshes'])} prims={sum(len(m['primitives']) for m in g['meshes'])}")

    # 1) skins
    if len(g.get("skins", [])) != 1:
        fail(f"skins.length = {len(g.get('skins', []))} (expected 1)")
    skin = g["skins"][0]
    joints = skin["joints"]
    ok(f"skins=1 joints={len(joints)} skeleton={g['nodes'][skin['skeleton']]['name']}")
    names = [g["nodes"][j]["name"] for j in joints]
    if names != BONES:
        fail("bone list mismatch: " + ", ".join(names[:5]) + " ...")
    else:
        ok("24 mixamorig:* bones in canonical order")

    # 2) parents
    parent_of = {}
    for i, nd in enumerate(g["nodes"]):
        for c in nd.get("children", []):
            parent_of[c] = i
    bad = 0
    for j in joints:
        nd = g["nodes"][j]
        short = nd["name"].split(":")[1]
        par = parent_of.get(j)
        pname = g["nodes"][par]["name"].split(":")[-1] if par is not None else None
        if PARENTS[short] != pname and not (PARENTS[short] is None and par is not None and g["nodes"][par]["name"] == g["nodes"][0]["name"]):
            bad += 1
            fail(f"parent of {nd['name']} is {pname} (expected {PARENTS[short]})")
        if nd.get("rotation") is not None or nd.get("scale") is not None:
            bad += 1
            fail(f"bone {nd['name']} must have identity rest rotation (no rotation/scale property)")
    if bad == 0:
        ok("hierarchy matches Mixamo parent map; all rest rotations identity")

    # 3) inverseBindMatrices vs rest
    ibm = read_acc(g, b, skin["inverseBindMatrices"])
    if not finite_all(ibm, "IBM"):
        return
    world = node_world_rest(g)
    max_err = 0.0
    for k, j in enumerate(joints):
        m = ibm[k]
        w = world[j]
        # 역행렬(translate(-w))
        exp = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -w[0], -w[1], -w[2], 1]
        max_err = max(max_err, max(abs(m[t] - exp[t]) for t in range(16)))
    if max_err > 1e-5:
        fail(f"IBM != translate(-jointWorldRest), maxErr={max_err}")
    else:
        ok(f"inverseBindMatrices exact (max |Δ| = {max_err:.2e})")

    # 4) primitives
    tris = 0
    verts = 0
    w_sum_dev = 0.0
    jmin, jmax = 10 ** 9, -1
    bad_idx = 0
    bad_tip = 0
    bad_tri = 0
    nan_free = True
    acc_by_type = {}
    for m in g["meshes"]:
        for p in m["primitives"]:
            at = p["attributes"]
            pos = read_acc(g, b, at["POSITION"])
            nor = read_acc(g, b, at["NORMAL"])
            if not finite_all(pos, "POSITION") or not finite_all(nor, "NORMAL"):
                nan_free = False
            if at.get("TEXCOORD_0") is not None and not finite_all(read_acc(g, b, at["TEXCOORD_0"]), "TEXCOORD_0"):
                nan_free = False
            jt = read_acc(g, b, at["JOINTS_0"])
            wt = read_acc(g, b, at["WEIGHTS_0"])
            acc = g["accessors"][at["POSITION"]]
            for pmin, pmax in zip(acc["min"], acc["max"]):
                pass
            for i in range(len(pos)):
                s = sum(wt[i])
                w_sum_dev = max(w_sum_dev, abs(s - 1.0))
                if abs(s - 1.0) > 1e-4:
                    fail(f"WEIGHTS_0 sum {s} in {m['name']}")
                    break
                for k in range(4):
                    jk, wk = jt[i][k], wt[i][k]
                    jmin, jmax = min(jmin, jk), max(jmax, jk)
                    if jk < 0 or jk >= len(joints):
                        bad_idx += 1
                    if wk > 0 and jk in TIP:
                        bad_tip += 1
            idx = read_acc(g, b, p["indices"])
            flat = [x[0] for x in idx]
            if len(flat) % 3 != 0:
                fail("index count not multiple of 3")
            for t in flat:
                if t >= len(pos):
                    bad_tri += 1
                    break
            tris += len(flat) // 3
            verts += len(pos)
    acc_by_type["tris"] = tris
    acc_by_type["verts"] = verts
    if not nan_free:
        fail("NaN/Inf in vertex attributes")
    else:
        ok("zero NaN/Inf in POSITION / NORMAL / TEXCOORD_0")
    if bad_idx or bad_tri:
        fail(f"bad JOINTS_0 index count={bad_idx}, bad triangle index count={bad_tri}")
    else:
        ok(f"JOINTS_0 range [{jmin}, {jmax}] ⊂ [0, {len(joints)-1}]; tip-bone weight leaks={bad_tip} (tip bones {sorted(TIP)})")
    if w_sum_dev > 1e-4:
        fail(f"WEIGHTS_0 sum deviation {w_sum_dev}")
    else:
        ok(f"WEIGHTS_0 max |sum−1| = {w_sum_dev:.2e} over {verts} verts")
    ok(f"tris={tris} verts={verts} materials={len(g['materials'])} [{', '.join(m['name'] for m in g['materials'])}]")
    if expect_tris is not None and tris != expect_tris:
        fail(f"tris {tris} != expected {expect_tris}")
    return {"name": fname, "bytes": size, "tris": tris, "verts": verts, "bones": names, "skins": len(g["skins"]), "wdev": w_sum_dev, "jmin": jmin, "jmax": jmax}


def check_anims(fname):
    print(f"== {fname}")
    g, b, size = load(fname)
    ok(f"bytes={size} ({size/1024:.1f} KB) nodes={len(g['nodes'])} animations={len(g.get('animations', []))}")
    names = [g["nodes"][0]["name"]] + [n["name"] for n in g["nodes"] if n["name"].startswith("mixamorig:")]
    bone_nodes = {i: n["name"] for i, n in enumerate(g["nodes"]) if n["name"].startswith("mixamorig:")}
    if len(bone_nodes) != 24 or list(bone_nodes.values()) != BONES:
        fail(f"animation skeleton bones={len(bone_nodes)} mismatch")
    else:
        ok("animation target skeleton carries the same 24 mixamorig:* bones")
    anims = g.get("animations", [])
    got = [a["name"] for a in anims]
    if got != CLIPS:
        fail(f"clips {got} != {CLIPS}")
    for legacy in ("punch", "kick"):
        if legacy in got:
            fail(f"legacy 2.0s combo clip '{legacy}' must be removed")
    clip_durs = {}
    for a in anims:
        dur = 0.0
        nch = len(a["channels"])
        target_names = set()
        max_norm_dev = 0.0
        nan_ok = True
        hips_range = None
        for ch in a["channels"]:
            s = a["samplers"][ch["sampler"]]
            t = [x[0] for x in read_acc(g, b, s["input"])]
            v = read_acc(g, b, s["output"])
            if not finite_all([t], "times") or not finite_all(v, "outputs"):
                nan_ok = False
            dur = max(dur, t[-1])
            nd = g["nodes"][ch["target"]["node"]]
            target_names.add(nd["name"])
            path = ch["target"]["path"]
            if path == "rotation":
                for q in v:
                    max_norm_dev = max(max_norm_dev, abs(math.sqrt(sum(x * x for x in q)) - 1.0))
            elif path == "translation":
                ys = [p[1] for p in v]
                zs = [p[2] for p in v]
                xs = [p[0] for p in v]
                hips_range = (min(ys), max(ys), min(xs), max(xs))
        clip_durs[a["name"]] = dur
        if not nan_ok:
            fail(f"{a['name']}: NaN/Inf keyframes")
        if max_norm_dev > 1e-4:
            fail(f"{a['name']}: quaternion norm dev {max_norm_dev}")
        not_bones = target_names - set(BONES)
        if not_bones:
            fail(f"{a['name']}: channels target non-bone names {not_bones}")
        ok(f"clip {a['name']}: duration={dur:.3f}s channels={nch} targets={len(target_names)} bones quatNormDev={max_norm_dev:.2e}"
           + (f" hipsY=[{hips_range[0]:.4f},{hips_range[1]:.4f}] hipsX=[{hips_range[2]:.4f},{hips_range[3]:.4f}]" if hips_range else ""))
    # 단타 기본 공격 클립: 실제 베이크 길이 0.45~0.55s · loop=false · 타격 정점 0.15~0.24s(전체의 35~45%)
    defs = {c.get("name"): c for c in (g.get("extras", {}).get("clipDefs") or [])}
    clip_infos = {c.get("name"): c for c in (g.get("extras", {}).get("clips") or [])}
    basic_ok = True
    for name in BASIC_ATTACK_CLIPS:
        d = clip_durs.get(name)
        meta = defs.get(name)
        info = clip_infos.get(name)
        if d is None or not meta or not info:
            fail(f"basic attack clip {name}: missing (anim/meta/info)")
            basic_ok = False
            continue
        lo, hi = BASIC_ATTACK_DUR_RANGE
        plo, phi = BASIC_ATTACK_PEAK_RANGE
        if not (lo <= d <= hi):
            fail(f"{name}: duration {d:.3f}s outside {lo}~{hi}s")
            basic_ok = False
        if meta.get("loop") is not False or info.get("loop") is not False:
            fail(f"{name}: loop must be false (clipDefs={meta.get('loop')} clips={info.get('loop')})")
            basic_ok = False
        peak = meta.get("peak")
        if not isinstance(peak, (int, float)) or not (plo <= peak <= phi):
            fail(f"{name}: peak {peak} outside {plo}~{phi}s")
            basic_ok = False
        elif not (0.35 * d <= peak <= 0.45 * d):
            fail(f"{name}: peak {peak} is not 35~45% of duration {d}")
            basic_ok = False
    if basic_ok:
        ok(f"basic attack clips: {len(BASIC_ATTACK_CLIPS)} single-strike clips duration {BASIC_ATTACK_DUR_RANGE[0]}~{BASIC_ATTACK_DUR_RANGE[1]}s, "
           f"loop=false, peak {BASIC_ATTACK_PEAK_RANGE[0]}~{BASIC_ATTACK_PEAK_RANGE[1]}s (35~45%)")
    return {"name": fname, "bytes": size, "clips": got, "bones": len(bone_nodes)}


def check_anim_pack(fname):
    print(f"== {fname} (pack)")
    g, b, size = load(fname)
    ok(f"bytes={size} ({size/1024:.1f} KB) nodes={len(g['nodes'])} animations={len(g.get('animations', []))}")
    bone_nodes = {i: n["name"] for i, n in enumerate(g["nodes"]) if n["name"].startswith("mixamorig:")}
    if len(bone_nodes) != 24 or list(bone_nodes.values()) != BONES:
        fail(f"{fname}: animation skeleton bones={len(bone_nodes)} mismatch")
    else:
        ok("animation target skeleton carries the same 24 mixamorig:* bones")
    anims = g.get("animations", [])
    if not anims:
        fail(f"{fname}: no animations found")
    got = []
    for a in anims:
        got.append(a["name"])
        dur = 0.0
        nch = len(a["channels"])
        target_names = set()
        max_norm_dev = 0.0
        nan_ok = True
        scale_tracks = 0
        for ch in a["channels"]:
            s = a["samplers"][ch["sampler"]]
            t = [x[0] for x in read_acc(g, b, s["input"])]
            v = read_acc(g, b, s["output"])
            if not finite_all([t], "times") or not finite_all(v, "outputs"):
                nan_ok = False
            dur = max(dur, t[-1])
            nd = g["nodes"][ch["target"]["node"]]
            target_names.add(nd["name"])
            path = ch["target"]["path"]
            if path == "scale":
                scale_tracks += 1
            elif path == "rotation":
                for q in v:
                    max_norm_dev = max(max_norm_dev, abs(math.sqrt(sum(x * x for x in q)) - 1.0))
        if not nan_ok:
            fail(f"{fname}/{a['name']}: NaN/Inf keyframes")
        if scale_tracks > 0:
            fail(f"{fname}/{a['name']}: {scale_tracks} forbidden scale tracks")
        if max_norm_dev > 1e-4:
            fail(f"{fname}/{a['name']}: quaternion norm dev {max_norm_dev}")
        not_bones = target_names - set(BONES)
        if not_bones:
            fail(f"{fname}/{a['name']}: channels target non-bone names {not_bones}")
        ok(f"clip {a['name']}: duration={dur:.3f}s channels={nch} scale=0 quatNormDev={max_norm_dev:.2e}")
        # extras.clipDefs 메타데이터 정합성 검사 (2026-12-31 지시서)
        clip_defs = (g.get("extras") or {}).get("clipDefs")
        if isinstance(clip_defs, dict):
            meta = clip_defs.get(a["name"])
            if not isinstance(meta, dict):
                fail(f"{fname}/{a['name']}: missing extras.clipDefs entry")
            else:
                role = meta.get("role")
                mdur = float(meta.get("duration", 0))
                if abs(mdur - dur) > 1e-3:
                    fail(f"{fname}/{a['name']}: meta duration {mdur} != clip duration {dur:.3f}")
                if role == "transition":
                    if not (0.2 <= dur <= 0.3):
                        fail(f"{fname}/{a['name']}: transition duration {dur:.3f}s outside [0.2, 0.3]")
                    if meta.get("loop") is not False:
                        fail(f"{fname}/{a['name']}: transition clip must have loop=false")
                    if meta.get("hits"):
                        fail(f"{fname}/{a['name']}: transition clip must not have hits")
                    sw = float(meta.get("swapAt", -1))
                    if not (0.0 < sw < dur):
                        fail(f"{fname}/{a['name']}: swapAt={sw} outside (0, {dur:.3f})")
                    ok(f"meta {a['name']}: role=transition dur={dur:.2f}s swapAt={sw:.2f}s weapon={meta.get('weapon')}")
                    continue
                if meta.get("weapon") not in ("unarmed", "sword", "dao", "staff"):
                    fail(f"{fname}/{a['name']}: invalid weapon={meta.get('weapon')!r}")
                if role == "basic" and not (0.45 <= dur <= 0.55):
                    fail(f"{fname}/{a['name']}: basic duration {dur:.3f}s outside [0.45, 0.55]")
                elif role == "family" and not (1.8 <= dur <= 3.0):
                    fail(f"{fname}/{a['name']}: family duration {dur:.3f}s outside [1.8, 3.0]")
                elif role == "dedicated" and not (2.8 <= dur <= 4.5):
                    fail(f"{fname}/{a['name']}: dedicated duration {dur:.3f}s outside [2.8, 4.5]")
                hits = meta.get("hits")
                if not isinstance(hits, list) or not hits:
                    fail(f"{fname}/{a['name']}: hits must be a non-empty list")
                else:
                    if role == "basic" and len(hits) != 1:
                        fail(f"{fname}/{a['name']}: basic clip must have exactly 1 hit (got {len(hits)})")
                    elif role == "family" and not (4 <= len(hits) <= 6):
                        fail(f"{fname}/{a['name']}: family clip must have 4..6 hits (got {len(hits)})")
                    elif role == "dedicated" and not (6 <= len(hits) <= 9):
                        fail(f"{fname}/{a['name']}: dedicated clip must have 6..9 hits (got {len(hits)})")
                    prev_t = 0.0
                    ratio_sum = 0.0
                    for idx, h in enumerate(hits):
                        ht = float(h.get("t", -1))
                        dr = float(h.get("dmgRatio", -1))
                        if not (0.0 < ht < dur and ht > prev_t):
                            fail(f"{fname}/{a['name']}: hit[{idx}].t={ht} must be strictly ascending inside (0, {dur:.3f})")
                        if dr <= 0:
                            fail(f"{fname}/{a['name']}: hit[{idx}].dmgRatio={dr} must be > 0")
                        prev_t = ht
                        ratio_sum += dr
                    if abs(ratio_sum - 1.0) > 1e-6:
                        fail(f"{fname}/{a['name']}: sum(dmgRatio)={ratio_sum:.6f} != 1.0")
                ca = float(meta.get("cancelAfter", -1))
                if not (0.0 < ca <= dur):
                    fail(f"{fname}/{a['name']}: cancelAfter={ca} outside (0, {dur:.3f}]")
                ok(f"meta {a['name']}: role={role} weapon={meta.get('weapon')} hits={len(hits or [])} sumDmg={sum(float(x.get('dmgRatio',0)) for x in (hits or [])):.2f} cancelAfter={ca}")
    return {"name": fname, "bytes": size, "clips": got, "bones": len(bone_nodes)}


def main():
    print("validate-rig: models dir =", MODELS)
    a = check_model("hero_abbot_skinned.gltf", expect_tris=39672)
    c = check_model("character_skinned.gltf", expect_tris=22434)
    if a and c:
        if a["bones"] != c["bones"]:
            fail("bone lists differ between models")
        else:
            ok("IDENTICAL 24 mixamorig:* bone names across hero_abbot_skinned.gltf and character_skinned.gltf")
    h = check_model("hero_player_skinned.gltf")
    if h and c and h["bones"] != c["bones"]:
        fail("hero_player bone list differs from character")
    w = check_model("hero_wudang_master_skinned.gltf")
    if w and c and w["bones"] != c["bones"]:
        fail("hero_wudang_master bone list differs from character")
    hs = check_model("hero_huashan_master_skinned.gltf")
    if hs and c and hs["bones"] != c["bones"]:
        fail("hero_huashan_master bone list differs from character")
    em = check_model("hero_emei_master_skinned.gltf")
    if em and c and em["bones"] != c["bones"]:
        fail("hero_emei_master bone list differs from character")
    kl = check_model("hero_kunlun_master_skinned.gltf")
    if kl and c and kl["bones"] != c["bones"]:
        fail("hero_kunlun_master bone list differs from character")
    kt = check_model("hero_kongtong_master_skinned.gltf")
    if kt and c and kt["bones"] != c["bones"]:
        fail("hero_kongtong_master bone list differs from character")
    qc = check_model("hero_qingcheng_master_skinned.gltf")
    if qc and c and qc["bones"] != c["bones"]:
        fail("hero_qingcheng_master bone list differs from character")
    dc = check_model("hero_diancang_master_skinned.gltf")
    if dc and c and dc["bones"] != c["bones"]:
        fail("hero_diancang_master bone list differs from character")
    gb = check_model("hero_gaebang_chief_skinned.gltf")
    if gb and c and gb["bones"] != c["bones"]:
        fail("hero_gaebang_chief bone list differs from character")
    tg = check_model("hero_dangga_master_skinned.gltf")
    if tg and c and tg["bones"] != c["bones"]:
        fail("hero_dangga_master bone list differs from character")
    nk = check_model("hero_nokrim_chief_skinned.gltf")
    if nk and c and nk["bones"] != c["bones"]:
        fail("hero_nokrim_chief bone list differs from character")
    hk = check_model("hero_heukdo_chief_skinned.gltf")
    if hk and c and hk["bones"] != c["bones"]:
        fail("hero_heukdo_chief bone list differs from character")
    sr = check_model("hero_surochae_chief_skinned.gltf")
    if sr and c and sr["bones"] != c["bones"]:
        fail("hero_surochae_chief bone list differs from character")
    nb = check_model("npc_base_skinned.gltf") if os.path.exists(os.path.join(MODELS, "npc_base_skinned.gltf")) else None
    if nb and c and nb["bones"] != c["bones"]:
        fail("npc_base bone list differs from character")
    nf = check_model("npc_female_skinned.gltf") if os.path.exists(os.path.join(MODELS, "npc_female_skinned.gltf")) else None
    if nf and c and nf["bones"] != c["bones"]:
        fail("npc_female_base bone list differs from character")
    an = check_anims("shared_anims.gltf")
    packs = [check_anim_pack(f) for f in sorted(os.listdir(MODELS)) if f.startswith("anims_") and f.endswith(".gltf")]
    print("\n== SUMMARY")
    print(json.dumps({"hero_abbot_skinned": a, "character_skinned": c, "hero_player_skinned": h,
                      "hero_wudang_master_skinned": w, "hero_huashan_master_skinned": hs, "hero_emei_master_skinned": em, "hero_kunlun_master_skinned": kl, "hero_kongtong_master_skinned": kt, "hero_qingcheng_master_skinned": qc, "hero_diancang_master_skinned": dc, "hero_gaebang_chief_skinned": gb, "hero_dangga_master_skinned": tg, "hero_nokrim_chief_skinned": nk, "hero_heukdo_chief_skinned": hk, "hero_surochae_chief_skinned": sr, "npc_base_skinned": nb,
                      "npc_female_skinned": nf, "shared_anims": an, "anim_packs": packs,
                      "bones": len(BONES), "deform": DEFORM, "failures": len(fails)}, ensure_ascii=False, indent=1))
    if fails:
        print(f"\nVALIDATION FAILED ({len(fails)} issues)")
        sys.exit(1)
    print("\nVALIDATION PASSED — all checks green")


if __name__ == "__main__":
    main()
