#!/usr/bin/env python3
"""
Extract real CMU mocap keyframe poses and 3D stick-figure reference data for the 24c Move Library Pilot
(B1, B2, B3, H1, H2, H3).

Usage:
  python tools/mocap/extract_pilot_moves.py --mocap-dir <path-to-asf-amc> --out-json <out.json>

NOTE: Raw ASF/AMC data is read strictly via --mocap-dir and NEVER copied into the repo.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import sys
from typing import Dict, List, Tuple

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mocap_retarget as mr


# Each move has 4 real CMU mocap keyframes: (pose_key, move_id, label, subj, clip, frame_idx, ref_yaw_frame)
PILOT_POSE_SPECS: List[Tuple[str, str, str, str, str, int, int]] = [
    # B1: 上步双手过头劈 (80_71 chop + 135_02 step lunge)
    ("B1_step_raise",  "B1", "蓄力·上步举戟", "80",  "71", 712, 700),
    ("B1_overhead",    "B1", "顶点·过头反弓", "80",  "71", 720, 700),
    ("B1_burst",       "B1", "发力·立弧下砸", "80",  "71", 729, 700),
    ("B1_follow",      "B1", "随势·沉步劈底", "80",  "71", 748, 700),

    # B2: 齐颈横扫 (124_07 baseball swing — hip leads shoulder, level horizontal arc)
    ("B2_coil",        "B2", "蓄力·拧胯背戟", "124", "07", 306, 290),
    ("B2_hip_lead",    "B2", "发力·蹬步甩胯", "124", "07", 326, 290),
    ("B2_sweep",       "B2", "爆发·齐颈平扫", "124", "07", 336, 290),
    ("B2_follow",      "B2", "随势·过肩回拉", "124", "07", 352, 290),

    # B3: 弓步直刺 (135_02 karate bow-stance lunge punch)
    ("B3_ready",       "B3", "起势·收戟沉胯", "135", "02", 704, 704),
    ("B3_coil",        "B3", "蓄力·蹬后踏步", "135", "02", 722, 704),
    ("B3_thrust",      "B3", "发力·弓步直刺", "135", "02", 746, 704),
    ("B3_retract",     "B3", "回枪·疾抽收势", "135", "02", 772, 704),

    # H1: 进步斜劈 (02_08 swordplay diagonal cut)
    ("H1_windup",      "H1", "蓄力·上步拧腰", "02",  "08", 792, 780),
    ("H1_burst",       "H1", "发力·斜劈斩落", "02",  "08", 818, 780),
    ("H1_follow",      "H1", "随势·左手反拉", "02",  "08", 836, 780),
    ("H1_recover",     "H1", "收势·归架稳身", "02",  "08", 856, 780),

    # H2: 上架接挑开 (76_04 defensive guard + 02_07 high block & upward deflect)
    ("H2_guard",       "H2", "起势·低伏防守", "76",  "04", 351, 340),
    ("H2_catch",       "H2", "上架·屈膝吃劲", "02",  "07",  95,  80),
    ("H2_deflect",     "H2", "挑开·蹬腿拧推", "02",  "07", 1463, 1440),
    ("H2_settle",      "H2", "收势·稳住架势", "02",  "07", 1495, 1440),

    # H3: 侧闪反撩 (76_03 avoid attacker + 02_09 rising upward slash)
    ("H3_evade",       "H3", "侧闪·跨步出线", "76",  "03", 480, 450),
    ("H3_low_coil",    "H3", "蓄力·沉肩压刃", "02",  "09", 482, 460),
    ("H3_rising",      "H3", "发力·回身上撩", "02",  "09", 504, 460),
    ("H3_follow",      "H3", "随势·撩顶收刀", "02",  "09", 528, 460),
]


def load_clip_safe(mocap_dir: str, subj: str, clip: str):
    asf = os.path.join(mocap_dir, f"{subj}.asf")
    amc = os.path.join(mocap_dir, f"{subj}_{clip}.amc")
    skel = mr.parse_asf(asf)
    raw = [fr for fr in mr.parse_amc(amc) if "rhand" in fr and "lfoot" in fr and "rfoot" in fr]
    fks = [mr.solve_fk(skel, fr) for fr in raw]
    return skel, fks


def main() -> None:
    ap = argparse.ArgumentParser(description="Extract 24c pilot mocap poses & stick-figure specs")
    ap.add_argument("--mocap-dir", required=True)
    ap.add_argument("--out-json", required=True)
    args = ap.parse_args()

    cache = {}
    out: Dict[str, Dict] = {"edges": mr.OVERLAY_EDGES, "poses": {}}

    for key, move_id, label, subj, clip, fidx, ref_f in PILOT_POSE_SPECS:
        ck = f"{subj}_{clip}"
        if ck not in cache:
            cache[ck] = load_clip_safe(args.mocap_dir, subj, clip)
        _, fks = cache[ck]
        fidx = max(0, min(len(fks) - 1, fidx))
        ref_f = max(0, min(len(fks) - 1, ref_f))
        ref_yaw = mr.estimate_facing_yaw(fks[ref_f])
        stand_y = float(np.median([fk.pos_start["root"][1] for fk in fks[: min(30, len(fks))]]))
        floor_y = float(np.percentile([min(fk.pos_end["lfoot"][1], fk.pos_end["rfoot"][1]) for fk in fks[: min(40, len(fks))]], 15))
        fk = fks[fidx]
        pose = mr.retarget_frame_to_rig(fk, ref_yaw, standing_hip_y=stand_y, floor_y=floor_y)
        P_rig, _ = mr.eval_hero_fk(pose)
        cmu_joints = mr.build_cmu_target_joints(fk, ref_yaw, P_rig["hips"])
        out["poses"][key] = {
            "key": key,
            "moveId": move_id,
            "label": label,
            "clip": ck,
            "frame": fidx,
            "pose": pose,
            "cmuJointsLocal": cmu_joints,
        }
        r = pose["rot"]
        print(
            f"{key:15s} ({ck} f={fidx:4d}) "
            f"hips={r['hips']} chest={r['chest']} armR={r['armR']} foreR={r['foreR'][0]:.2f} armL={r['armL']}"
        )

    os.makedirs(os.path.dirname(os.path.abspath(args.out_json)), exist_ok=True)
    with open(args.out_json, "w", encoding="utf-8") as f:
        json.dump(out, f, indent=2, ensure_ascii=False)
    print(f"Wrote {args.out_json} ({len(out['poses'])} poses)")


if __name__ == "__main__":
    main()
