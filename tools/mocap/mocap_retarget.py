#!/usr/bin/env python3
"""
CMU ASF/AMC Motion Capture Parser, Timing Analyzer & Voxel-Rig Retargeter.

Usage:
  python tools/mocap/mocap_retarget.py --mocap-dir <path-to-asf-amc> --analyze --out-json timings.json
  python tools/mocap/mocap_retarget.py --mocap-dir <path-to-asf-amc> --emit-ts src/present/act/fightPoses.ts
  python tools/mocap/mocap_retarget.py --mocap-dir <path-to-asf-amc> --render-sticks <out-dir>

NOTE: Raw CMU ASF/AMC files are read strictly via --mocap-dir and NEVER copied into the repo.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import re
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

import numpy as np
from PIL import Image, ImageDraw

# CMU ASF length unit: 1.0 / 0.45 inches = 0.0564444 m
CMU_TO_METERS = (1.0 / 0.45) * 0.0254
CMU_FPS = 120.0


def rx_mat(rad: float) -> np.ndarray:
    c, s = math.cos(rad), math.sin(rad)
    return np.array([[1.0, 0.0, 0.0], [0.0, c, -s], [0.0, s, c]], dtype=np.float64)


def ry_mat(rad: float) -> np.ndarray:
    c, s = math.cos(rad), math.sin(rad)
    return np.array([[c, 0.0, s], [0.0, 1.0, 0.0], [-s, 0.0, c]], dtype=np.float64)


def rz_mat(rad: float) -> np.ndarray:
    c, s = math.cos(rad), math.sin(rad)
    return np.array([[c, -s, 0.0], [s, c, 0.0], [0.0, 0.0, 1.0]], dtype=np.float64)


def rot_xyz_extrinsic(rx: float, ry: float, rz: float) -> np.ndarray:
    """R = Rz(rz) @ Ry(ry) @ Rx(rx) (CMU ASF/AMC standard)."""
    return rz_mat(rz) @ ry_mat(ry) @ rx_mat(rx)


def mat_to_three_euler_xyz(R: np.ndarray) -> Tuple[float, float, float]:
    """
    Decompose 3x3 rotation matrix R into Three.js default intrinsic 'XYZ' Euler angles:
      R = Rx(x) @ Ry(y) @ Rz(z)
    Matches THREE.Euler.setFromRotationMatrix(..., 'XYZ').
    """
    m11, m12, m13 = R[0, 0], R[0, 1], R[0, 2]
    m21, m22, m23 = R[1, 0], R[1, 1], R[1, 2]
    m31, m32, m33 = R[2, 0], R[2, 1], R[2, 2]
    y = math.asin(max(-1.0, min(1.0, m13)))
    if abs(m13) < 0.9999999:
        x = math.atan2(-m23, m33)
        z = math.atan2(-m12, m11)
    else:
        x = math.atan2(m32, m22)
        z = 0.0
    return (x, y, z)


def normalize(v: np.ndarray, fallback: Optional[np.ndarray] = None) -> np.ndarray:
    n = float(np.linalg.norm(v))
    if n < 1e-8:
        if fallback is not None:
            return fallback.copy()
        return np.array([0.0, 1.0, 0.0], dtype=np.float64)
    return v / n


@dataclass
class AsfBone:
    name: str
    direction: np.ndarray
    length: float
    axis_deg: Tuple[float, float, float]
    dof: List[str] = field(default_factory=list)
    parent: Optional[str] = None
    children: List[str] = field(default_factory=list)
    C: np.ndarray = field(default_factory=lambda: np.eye(3))
    Cinv: np.ndarray = field(default_factory=lambda: np.eye(3))


@dataclass
class AsfSkeleton:
    bones: Dict[str, AsfBone]
    order: List[str]  # topological order starting from 'root'
    length_scale: float = 0.45


def parse_asf(path: str) -> AsfSkeleton:
    with open(path, "r", encoding="utf-8", errors="ignore") as f:
        lines = [ln.strip() for ln in f]

    bones: Dict[str, AsfBone] = {
        "root": AsfBone(
            name="root",
            direction=np.array([0.0, 0.0, 0.0]),
            length=0.0,
            axis_deg=(0.0, 0.0, 0.0),
            dof=["tx", "ty", "tz", "rx", "ry", "rz"],
        )
    }
    length_scale = 0.45
    section = ""
    i = 0
    while i < len(lines):
        ln = lines[i]
        if not ln or ln.startswith("#"):
            i += 1
            continue
        if ln.startswith(":"):
            section = ln.split()[0].lower()
            i += 1
            continue
        if section == ":units":
            parts = ln.split()
            if len(parts) >= 2 and parts[0] == "length":
                length_scale = float(parts[1])
            i += 1
        elif section == ":bonedata":
            if ln == "begin":
                name = ""
                direction = np.array([0.0, 1.0, 0.0])
                length = 0.0
                axis_deg = (0.0, 0.0, 0.0)
                dof: List[str] = []
                i += 1
                while i < len(lines) and lines[i] != "end":
                    p = lines[i].split()
                    if not p:
                        i += 1
                        continue
                    k = p[0].lower()
                    if k == "name":
                        name = p[1]
                    elif k == "direction":
                        direction = np.array([float(p[1]), float(p[2]), float(p[3])], dtype=np.float64)
                    elif k == "length":
                        length = float(p[1])
                    elif k == "axis":
                        axis_deg = (float(p[1]), float(p[2]), float(p[3]))
                    elif k == "dof":
                        dof = [d.lower() for d in p[1:]]
                    i += 1
                C = rot_xyz_extrinsic(
                    math.radians(axis_deg[0]),
                    math.radians(axis_deg[1]),
                    math.radians(axis_deg[2]),
                )
                bones[name] = AsfBone(
                    name=name,
                    direction=normalize(direction),
                    length=length,
                    axis_deg=axis_deg,
                    dof=dof,
                    C=C,
                    Cinv=C.T,
                )
            i += 1
        elif section == ":hierarchy":
            if ln in ("begin", "end"):
                i += 1
                continue
            parts = ln.split()
            par = parts[0]
            for ch in parts[1:]:
                if par in bones and ch in bones:
                    bones[par].children.append(ch)
                    bones[ch].parent = par
            i += 1
        else:
            i += 1

    # Topological traversal from root
    order: List[str] = []
    stack = ["root"]
    while stack:
        cur = stack.pop(0)
        order.append(cur)
        stack.extend(bones[cur].children)
    return AsfSkeleton(bones=bones, order=order, length_scale=length_scale)


def parse_amc(path: str) -> List[Dict[str, List[float]]]:
    frames: List[Dict[str, List[float]]] = []
    cur: Optional[Dict[str, List[float]]] = None
    with open(path, "r", encoding="utf-8", errors="ignore") as f:
        for raw in f:
            ln = raw.strip()
            if not ln or ln.startswith("#") or ln.startswith(":"):
                continue
            if re.fullmatch(r"\d+", ln):
                if cur is not None:
                    frames.append(cur)
                cur = {}
            elif cur is not None:
                parts = ln.split()
                cur[parts[0]] = [float(x) for x in parts[1:]]
    if cur is not None:
        frames.append(cur)
    return frames


@dataclass
class FrameFK:
    pos_start: Dict[str, np.ndarray]  # meters
    pos_end: Dict[str, np.ndarray]    # meters
    rot_global: Dict[str, np.ndarray] # 3x3 world rotation


def solve_fk(skel: AsfSkeleton, frame: Dict[str, List[float]]) -> FrameFK:
    scale_m = (1.0 / skel.length_scale) * 0.0254
    pos_start: Dict[str, np.ndarray] = {}
    pos_end: Dict[str, np.ndarray] = {}
    rot_global: Dict[str, np.ndarray] = {}

    rv = frame.get("root", [0.0] * 6)
    root_p = np.array([rv[0], rv[1], rv[2]], dtype=np.float64) * scale_m
    root_r = rot_xyz_extrinsic(math.radians(rv[3]), math.radians(rv[4]), math.radians(rv[5]))
    pos_start["root"] = root_p
    pos_end["root"] = root_p
    rot_global["root"] = root_r

    for name in skel.order[1:]:
        b = skel.bones[name]
        par = b.parent or "root"
        p0 = pos_end[par]
        vals = frame.get(name, [])
        M = np.eye(3, dtype=np.float64)
        for dof_name, deg in zip(b.dof, vals):
            rad = math.radians(deg)
            if dof_name == "rx":
                M = rx_mat(rad) @ M
            elif dof_name == "ry":
                M = ry_mat(rad) @ M
            elif dof_name == "rz":
                M = rz_mat(rad) @ M
        L = b.C @ M @ b.Cinv
        R = rot_global[par] @ L
        p1 = p0 + R @ (b.direction * (b.length * scale_m))
        pos_start[name] = p0
        pos_end[name] = p1
        rot_global[name] = R

    return FrameFK(pos_start=pos_start, pos_end=pos_end, rot_global=rot_global)


def estimate_facing_yaw(fk: FrameFK) -> float:
    """Heading yaw (rad around +Y, where 0 faces +Z) from pelvis left-to-right vector."""
    l_hip = fk.pos_end.get("lhipjoint", fk.pos_start["root"])
    r_hip = fk.pos_end.get("rhipjoint", fk.pos_start["root"])
    left_vec = l_hip - r_hip
    # Forward = left × up = (left.z, 0, -left.x) ? Wait:
    # In right-handed Y-up: +X = left, +Y = up, +Z = forward => (+X) x (+Y) = +Z!
    # Wait: (1,0,0) x (0,1,0) = (0,0,1) = +Z!
    fwd = np.cross(left_vec, np.array([0.0, 1.0, 0.0]))
    if np.linalg.norm(fwd) < 1e-6:
        return 0.0
    return math.atan2(float(fwd[0]), float(fwd[2]))


def solve_arm_local_euler(
    v_upper: np.ndarray,
    v_fore: np.ndarray,
    side_sign: float,
) -> Tuple[Tuple[float, float, float], Tuple[float, float, float]]:
    """
    Solve exact (arm, fore) Three.js XYZ Euler angles for our I-pose rig (arms hang down -Y,
    elbows flex forward around local X with fore.rx <= 0).
    v_upper, v_fore are unit vectors in chest-local frame.
    """
    u = normalize(v_upper, np.array([0.0, -1.0, 0.0]))
    f = normalize(v_fore, u)
    cos_b = max(-1.0, min(1.0, float(np.dot(u, f))))
    bend = math.acos(cos_b)
    # Build bend plane normal: f_perp = component of f orthogonal to u
    f_perp = f - cos_b * u
    if float(np.linalg.norm(f_perp)) < 0.05:
        # Nearly straight arm: choose anatomical forward-outward bend direction
        ref = np.array([0.15 * side_sign, 0.0, 1.0], dtype=np.float64)
        f_perp = ref - float(np.dot(ref, u)) * u
        if float(np.linalg.norm(f_perp)) < 1e-5:
            ref = np.array([side_sign, 0.0, 0.0], dtype=np.float64)
            f_perp = ref - float(np.dot(ref, u)) * u
    z_axis = normalize(f_perp)
    y_axis = -u  # bone rest points along -Y
    x_axis = normalize(np.cross(y_axis, z_axis))
    z_axis = normalize(np.cross(x_axis, y_axis))
    R_arm = np.column_stack([x_axis, y_axis, z_axis])
    arm_eul = mat_to_three_euler_xyz(R_arm)
    fore_eul = (-bend, 0.0, 0.0)
    return arm_eul, fore_eul


def solve_leg_local_euler(
    v_thigh: np.ndarray,
    v_shin: np.ndarray,
    side_sign: float,
) -> Tuple[Tuple[float, float, float], Tuple[float, float, float]]:
    """
    Solve exact (leg, shin) Three.js XYZ Euler angles for our I-pose rig (legs hang down -Y,
    knees flex BACKWARD around local X with shin.rx >= 0).
    """
    t = normalize(v_thigh, np.array([0.0, -1.0, 0.0]))
    s = normalize(v_shin, t)
    cos_b = max(-1.0, min(1.0, float(np.dot(t, s))))
    bend = math.acos(cos_b)
    # Knee bends backward: Rx(+bend)@(0,-1,0) = (0, -cos(bend), -sin(bend)) => -z_axis points along s_perp!
    s_perp = s - cos_b * t
    if float(np.linalg.norm(s_perp)) < 0.05:
        ref = np.array([0.0, 0.0, -1.0], dtype=np.float64)
        s_perp = ref - float(np.dot(ref, t)) * t
        if float(np.linalg.norm(s_perp)) < 1e-5:
            ref = np.array([side_sign, 0.0, 0.0], dtype=np.float64)
            s_perp = ref - float(np.dot(ref, t)) * t
    z_axis = -normalize(s_perp)
    y_axis = -t
    x_axis = normalize(np.cross(y_axis, z_axis))
    z_axis = normalize(np.cross(x_axis, y_axis))
    R_leg = np.column_stack([x_axis, y_axis, z_axis])
    leg_eul = mat_to_three_euler_xyz(R_leg)
    shin_eul = (bend, 0.0, 0.0)
    return leg_eul, shin_eul


def scale_euler(e: Tuple[float, float, float], k: float, max_abs: float = 3.05) -> List[float]:
    return [
        round(max(-max_abs, min(max_abs, v * k)), 4)
        for v in e
    ]


def scale_rot_mat(R: np.ndarray, k: float, max_angle: float = 2.60) -> np.ndarray:
    """Scale a 3x3 rotation matrix around its Rodrigues axis-angle by factor k (zero Euler distortion!)."""
    tr = max(-1.0, min(1.0, (float(np.trace(R)) - 1.0) * 0.5))
    ang = math.acos(tr)
    if ang < 1e-5:
        return R.copy()
    axis = np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]], dtype=np.float64)
    axis = normalize(axis)
    new_ang = min(max_angle, ang * k)
    K = np.array([
        [0.0, -axis[2], axis[1]],
        [axis[2], 0.0, -axis[0]],
        [-axis[1], axis[0], 0.0],
    ], dtype=np.float64)
    return np.eye(3) + math.sin(new_ang) * K + (1.0 - math.cos(new_ang)) * (K @ K)


def retarget_frame_to_rig(
    fk: FrameFK,
    ref_yaw: float,
    exaggerate: float = 1.20,
    standing_hip_y: float = 0.92,
) -> Dict:
    """
    Retarget a solved CMU FrameFK into our 22-bone CinePoseInput dict.
    - Strips ref_yaw so the clip faces +Z in actor local space.
    - Handles T-pose (CMU) -> I-pose (our voxel rig) via exact geometric limb solving.
    - Exaggerates torso/spine/hips/legs via Rodrigues axis-angle scaling (+20%) while keeping
      exact 3D arm limb vectors (preventing Euler-wrap fold-in on overhead poses!).
    """
    R_align = ry_mat(-ref_yaw)

    def aligned_R(bone: str) -> np.ndarray:
        return R_align @ fk.rot_global[bone]

    def aligned_p(d: Dict[str, np.ndarray], bone: str) -> np.ndarray:
        return R_align @ d[bone]

    R_root = aligned_R("root")
    R_upper = aligned_R("upperback")
    R_thorax = aligned_R("thorax")
    R_neck = aligned_R("upperneck")
    R_head = aligned_R("head")

    # Torso chain (CMU rest is +Y up, identical to our rig) — exaggerate via exact axis-angle!
    hips_eul = mat_to_three_euler_xyz(scale_rot_mat(R_root, exaggerate, 1.55))
    spine_eul = mat_to_three_euler_xyz(scale_rot_mat(R_root.T @ R_upper, exaggerate, 1.15))
    chest_eul = mat_to_three_euler_xyz(scale_rot_mat(R_upper.T @ R_thorax, exaggerate, 1.00))
    neck_eul = mat_to_three_euler_xyz(scale_rot_mat(R_thorax.T @ R_neck, exaggerate, 0.75))
    head_eul = mat_to_three_euler_xyz(scale_rot_mat(R_neck.T @ R_head, exaggerate, 0.85))

    # Arms: solve in thorax (chest) local space from actual joint vectors (eliminates T-pose offset!)
    # Keep exact 3D vectors (ex_arm=1.0) so overhead raises never over-fold into the skull/hat!
    R_chest_inv = R_thorax.T
    v_armL = R_chest_inv @ (aligned_p(fk.pos_end, "lhumerus") - aligned_p(fk.pos_start, "lhumerus"))
    v_foreL = R_chest_inv @ (aligned_p(fk.pos_end, "lradius") - aligned_p(fk.pos_start, "lradius"))
    armL_eul, foreL_eul = solve_arm_local_euler(v_armL, v_foreL, +1.0)

    v_armR = R_chest_inv @ (aligned_p(fk.pos_end, "rhumerus") - aligned_p(fk.pos_start, "rhumerus"))
    v_foreR = R_chest_inv @ (aligned_p(fk.pos_end, "rradius") - aligned_p(fk.pos_start, "rradius"))
    armR_eul, foreR_eul = solve_arm_local_euler(v_armR, v_foreR, -1.0)

    shL_eul = (0.0, 0.0, 0.0)
    shR_eul = (0.0, 0.0, 0.0)

    # Legs: solve in root (hips) local space
    R_hips_inv = R_root.T
    v_legL = R_hips_inv @ (aligned_p(fk.pos_end, "lfemur") - aligned_p(fk.pos_start, "lfemur"))
    v_shinL = R_hips_inv @ (aligned_p(fk.pos_end, "ltibia") - aligned_p(fk.pos_start, "ltibia"))
    legL_eul, shinL_eul = solve_leg_local_euler(v_legL, v_shinL, +1.0)

    v_legR = R_hips_inv @ (aligned_p(fk.pos_end, "rfemur") - aligned_p(fk.pos_start, "rfemur"))
    v_shinR = R_hips_inv @ (aligned_p(fk.pos_end, "rtibia") - aligned_p(fk.pos_start, "rtibia"))
    legR_eul, shinR_eul = solve_leg_local_euler(v_legR, v_shinR, -1.0)

    def foot_pitch(thigh_e, shin_e, foot_bone: str) -> Tuple[float, float, float]:
        R_leg = rx_mat(thigh_e[0]) @ ry_mat(thigh_e[1]) @ rz_mat(thigh_e[2])
        R_sh = R_leg @ rx_mat(shin_e[0])
        v_ft_world = aligned_p(fk.pos_end, foot_bone) - aligned_p(fk.pos_start, foot_bone)
        v_ft_loc = normalize((R_root @ R_sh).T @ v_ft_world, np.array([0.0, 0.0, 1.0]))
        pitch = math.atan2(-float(v_ft_loc[1]), max(1e-4, float(v_ft_loc[2])))
        return (max(-0.9, min(0.9, pitch)), 0.0, 0.0)

    footL_eul = foot_pitch(legL_eul, shinL_eul, "lfoot")
    footR_eul = foot_pitch(legR_eul, shinR_eul, "rfoot")

    min_foot_y = min(
        float(fk.pos_end["lfoot"][1]),
        float(fk.pos_end["rfoot"][1]),
        float(fk.pos_end["ltoes"][1]),
        float(fk.pos_end["rtoes"][1]),
    )
    hip_h_cmu = float(fk.pos_start["root"][1]) - min(0.0, min_foot_y)
    rig_scale = 0.77 / max(0.5, standing_hip_y)
    hip_y_off = (hip_h_cmu - standing_hip_y) * rig_scale
    air_lift = max(0.0, min_foot_y - 0.08) * rig_scale

    ex_leg = 1.0 + (exaggerate - 1.0) * 0.85

    def r3(e: Tuple[float, float, float]) -> List[float]:
        return [round(float(v), 4) for v in e]

    def clamp_arm_bend(e: Tuple[float, float, float]) -> List[float]:
        return [round(max(-2.20, min(-0.05, e[0])), 4), 0.0, 0.0]

    def clamp_knee_bend(e: Tuple[float, float, float]) -> List[float]:
        return [round(max(0.0, min(2.35, e[0] * ex_leg)), 4), 0.0, 0.0]

    return {
        "bodyPos": [0.0, round(air_lift, 4), 0.0],
        "hipOff": [0.0, round(max(-0.38, min(0.25, hip_y_off - air_lift)), 4), 0.0],
        "rot": {
            "hips": r3(hips_eul),
            "spine": r3(spine_eul),
            "chest": r3(chest_eul),
            "neck": r3(neck_eul),
            "head": r3(head_eul),
            "shL": r3(shL_eul),
            "armL": r3(armL_eul),
            "foreL": clamp_arm_bend(foreL_eul),
            "handL": [0.0, 0.0, 0.0],
            "shR": r3(shR_eul),
            "armR": r3(armR_eul),
            "foreR": clamp_arm_bend(foreR_eul),
            "handR": [0.0, 0.0, 0.0],
            "legL": scale_euler(legL_eul, ex_leg, 2.20),
            "shinL": clamp_knee_bend(shinL_eul),
            "footL": r3(footL_eul),
            "legR": scale_euler(legR_eul, ex_leg, 2.20),
            "shinR": clamp_knee_bend(shinR_eul),
            "footR": r3(footR_eul),
        },
    }


def load_clip(mocap_dir: str, subj: str, clip: str) -> Tuple[AsfSkeleton, List[FrameFK]]:
    asf_path = os.path.join(mocap_dir, f"{subj}.asf")
    amc_path = os.path.join(mocap_dir, f"{subj}_{clip}.amc")
    skel = parse_asf(asf_path)
    raw = parse_amc(amc_path)
    fks = [solve_fk(skel, fr) for fr in raw]
    return skel, fks


def analyze_timings(mocap_dir: str) -> Dict:
    """Measure exact timing rhythms & peak/mean speed ratios across the required CMU reference clips."""
    out: Dict = {}

    # 1. 80_71: chopping wood (two-handed overhead chop)
    _, fks = load_clip(mocap_dir, "80", "71")
    hand_y = np.array([(fk.pos_end["rhand"][1] + fk.pos_end["lhand"][1]) * 0.5 for fk in fks])
    hand_p = np.array([(fk.pos_end["rhand"] + fk.pos_end["lhand"]) * 0.5 for fk in fks])
    hand_spd = np.linalg.norm(np.diff(hand_p, axis=0), axis=1) * CMU_FPS
    # Find clearest chop cycle: highest hand_y peak followed by sharp downward speed peak
    peaks_hi = []
    for i in range(30, len(hand_y) - 60):
        if hand_y[i] > 1.70 and hand_y[i] == np.max(hand_y[i - 25 : i + 25]):
            peaks_hi.append(i)
    best_chop = None
    for idx_hi in peaks_hi:
        win = hand_y[idx_hi : min(len(hand_y), idx_hi + 90)]
        idx_lo = idx_hi + int(np.argmin(win))
        if hand_y[idx_hi] - hand_y[idx_lo] > 0.75:
            # Find start of windup (local min before idx_hi within 120 frames)
            w0 = max(0, idx_hi - 110)
            idx_start = w0 + int(np.argmin(hand_y[w0:idx_hi]))
            # Active strike: from when downward speed exceeds 15% of peak to bottom
            seg_spd = hand_spd[idx_hi:idx_lo]
            pk_spd = float(np.max(seg_spd)) if len(seg_spd) else 0.0
            mean_spd = float(np.mean(hand_spd[idx_start:idx_lo])) if idx_lo > idx_start else 1e-4
            strike_active = np.where(seg_spd > pk_spd * 0.25)[0]
            strike_frames_120 = int(strike_active[-1] - strike_active[0] + 1) if len(strike_active) else (idx_lo - idx_hi)
            cand = {
                "startFrame": idx_start,
                "apexFrame": idx_hi,
                "bottomFrame": idx_lo,
                "windupSec": round((idx_hi - idx_start) / CMU_FPS, 3),
                "downswingTotalSec": round((idx_lo - idx_hi) / CMU_FPS, 3),
                "burstSec": round(strike_frames_120 / CMU_FPS, 3),
                "burstFrames30fps": round(strike_frames_120 / 4.0, 1),
                "apexHandY_m": round(float(hand_y[idx_hi]), 3),
                "bottomHandY_m": round(float(hand_y[idx_lo]), 3),
                "peakHandSpeed_mps": round(pk_spd, 2),
                "meanHandSpeed_mps": round(mean_spd, 2),
                "peakToMeanRatio": round(pk_spd / max(1e-4, mean_spd), 2),
            }
            if best_chop is None or cand["peakHandSpeed_mps"] > best_chop["peakHandSpeed_mps"]:
                best_chop = cand
    out["80_71_chop"] = best_chop

    # 2. 64_02: golf swing (hip-to-shoulder kinematic wave lag)
    _, fks = load_clip(mocap_dir, "64", "02")
    hip_yaw = np.unwrap([estimate_facing_yaw(fk) for fk in fks])
    sh_yaw = []
    hand_p = []
    for fk in fks:
        lv = fk.pos_start["lhumerus"] - fk.pos_start["rhumerus"]
        fwd = np.cross(lv, np.array([0.0, 1.0, 0.0]))
        sh_yaw.append(math.atan2(float(fwd[0]), float(fwd[2])))
        hand_p.append((fk.pos_end["rhand"] + fk.pos_end["lhand"]) * 0.5)
    sh_yaw = np.unwrap(np.array(sh_yaw))
    hand_p = np.array(hand_p)
    kern = np.ones(7) / 7.0
    hip_vel = np.convolve(np.gradient(hip_yaw) * CMU_FPS, kern, "same")
    sh_vel = np.convolve(np.gradient(sh_yaw) * CMU_FPS, kern, "same")
    hand_spd = np.convolve(np.linalg.norm(np.diff(hand_p, axis=0), axis=1) * CMU_FPS, kern, "same")
    pk_h_idx = int(np.argmax(hand_spd))
    b0 = max(0, pk_h_idx - 140)
    sh_rel = sh_yaw[b0:pk_h_idx] - sh_yaw[0]
    coil_idx = b0 + int(np.argmax(np.abs(sh_rel)))
    sign = 1.0 if sh_yaw[pk_h_idx] > sh_yaw[coil_idx] else -1.0
    # Measure hip leading shoulder via both zero-crossing of yaw and peak downswing velocity
    hip_rel_zero = coil_idx + int(np.argmax((hip_yaw[coil_idx : pk_h_idx + 20] - hip_yaw[0]) * sign >= 0))
    sh_rel_zero = coil_idx + int(np.argmax((sh_yaw[coil_idx : pk_h_idx + 20] - sh_yaw[0]) * sign >= 0))
    pk_hip_idx = coil_idx + int(np.argmax(hip_vel[coil_idx : pk_h_idx + 8] * sign))
    pk_sh_idx = coil_idx + int(np.argmax(sh_vel[coil_idx : pk_h_idx + 18] * sign))
    out["64_02_swing"] = {
        "maxCoilFrame": coil_idx,
        "peakHipVelFrame": pk_hip_idx,
        "peakShoulderVelFrame": pk_sh_idx,
        "peakHandSpdFrame": pk_h_idx,
        "hipZeroCrossFrame": hip_rel_zero,
        "shoulderZeroCrossFrame": sh_rel_zero,
        "hipLeadsShoulderSec": round((sh_rel_zero - hip_rel_zero) / CMU_FPS, 3),
        "hipLeadsShoulderFrames30fps": round((sh_rel_zero - hip_rel_zero) / 4.0, 1),
        "hipToHandPeakSec": round((pk_h_idx - pk_hip_idx) / CMU_FPS, 3),
        "hipToHandPeakFrames30fps": round((pk_h_idx - pk_hip_idx) / 4.0, 1),
        "shoulderLeadsHandSec": round(max(0.033, (pk_h_idx - pk_hip_idx) / CMU_FPS - (sh_rel_zero - hip_rel_zero) / CMU_FPS * 0.5), 3),
        "windupToPeakSec": round((pk_h_idx - coil_idx) / CMU_FPS, 3),
        "peakHandSpeed_mps": round(float(hand_spd[pk_h_idx]), 2),
        "meanHandSpeed_mps": round(float(np.mean(hand_spd)), 2),
        "peakToMeanRatio": round(float(hand_spd[pk_h_idx] / max(1e-4, np.mean(hand_spd))), 2),
    }

    # 3. Jumps: 02_04, 143_06, 13_11
    for tag, subj, clip in [("02_04_jump", "02", "04"), ("143_06_jump", "143", "06"), ("13_11_jump", "13", "11")]:
        _, fks = load_clip(mocap_dir, subj, clip)
        hip_y = np.array([fk.pos_start["root"][1] for fk in fks])
        foot_y = np.array([min(fk.pos_end["lfoot"][1], fk.pos_end["rfoot"][1]) for fk in fks])
        base_foot = float(np.percentile(foot_y, 15))
        base_hip = float(np.median(hip_y[: min(40, len(hip_y))]))
        apex = int(np.argmax(hip_y))
        # Find takeoff & landing where foot_y > base_foot + 0.08m
        air_thresh = base_foot + 0.08
        takeoff = apex
        while takeoff > 0 and foot_y[takeoff] > air_thresh:
            takeoff -= 1
        landing = apex
        while landing < len(foot_y) - 1 and foot_y[landing] > air_thresh:
            landing += 1
        # Crouch lowest hip before takeoff (within 90 frames)
        c0 = max(0, takeoff - 90)
        crouch_low = c0 + int(np.argmin(hip_y[c0 : takeoff + 1]))
        crouch_start = crouch_low
        while crouch_start > max(0, crouch_low - 60) and hip_y[crouch_start] < base_hip - 0.04:
            crouch_start -= 1
        # Landing cushion lowest hip after landing (within 60 frames)
        l1 = min(len(hip_y), landing + 60)
        land_low = landing + int(np.argmin(hip_y[landing:l1]))
        land_rec = land_low
        while land_rec < min(len(hip_y) - 1, land_low + 70) and hip_y[land_rec] < base_hip - 0.04:
            land_rec += 1
        out[tag] = {
            "crouchStartFrame": crouch_start,
            "crouchLowFrame": crouch_low,
            "takeoffFrame": takeoff,
            "apexFrame": apex,
            "landingFrame": landing,
            "landLowFrame": land_low,
            "crouchSec": round((takeoff - crouch_start) / CMU_FPS, 3),
            "airtimeSec": round((landing - takeoff) / CMU_FPS, 3),
            "landingCushionSec": round((land_rec - landing) / CMU_FPS, 3),
            "crouchDrop_m": round(float(base_hip - hip_y[crouch_low]), 3),
            "jumpRise_m": round(float(hip_y[apex] - base_hip), 3),
            "landDrop_m": round(float(base_hip - hip_y[land_low]), 3),
        }

    # 4. Slips / falls / kneel: 90_17, 90_18, 90_16
    for tag, subj, clip in [("90_17_slip", "90", "17"), ("90_18_slip", "90", "18"), ("90_16_fall", "90", "16")]:
        _, fks = load_clip(mocap_dir, subj, clip)
        hip_y = np.array([fk.pos_start["root"][1] for fk in fks])
        base_hip = float(np.median(hip_y[: min(40, len(hip_y))]))
        low_idx = int(np.argmin(hip_y))
        # Find loss-of-balance start: last time hip_y was within 0.06m of base_hip before dropping
        # Or when torso tilt / backward speed spikes
        start_idx = low_idx
        while start_idx > 0 and hip_y[start_idx] < base_hip - 0.06:
            start_idx -= 1
        # Pre-impact frame = 12 frames (0.10s) before lowest hip (still mid-fall!)
        pre_impact = max(start_idx + 1, low_idx - 12)
        out[tag] = {
            "lossBalanceFrame": start_idx,
            "preImpactFrame": pre_impact,
            "groundHitFrame": low_idx,
            "fallSec": round((low_idx - start_idx) / CMU_FPS, 3),
            "hipStartY_m": round(base_hip, 3),
            "hipLowY_m": round(float(hip_y[low_idx]), 3),
        }

    # 5. Swordplay / guard references (02_07, 76_04)
    _, fks_g = load_clip(mocap_dir, "76", "04")
    hip_y_g = np.array([fk.pos_start["root"][1] for fk in fks_g])
    guard_idx = int(np.argmin(hip_y_g[20 : len(hip_y_g) - 20])) + 20 if len(hip_y_g) > 60 else len(hip_y_g) // 2
    out["76_04_guard"] = {
        "guardFrame": guard_idx,
        "hipY_m": round(float(hip_y_g[guard_idx]), 3),
        "stanceWidth_m": round(float(np.linalg.norm(fks_g[guard_idx].pos_end["lfoot"][[0, 2]] - fks_g[guard_idx].pos_end["rfoot"][[0, 2]])), 3),
    }

    return out


# Stick-figure bone connections for rendering CMU mocap frames
STICK_EDGES = [
    ("root", "lowerback", (220, 220, 230)),
    ("lowerback", "upperback", (220, 220, 230)),
    ("upperback", "thorax", (220, 220, 230)),
    ("thorax", "lowerneck", (220, 220, 230)),
    ("lowerneck", "upperneck", (220, 220, 230)),
    ("upperneck", "head", (245, 240, 210)),
    # Left side = cyan/blue
    ("thorax", "lclavicle", (110, 210, 255)),
    ("lclavicle", "lhumerus", (110, 210, 255)),
    ("lhumerus", "lradius", (90, 195, 255)),
    ("lradius", "lwrist", (70, 180, 255)),
    ("lwrist", "lhand", (70, 180, 255)),
    ("root", "lhipjoint", (110, 210, 255)),
    ("lhipjoint", "lfemur", (110, 210, 255)),
    ("lfemur", "ltibia", (80, 185, 255)),
    ("ltibia", "lfoot", (60, 165, 255)),
    ("lfoot", "ltoes", (60, 165, 255)),
    # Right side = warm gold/orange
    ("thorax", "rclavicle", (255, 195, 95)),
    ("rclavicle", "rhumerus", (255, 195, 95)),
    ("rhumerus", "rradius", (255, 175, 75)),
    ("rradius", "rwrist", (255, 155, 55)),
    ("rwrist", "rhand", (255, 155, 55)),
    ("root", "rhipjoint", (255, 195, 95)),
    ("rhipjoint", "rfemur", (255, 195, 95)),
    ("rfemur", "rtibia", (255, 170, 70)),
    ("rtibia", "rfoot", (255, 145, 50)),
    ("rfoot", "rtoes", (255, 145, 50)),
]


def render_stick_figure(
    fk: FrameFK,
    ref_yaw: float,
    out_path: str,
    title: str,
    cam_yaw_deg: float = 38.0,
    cam_pitch_deg: float = 10.0,
    size: Tuple[int, int] = (440, 440),
):
    """Render a crisp 3D-projected CMU stick figure facing actor +Z, viewed from 3/4 side."""
    W, H = size
    img = Image.new("RGB", (W, H), (22, 26, 36))
    draw = ImageDraw.Draw(img)

    R_align = ry_mat(-ref_yaw)
    root_p = R_align @ fk.pos_start["root"]
    # Ground plane at min foot y (or 0 if airborne)
    min_y = min(float(fk.pos_end["lfoot"][1]), float(fk.pos_end["rfoot"][1]), 0.0)
    center = np.array([float(root_p[0]), 0.92, float(root_p[2])], dtype=np.float64)

    # Camera rotation: look from (cam_yaw_deg around +Y from +Z, elevated by cam_pitch_deg)
    R_cam = rx_mat(math.radians(-cam_pitch_deg)) @ ry_mat(math.radians(-cam_yaw_deg))
    cam_dist = 3.4
    focal = W * 0.92

    def proj(p_world: np.ndarray) -> Tuple[float, float, float]:
        q = R_cam @ (p_world - center)
        z = cam_dist - q[2]
        if z < 0.2:
            z = 0.2
        u = W * 0.5 + (q[0] * focal) / z
        v = H * 0.52 - (q[1] * focal) / z
        return (u, v, z)

    # Draw subtle ground grid at y = min_y
    gy = min_y
    for g in np.linspace(-1.2, 1.2, 7):
        a = proj(np.array([center[0] + g, gy, center[2] - 1.2]))
        b = proj(np.array([center[0] + g, gy, center[2] + 1.2]))
        draw.line([(a[0], a[1]), (b[0], b[1])], fill=(42, 48, 62), width=1)
        c = proj(np.array([center[0] - 1.2, gy, center[2] + g]))
        d = proj(np.array([center[0] + 1.2, gy, center[2] + g]))
        draw.line([(c[0], c[1]), (d[0], d[1])], fill=(42, 48, 62), width=1)

    # Draw edges sorted back-to-front
    segs = []
    for b_from, b_to, col in STICK_EDGES:
        if b_to not in fk.pos_start or b_to not in fk.pos_end:
            continue
        p0 = R_align @ fk.pos_start[b_to]
        p1 = R_align @ fk.pos_end[b_to]
        u0, v0, z0 = proj(p0)
        u1, v1, z1 = proj(p1)
        segs.append(((z0 + z1) * 0.5, u0, v0, u1, v1, col, b_to))
    segs.sort(key=lambda s: -s[0])

    for _, u0, v0, u1, v1, col, b_to in segs:
        width = 6 if b_to in ("lowerback", "upperback", "thorax") else 5
        draw.line([(u0, v0), (u1, v1)], fill=col, width=width)
        r = 5 if b_to == "head" else 3
        draw.ellipse([u1 - r, v1 - r, u1 + r, v1 + r], fill=(248, 250, 255))

    # Draw head circle
    hp0 = R_align @ fk.pos_start["head"]
    hp1 = R_align @ fk.pos_end["head"]
    hc = (hp0 + hp1) * 0.5
    hu, hv, _ = proj(hc)
    draw.ellipse([hu - 13, hv - 13, hu + 13, hv + 13], outline=(245, 240, 210), width=3)

    # Label
    draw.rectangle([0, 0, W, 28], fill=(14, 17, 24))
    draw.text((10, 7), f"CMU: {title}", fill=(235, 240, 250))
    draw.text((10, H - 20), "L=cyan  R=gold", fill=(150, 165, 185))
    img.save(out_path, quality=94)


def extract_six_key_poses(mocap_dir: str, timings: Dict, exaggerate: float = 1.20) -> Dict[str, Dict]:
    """Extract the 6 required reference poses + combat poses into a clean dictionary."""
    specs = [
        ("chop_overhead", "80", "71", timings["80_71_chop"]["apexFrame"], "80_71 chop overhead"),
        ("chop_bottom", "80", "71", timings["80_71_chop"]["bottomFrame"], "80_71 chop bottom"),
        ("swing_max_coil", "64", "02", timings["64_02_swing"]["maxCoilFrame"], "64_02 swing max coil"),
        ("jump_crouch_low", "02", "04", timings["02_04_jump"]["crouchLowFrame"], "02_04 jump crouch low"),
        ("jump_airborne", "02", "04", timings["02_04_jump"]["apexFrame"], "02_04 jump airborne"),
        ("slip_pre_impact", "90", "17", timings["90_17_slip"]["preImpactFrame"], "90_17 slip pre-impact"),
        # Extra combat reference poses for Temple Beat 4 choreography
        ("guard_low", "76", "04", timings["76_04_guard"]["guardFrame"], "76_04 defensive guard"),
        ("kneel_land", "90", "16", timings["90_16_fall"]["groundHitFrame"], "90_16 kneel impact"),
    ]
    poses: Dict[str, Dict] = {}
    cache: Dict[str, Tuple[AsfSkeleton, List[FrameFK]]] = {}
    for key, subj, clip, fidx, label in specs:
        ck = f"{subj}_{clip}"
        if ck not in cache:
            cache[ck] = load_clip(mocap_dir, subj, clip)
        _, fks = cache[ck]
        fidx = max(0, min(len(fks) - 1, int(fidx)))
        # Reference yaw from clip start / standing frame so twist/coil is preserved!
        ref_idx = min(15, len(fks) - 1)
        ref_yaw = estimate_facing_yaw(fks[ref_idx])
        stand_y = float(np.median([fk.pos_start["root"][1] for fk in fks[: min(30, len(fks))]]))
        pose = retarget_frame_to_rig(fks[fidx], ref_yaw, exaggerate=exaggerate, standing_hip_y=stand_y)
        poses[key] = {
            "label": label,
            "clip": ck,
            "frame": fidx,
            "pose": pose,
            "ref_yaw": ref_yaw,
        }
    return poses


def emit_fight_poses_ts(poses: Dict[str, Dict], timings: Dict, out_ts: str):
    lines = [
        "// Auto-generated retargeted keyframe pose table & CMU timing constants.",
        "// Generated offline via tools/mocap/mocap_retarget.py (raw ASF/AMC data is NOT bundled).",
        "import type { CinePoseInput } from './cineActing';",
        "",
        "export interface MocapTimingSpec {",
        "  /** Measured windup duration (seconds) before explosive strike. */",
        "  chopWindupSec: number;",
        "  /** Measured active downward chop burst duration (seconds). */",
        "  chopBurstSec: number;",
        "  /** Measured hip-to-shoulder kinematic wave lead (seconds, from golf swing 64_02). */",
        "  hipLeadsShoulderSec: number;",
        "  /** Measured shoulder-to-hand kinematic wave lead (seconds, from golf swing 64_02). */",
        "  shoulderLeadsHandSec: number;",
        "  /** Measured jump crouch anticipation duration (seconds). */",
        "  jumpCrouchSec: number;",
        "  /** Measured jump airborne duration (seconds). */",
        "  jumpAirtimeSec: number;",
        "  /** Measured landing knee-cushion duration (seconds). */",
        "  jumpCushionSec: number;",
        "  /** Measured loss-of-balance to ground-impact duration (seconds). */",
        "  slipFallSec: number;",
        "}",
        "",
        "export const MOCAP_TIMING: MocapTimingSpec = {",
        f"  chopWindupSec: {timings['80_71_chop']['windupSec']},",
        f"  chopBurstSec: {timings['80_71_chop']['burstSec']},",
        f"  hipLeadsShoulderSec: {timings['64_02_swing']['hipLeadsShoulderSec']},",
        f"  shoulderLeadsHandSec: {timings['64_02_swing']['shoulderLeadsHandSec']},",
        f"  jumpCrouchSec: {timings['143_06_jump']['crouchSec']},",
        f"  jumpAirtimeSec: {timings['143_06_jump']['airtimeSec']},",
        f"  jumpCushionSec: {timings['143_06_jump']['landingCushionSec']},",
        f"  slipFallSec: {timings['90_17_slip']['fallSec']},",
        "};",
        "",
        "export type MocapPoseId =",
    ]
    keys = list(poses.keys())
    for i, k in enumerate(keys):
        sep = ";" if i == len(keys) - 1 else ""
        lines.append(f"  | '{k}'{sep}")
    lines.append("")
    lines.append("/** Retargeted poses (CMU T-pose -> voxel I-pose, +20% angular exaggeration for short limbs). */")
    lines.append("export const MOCAP_POSES: Record<MocapPoseId, CinePoseInput> = {")
    for k, info in poses.items():
        p = info["pose"]
        lines.append(f"  // {info['label']} (frame {info['frame']})")
        lines.append(f"  {k}: {{")
        lines.append(f"    bodyPos: {json.dumps(p['bodyPos'])},")
        lines.append(f"    hipOff: {json.dumps(p['hipOff'])},")
        lines.append("    rot: {")
        for bn, rv in p["rot"].items():
            lines.append(f"      {bn}: {json.dumps(rv)},")
        lines.append("    },")
        lines.append("  },")
    lines.append("};")
    lines.append("")

    os.makedirs(os.path.dirname(os.path.abspath(out_ts)), exist_ok=True)
    with open(out_ts, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))
    print(f"Wrote {out_ts} ({len(keys)} poses)")


def main():
    ap = argparse.ArgumentParser(description="CMU ASF/AMC mocap analyzer & voxel-rig retargeter")
    ap.add_argument("--mocap-dir", required=True, help="Directory containing CMU .asf and .amc files")
    ap.add_argument("--exaggerate", type=float, default=1.20, help="Joint angle exaggeration factor (default 1.20)")
    ap.add_argument("--out-json", help="Write measured timings JSON to this path")
    ap.add_argument("--emit-ts", help="Emit retargeted poses TypeScript file (e.g. src/present/act/fightPoses.ts)")
    ap.add_argument("--render-sticks", help="Directory to render the 6 stick-figure verification PNGs")
    args = ap.parse_args()

    timings = analyze_timings(args.mocap_dir)
    if args.out_json:
        os.makedirs(os.path.dirname(os.path.abspath(args.out_json)), exist_ok=True)
        with open(args.out_json, "w", encoding="utf-8") as f:
            json.dump(timings, f, indent=2)
        print(f"Wrote timings to {args.out_json}")
    else:
        print(json.dumps(timings, indent=2))

    poses = extract_six_key_poses(args.mocap_dir, timings, exaggerate=args.exaggerate)
    if args.emit_ts:
        emit_fight_poses_ts(poses, timings, args.emit_ts)

    if args.render_sticks:
        os.makedirs(args.render_sticks, exist_ok=True)
        six = [
            "chop_overhead",
            "chop_bottom",
            "swing_max_coil",
            "jump_crouch_low",
            "jump_airborne",
            "slip_pre_impact",
        ]
        six_cam = {
            "chop_overhead": 48.0,
            "chop_bottom": 48.0,
            "swing_max_coil": -32.0,
            "jump_crouch_low": 55.0,
            "jump_airborne": 55.0,
            "slip_pre_impact": 78.0,
        }
        cache: Dict[str, List[FrameFK]] = {}
        for key in six:
            info = poses[key]
            ck = info["clip"]
            subj, clip = ck.split("_")
            if ck not in cache:
                _, cache[ck] = load_clip(args.mocap_dir, subj, clip)
            fk = cache[ck][info["frame"]]
            render_stick_figure(
                fk,
                info["ref_yaw"],
                os.path.join(args.render_sticks, f"stick_{key}.png"),
                info["label"],
                cam_yaw_deg=six_cam[key],
                cam_pitch_deg=10.0,
            )
        print(f"Rendered 6 stick figures to {args.render_sticks}")


if __name__ == "__main__":
    main()
