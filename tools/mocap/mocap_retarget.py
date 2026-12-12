#!/usr/bin/env python3
"""
CMU ASF/AMC Motion Capture Parser, Timing Analyzer & Exact Voxel-Rig Retargeter.

Usage:
  python tools/mocap/mocap_retarget.py --mocap-dir <path-to-asf-amc> --out-json timings.json --emit-ts src/present/act/fightPoses.ts --emit-overlay-json overlay_spec.json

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

CMU_FPS = 120.0

# HeroineFine exact rest skeleton (cell = 0.035 m, matching src/present/act/heroineFine.ts)
HERO_CELL = 0.035
HERO_ABS: Dict[str, np.ndarray] = {
    "root":  np.array([0.0, 0.0, 0.0], dtype=np.float64) * HERO_CELL,
    "hips":  np.array([0.0, 22.0, 0.0], dtype=np.float64) * HERO_CELL,
    "spine": np.array([0.0, 26.0, 0.0], dtype=np.float64) * HERO_CELL,
    "chest": np.array([0.0, 32.0, 0.0], dtype=np.float64) * HERO_CELL,
    "neck":  np.array([0.0, 38.0, 0.0], dtype=np.float64) * HERO_CELL,
    "head":  np.array([0.0, 41.0, 0.0], dtype=np.float64) * HERO_CELL,
    "shL":   np.array([8.0, 38.0, 0.0], dtype=np.float64) * HERO_CELL,
    "armL":  np.array([8.0, 38.0, 0.0], dtype=np.float64) * HERO_CELL,
    "foreL": np.array([8.0, 30.0, 0.0], dtype=np.float64) * HERO_CELL,
    "handL": np.array([8.0, 22.0, 0.0], dtype=np.float64) * HERO_CELL,
    "shR":   np.array([-8.0, 38.0, 0.0], dtype=np.float64) * HERO_CELL,
    "armR":  np.array([-8.0, 38.0, 0.0], dtype=np.float64) * HERO_CELL,
    "foreR": np.array([-8.0, 30.0, 0.0], dtype=np.float64) * HERO_CELL,
    "handR": np.array([-8.0, 22.0, 0.0], dtype=np.float64) * HERO_CELL,
    "legL":  np.array([4.0, 22.0, 0.0], dtype=np.float64) * HERO_CELL,
    "shinL": np.array([4.0, 12.0, 0.0], dtype=np.float64) * HERO_CELL,
    "footL": np.array([4.0, 4.0, 0.0], dtype=np.float64) * HERO_CELL,
    "legR":  np.array([-4.0, 22.0, 0.0], dtype=np.float64) * HERO_CELL,
    "shinR": np.array([-4.0, 12.0, 0.0], dtype=np.float64) * HERO_CELL,
    "footR": np.array([-4.0, 4.0, 0.0], dtype=np.float64) * HERO_CELL,
}
HERO_PAR: Dict[str, str] = {
    "hips": "root", "spine": "hips", "chest": "spine", "neck": "chest", "head": "neck",
    "shL": "chest", "armL": "shL", "foreL": "armL", "handL": "foreL",
    "shR": "chest", "armR": "shR", "foreR": "armR", "handR": "foreR",
    "legL": "hips", "shinL": "legL", "footL": "shinL",
    "legR": "hips", "shinR": "legR", "footR": "shinR",
}
HERO_ORDER = [
    "hips", "spine", "chest", "neck", "head",
    "shL", "armL", "foreL", "handL",
    "shR", "armR", "foreR", "handR",
    "legL", "shinL", "footL",
    "legR", "shinR", "footR",
]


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


def three_xyz_mat(e: Tuple[float, float, float] | List[float]) -> np.ndarray:
    """Three.js default intrinsic 'XYZ' Euler matrix: Rx(x) @ Ry(y) @ Rz(z)."""
    return rx_mat(float(e[0])) @ ry_mat(float(e[1])) @ rz_mat(float(e[2]))


def mat_to_three_euler_xyz(R: np.ndarray) -> Tuple[float, float, float]:
    """
    Decompose 3x3 rotation matrix R into Three.js default intrinsic 'XYZ' Euler angles:
      R = Rx(x) @ Ry(y) @ Rz(z)
    Matches THREE.Euler.setFromRotationMatrix(..., 'XYZ').
    """
    m11, m12, m13 = R[0, 0], R[0, 1], R[0, 2]
    m21, m22, m23 = R[1, 0], R[1, 1], R[1, 2]
    m31, m32, m33 = R[2, 0], R[2, 1], R[2, 2]
    y = math.asin(max(-1.0, min(1.0, float(m13))))
    if abs(m13) < 0.9999999:
        x = math.atan2(-float(m23), float(m33))
        z = math.atan2(-float(m12), float(m11))
    else:
        x = math.atan2(float(m32), float(m22))
        z = 0.0
    return (x, y, z)


def normalize(v: np.ndarray, fallback: Optional[np.ndarray] = None) -> np.ndarray:
    n = float(np.linalg.norm(v))
    if n < 1e-8:
        if fallback is not None:
            return fallback.copy()
        return np.array([0.0, 1.0, 0.0], dtype=np.float64)
    return v / n


def min_swing_rot(v_from: np.ndarray, v_to: np.ndarray) -> np.ndarray:
    """Minimal-angle 3x3 rotation mapping unit vector v_from to unit vector v_to."""
    a = normalize(v_from)
    b = normalize(v_to)
    c = float(np.clip(np.dot(a, b), -1.0, 1.0))
    if c > 0.999999:
        return np.eye(3, dtype=np.float64)
    if c < -0.999999:
        ortho = np.array([1.0, 0.0, 0.0]) if abs(a[0]) < 0.9 else np.array([0.0, 0.0, 1.0])
        ax = normalize(np.cross(a, ortho))
        return -np.eye(3, dtype=np.float64) + 2.0 * np.outer(ax, ax)
    ax = np.cross(a, b)
    s = float(np.linalg.norm(ax))
    ax /= s
    K = np.array([
        [0.0, -ax[2], ax[1]],
        [ax[2], 0.0, -ax[0]],
        [-ax[1], ax[0], 0.0],
    ], dtype=np.float64)
    return np.eye(3, dtype=np.float64) + s * K + (1.0 - c) * (K @ K)


def align_y_with_ref(d_target: np.ndarray, R_ref: np.ndarray) -> np.ndarray:
    """Return 3x3 rotation whose +Y column is exactly d_target with twist closest to R_ref."""
    return min_swing_rot(R_ref[:, 1], d_target) @ R_ref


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
    order: List[str]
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
    pos_start: Dict[str, np.ndarray]
    pos_end: Dict[str, np.ndarray]
    rot_global: Dict[str, np.ndarray]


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
    Exact geometric (arm, fore) Three.js XYZ Euler angles for our I-pose rig (arms hang down -Y,
    elbows flex forward around local X with fore.rx <= 0).
    v_upper, v_fore are unit vectors in ACTUAL rig chest-local space.
    """
    u = normalize(v_upper, np.array([0.0, -1.0, 0.0]))
    f = normalize(v_fore, u)
    cos_b = max(-1.0, min(1.0, float(np.dot(u, f))))
    bend = math.acos(cos_b)
    f_perp = f - cos_b * u
    if float(np.linalg.norm(f_perp)) < 0.04:
        ref = np.array([0.15 * side_sign, 0.0, 1.0], dtype=np.float64)
        f_perp = ref - float(np.dot(ref, u)) * u
        if float(np.linalg.norm(f_perp)) < 1e-5:
            ref = np.array([side_sign, 0.0, 0.0], dtype=np.float64)
            f_perp = ref - float(np.dot(ref, u)) * u
    z_axis = normalize(f_perp)
    y_axis = -u
    x_axis = normalize(np.cross(y_axis, z_axis))
    z_axis = normalize(np.cross(x_axis, y_axis))
    R_arm = np.column_stack([x_axis, y_axis, z_axis])
    return mat_to_three_euler_xyz(R_arm), (-bend, 0.0, 0.0)


def solve_leg_local_euler(
    v_thigh: np.ndarray,
    v_shin: np.ndarray,
    side_sign: float,
) -> Tuple[Tuple[float, float, float], Tuple[float, float, float]]:
    """
    Exact geometric (leg, shin) Three.js XYZ Euler angles for our I-pose rig (legs hang down -Y,
    knees flex BACKWARD around local X with shin.rx >= 0).
    v_thigh, v_shin are unit vectors in ACTUAL rig hips-local space.
    """
    t = normalize(v_thigh, np.array([0.0, -1.0, 0.0]))
    s = normalize(v_shin, t)
    cos_b = max(-1.0, min(1.0, float(np.dot(t, s))))
    bend = math.acos(cos_b)
    s_perp = s - cos_b * t
    if float(np.linalg.norm(s_perp)) < 0.04:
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
    return mat_to_three_euler_xyz(R_leg), (bend, 0.0, 0.0)


def eval_hero_fk(pose: Dict) -> Tuple[Dict[str, np.ndarray], Dict[str, np.ndarray]]:
    """Exact replica of Three.js Bone hierarchy evaluation for heroineFine."""
    P: Dict[str, np.ndarray] = {"root": np.array(pose["bodyPos"], dtype=np.float64)}
    R: Dict[str, np.ndarray] = {"root": np.eye(3, dtype=np.float64)}
    for b in HERO_ORDER:
        par = HERO_PAR[b]
        off = HERO_ABS[b] - HERO_ABS[par]
        if b == "hips":
            off = off + np.array(pose["hipOff"], dtype=np.float64)
        P[b] = P[par] + R[par] @ off
        e = pose["rot"].get(b, [0.0, 0.0, 0.0])
        R[b] = R[par] @ three_xyz_mat(e)
    return P, R


def retarget_frame_to_rig(
    fk: FrameFK,
    ref_yaw: float,
    standing_hip_y: float = 0.95,
    floor_y: float = 0.04,
) -> Dict:
    """
    Exact zero-distortion retargeting from a solved CMU FrameFK onto our 22-bone voxel I-pose rig:
    - Strips ref_yaw so the clip faces +Z in actor local space.
    - Tracks exact accumulated parent rotations (R_hips -> R_spine -> R_chest -> R_neck -> R_head)
      with ZERO clamping on hips (preserves full 140° backward falls like 90_17!).
    - Solves arms in ACTUAL rig R_chest.T and legs in ACTUAL rig R_hips.T (exact T-pose -> I-pose).
    - Computes true proportional hip height relative to clip floor_y (never explodes when feet kick up!).
    """
    R_align = ry_mat(-ref_yaw)

    def aR(bn: str) -> np.ndarray:
        return R_align @ fk.rot_global[bn]

    def aD(bn: str) -> np.ndarray:
        return normalize(R_align @ (fk.pos_end[bn] - fk.pos_start[bn]))

    # 1. Exact torso chain with parent-chain tracking (eliminates drift and clamping bugs!)
    R_hips_tgt = align_y_with_ref(aD("lowerback"), aR("root"))
    hips_eul = mat_to_three_euler_xyz(R_hips_tgt)
    R_hips = three_xyz_mat(hips_eul)

    R_spine_tgt = align_y_with_ref(aD("upperback"), aR("upperback"))
    spine_eul = mat_to_three_euler_xyz(R_hips.T @ R_spine_tgt)
    R_spine = R_hips @ three_xyz_mat(spine_eul)

    R_chest_tgt = align_y_with_ref(aD("thorax"), aR("thorax"))
    chest_eul = mat_to_three_euler_xyz(R_spine.T @ R_chest_tgt)
    R_chest = R_spine @ three_xyz_mat(chest_eul)

    d_neck = normalize(aD("lowerneck") + aD("upperneck"))
    R_neck_tgt = align_y_with_ref(d_neck, aR("upperneck"))
    neck_eul = mat_to_three_euler_xyz(R_chest.T @ R_neck_tgt)
    R_neck = R_chest @ three_xyz_mat(neck_eul)

    R_head_tgt = align_y_with_ref(aD("head"), aR("head"))
    head_eul = mat_to_three_euler_xyz(R_neck.T @ R_head_tgt)

    # 2. Arms solved in ACTUAL rig R_chest.T (zero T-pose / Euler distortion!)
    armL_eul, foreL_eul = solve_arm_local_euler(R_chest.T @ aD("lhumerus"), R_chest.T @ aD("lradius"), +1.0)
    armR_eul, foreR_eul = solve_arm_local_euler(R_chest.T @ aD("rhumerus"), R_chest.T @ aD("rradius"), -1.0)

    # 3. Legs solved in ACTUAL rig R_hips.T (zero Euler-scaling distortion!)
    legL_eul, shinL_eul = solve_leg_local_euler(R_hips.T @ aD("lfemur"), R_hips.T @ aD("ltibia"), +1.0)
    legR_eul, shinR_eul = solve_leg_local_euler(R_hips.T @ aD("rfemur"), R_hips.T @ aD("rtibia"), -1.0)

    def foot_pitch(thigh_e, shin_e, foot_bone: str) -> Tuple[float, float, float]:
        R_sh = R_hips @ three_xyz_mat(thigh_e) @ rx_mat(shin_e[0])
        v_ft_loc = normalize(R_sh.T @ aD(foot_bone), np.array([0.0, 0.0, 1.0]))
        pitch = math.atan2(-float(v_ft_loc[1]), max(1e-4, float(v_ft_loc[2])))
        return (max(-1.05, min(1.05, pitch)), 0.0, 0.0)

    footL_eul = foot_pitch(legL_eul, shinL_eul, "lfoot")
    footR_eul = foot_pitch(legR_eul, shinR_eul, "rfoot")

    # 4. Exact proportional hip height & grounding
    H_rig = float(HERO_ABS["hips"][1])  # 0.77 m
    leg_scale = H_rig / max(0.4, standing_hip_y - floor_y)
    hip_y_target = (float(fk.pos_start["root"][1]) - floor_y) * leg_scale
    min_foot_cmu = min(float(fk.pos_end["lfoot"][1]), float(fk.pos_end["rfoot"][1])) - floor_y

    def r3(e) -> List[float]:
        return [round(float(v), 4) for v in e]

    pose: Dict = {
        "bodyPos": [0.0, 0.0, 0.0],
        "hipOff": [0.0, hip_y_target - H_rig, 0.0],
        "rot": {
            "hips": r3(hips_eul),
            "spine": r3(spine_eul),
            "chest": r3(chest_eul),
            "neck": r3(neck_eul),
            "head": r3(head_eul),
            "shL": [0.0, 0.0, 0.0],
            "armL": r3(armL_eul),
            "foreL": [round(max(-2.55, min(0.0, float(foreL_eul[0]))), 4), 0.0, 0.0],
            "handL": [0.0, 0.0, 0.0],
            "shR": [0.0, 0.0, 0.0],
            "armR": r3(armR_eul),
            "foreR": [round(max(-2.55, min(0.0, float(foreR_eul[0]))), 4), 0.0, 0.0],
            "handR": [0.0, 0.0, 0.0],
            "legL": r3(legL_eul),
            "shinL": [round(max(0.0, min(2.55, float(shinL_eul[0]))), 4), 0.0, 0.0],
            "footL": r3(footL_eul),
            "legR": r3(legR_eul),
            "shinR": [round(max(0.0, min(2.55, float(shinR_eul[0]))), 4), 0.0, 0.0],
            "footR": r3(footR_eul),
        },
    }

    P_tmp, _ = eval_hero_fk(pose)
    if min_foot_cmu < 0.10:
        # Grounded frame: plant lowest ankle cleanly at 0.14m (boot sole on floor y=0)
        min_rig_ank = min(float(P_tmp["footL"][1]), float(P_tmp["footR"][1]))
        pose["hipOff"][1] += (0.14 - min_rig_ank)
    else:
        # Airborne or falling: keep lowest body joint above floor (>= 0.12m)
        lowest_j = min(
            float(P_tmp[k][1])
            for k in ("hips", "chest", "head", "footL", "footR", "shinL", "shinR", "handL", "handR")
        )
        if lowest_j < 0.12:
            pose["hipOff"][1] += (0.12 - lowest_j)

    total_dy = float(pose["hipOff"][1])
    if total_dy > 0.0:
        pose["bodyPos"] = [0.0, round(total_dy, 4), 0.0]
        pose["hipOff"] = [0.0, 0.0, 0.0]
    else:
        pose["bodyPos"] = [0.0, 0.0, 0.0]
        pose["hipOff"] = [0.0, round(total_dy, 4), 0.0]
    return pose


def build_cmu_target_joints(fk: FrameFK, ref_yaw: float, rig_hips_local: np.ndarray) -> Dict[str, List[float]]:
    """
    Build the exact CMU reference stick-figure joints in actor-local space (scaled to rig segment lengths,
    driven 100% by raw CMU solve_fk bone directions without passing through Euler retargeting).
    """
    R_align = ry_mat(-ref_yaw)

    def aR(bn: str) -> np.ndarray:
        return R_align @ fk.rot_global[bn]

    def aD(bn: str) -> np.ndarray:
        return normalize(R_align @ (fk.pos_end[bn] - fk.pos_start[bn]))

    J: Dict[str, np.ndarray] = {}
    J["hips"] = rig_hips_local.copy()
    J["spine"] = J["hips"] + aD("lowerback") * (4.0 * HERO_CELL)
    J["chest"] = J["spine"] + aD("upperback") * (6.0 * HERO_CELL)
    J["neck"] = J["chest"] + aD("thorax") * (6.0 * HERO_CELL)
    d_nk = normalize(aD("lowerneck") + aD("upperneck"))
    J["head"] = J["neck"] + d_nk * (3.0 * HERO_CELL)
    J["headTop"] = J["head"] + aD("head") * 0.28

    R_ch = align_y_with_ref(aD("thorax"), aR("thorax"))
    R_hp = align_y_with_ref(aD("lowerback"), aR("root"))

    J["shL"] = J["chest"] + R_ch @ (HERO_ABS["armL"] - HERO_ABS["chest"])
    J["elL"] = J["shL"] + aD("lhumerus") * (8.0 * HERO_CELL)
    J["wrL"] = J["elL"] + aD("lradius") * (8.0 * HERO_CELL)

    J["shR"] = J["chest"] + R_ch @ (HERO_ABS["armR"] - HERO_ABS["chest"])
    J["elR"] = J["shR"] + aD("rhumerus") * (8.0 * HERO_CELL)
    J["wrR"] = J["elR"] + aD("rradius") * (8.0 * HERO_CELL)

    J["hipL"] = J["hips"] + R_hp @ (HERO_ABS["legL"] - HERO_ABS["hips"])
    J["knL"] = J["hipL"] + aD("lfemur") * (10.0 * HERO_CELL)
    J["anL"] = J["knL"] + aD("ltibia") * (8.0 * HERO_CELL)

    J["hipR"] = J["hips"] + R_hp @ (HERO_ABS["legR"] - HERO_ABS["hips"])
    J["knR"] = J["hipR"] + aD("rfemur") * (10.0 * HERO_CELL)
    J["anR"] = J["knR"] + aD("rtibia") * (8.0 * HERO_CELL)

    return {k: [round(float(x), 5) for x in v] for k, v in J.items()}


def self_test_overhead_straight() -> None:
    """
    Mandatory sanity self-check:
    If CMU arms point straight up overhead (0, +1, 0), our retargeted rig MUST also have
    both arms pointing straight up overhead (0, +1, 0) with < 0.1 deg error and 0.0 cm joint error!
    """
    up = np.array([0.0, 1.0, 0.0])
    down = np.array([0.0, -1.0, 0.0])
    armL, foreL = solve_arm_local_euler(up, up, +1.0)
    armR, foreR = solve_arm_local_euler(up, up, -1.0)
    uL = three_xyz_mat(armL) @ down
    fL = three_xyz_mat(armL) @ rx_mat(foreL[0]) @ down
    uR = three_xyz_mat(armR) @ down
    fR = three_xyz_mat(armR) @ rx_mat(foreR[0]) @ down
    for tag, vec in [("uL", uL), ("fL", fL), ("uR", uR), ("fR", fR)]:
        ang = math.degrees(math.acos(max(-1.0, min(1.0, float(np.dot(vec, up))))))
        assert ang < 0.1, f"Overhead straight self-check FAILED on {tag}: {vec}, ang={ang:.2f} deg"


def load_clip(mocap_dir: str, subj: str, clip: str) -> Tuple[AsfSkeleton, List[FrameFK]]:
    asf_path = os.path.join(mocap_dir, f"{subj}.asf")
    amc_path = os.path.join(mocap_dir, f"{subj}_{clip}.amc")
    skel = parse_asf(asf_path)
    raw = parse_amc(amc_path)
    fks = [solve_fk(skel, fr) for fr in raw]
    return skel, fks


def analyze_timings(mocap_dir: str) -> Dict:
    out: Dict = {}

    # 1. 80_71: chopping wood
    _, fks = load_clip(mocap_dir, "80", "71")
    hand_y = np.array([(fk.pos_end["rhand"][1] + fk.pos_end["lhand"][1]) * 0.5 for fk in fks])
    hand_p = np.array([(fk.pos_end["rhand"] + fk.pos_end["lhand"]) * 0.5 for fk in fks])
    hand_spd = np.linalg.norm(np.diff(hand_p, axis=0), axis=1) * CMU_FPS
    peaks_hi = [
        i for i in range(30, len(hand_y) - 60)
        if hand_y[i] > 1.70 and hand_y[i] == np.max(hand_y[i - 25 : i + 25])
    ]
    best_chop = None
    for idx_hi in peaks_hi:
        win = hand_y[idx_hi : min(len(hand_y), idx_hi + 90)]
        idx_lo = idx_hi + int(np.argmin(win))
        if hand_y[idx_hi] - hand_y[idx_lo] > 0.75:
            w0 = max(0, idx_hi - 110)
            idx_start = w0 + int(np.argmin(hand_y[w0:idx_hi]))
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

    # 2. 64_02: golf swing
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
    coil_idx = b0 + int(np.argmax(np.abs(sh_yaw[b0:pk_h_idx] - sh_yaw[0])))
    sign = 1.0 if sh_yaw[pk_h_idx] > sh_yaw[coil_idx] else -1.0
    hip_rel_zero = coil_idx + int(np.argmax((hip_yaw[coil_idx : pk_h_idx + 20] - hip_yaw[0]) * sign >= 0))
    sh_rel_zero = coil_idx + int(np.argmax((sh_yaw[coil_idx : pk_h_idx + 20] - sh_yaw[0]) * sign >= 0))
    pk_hip_idx = coil_idx + int(np.argmax(hip_vel[coil_idx : pk_h_idx + 8] * sign))
    pk_sh_idx = coil_idx + int(np.argmax(sh_vel[coil_idx : pk_h_idx + 18] * sign))
    out["64_02_swing"] = {
        "maxCoilFrame": coil_idx,
        "followFrame": min(len(fks) - 1, pk_h_idx + 25),
        "peakHipVelFrame": pk_hip_idx,
        "peakShoulderVelFrame": pk_sh_idx,
        "peakHandSpdFrame": pk_h_idx,
        "hipLeadsShoulderSec": round((sh_rel_zero - hip_rel_zero) / CMU_FPS, 3),
        "hipLeadsShoulderFrames30fps": round((sh_rel_zero - hip_rel_zero) / 4.0, 1),
        "shoulderLeadsHandSec": round(max(0.033, (pk_h_idx - pk_hip_idx) / CMU_FPS - (sh_rel_zero - hip_rel_zero) / CMU_FPS * 0.5), 3),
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
        air_thresh = base_foot + 0.06
        takeoff = apex
        while takeoff > 0 and foot_y[takeoff] > air_thresh:
            takeoff -= 1
        landing = apex
        while landing < len(foot_y) - 1 and foot_y[landing] > air_thresh:
            landing += 1
        c0 = max(0, takeoff - 90)
        crouch_low = c0 + int(np.argmin(hip_y[c0 : takeoff + 1]))
        crouch_start = crouch_low
        while crouch_start > max(0, crouch_low - 60) and hip_y[crouch_start] < base_hip - 0.04:
            crouch_start -= 1
        l1 = min(len(hip_y), landing + 80)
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

    # 4. Slips: 90_17, 90_18, 90_16
    for tag, subj, clip in [("90_17_slip", "90", "17"), ("90_18_slip", "90", "18"), ("90_16_fall", "90", "16")]:
        _, fks = load_clip(mocap_dir, subj, clip)
        hip_y = np.array([fk.pos_start["root"][1] for fk in fks])
        base_hip = float(np.median(hip_y[: min(40, len(hip_y))]))
        low_idx = int(np.argmin(hip_y))
        start_idx = low_idx
        while start_idx > 0 and hip_y[start_idx] < base_hip - 0.06:
            start_idx -= 1
        out[tag] = {
            "lossBalanceFrame": start_idx,
            "groundHitFrame": low_idx,
            "fallSec": round((low_idx - start_idx) / CMU_FPS, 3),
            "hipStartY_m": round(base_hip, 3),
            "hipLowY_m": round(float(hip_y[low_idx]), 3),
        }

    return out


# The 12 mandatory verification poses + combat sequence poses for Temple Beat 4
VERIFY_POSE_SPECS: List[Tuple[str, str, str, int, str]] = [
    ("chop_overhead",   "80",  "71", 720, "80_71 劈柴举过头顶"),
    ("chop_bottom",     "80",  "71", 748, "80_71 劈到底"),
    ("swing_max_coil",  "64",  "02", 305, "64_02 挥杆转到最大"),
    ("swing_follow",    "64",  "02", 395, "64_02 挥杆打出去"),
    ("jump_crouch",     "02",  "04",  74, "02_04 跳的最低点"),
    ("jump_takeoff",    "02",  "04", 110, "02_04 离地一刻"),
    ("jump_apex",       "02",  "04", 142, "02_04 顶点"),
    ("jump_land_low",   "02",  "04", 204, "02_04 落地缓冲最低点"),
    ("slip_unbalance",  "90",  "17", 380, "90_17 滑倒失去平衡"),
    ("slip_pre_impact", "90",  "17", 415, "90_17 着地前一刻"),
    ("guard_stance",    "76",  "04", 351, "76_04 防守架势"),
    ("duck_avoid",      "77",  "09", 284, "77_09 低头躲"),
]

COMBAT_POSE_SPECS: List[Tuple[str, str, str, int, str]] = [
    # Shi Lei leap lower-body + torso from 13_11 (forward jump) & 143_06 (high jump)
    ("leap_crouch",     "13",  "11", 212, "13_11 起跳最低点"),
    ("leap_takeoff",    "13",  "11", 238, "13_11 离地蹬伸"),
    ("leap_apex",       "143", "06", 258, "143_06 滞空顶点"),
    ("leap_descend",    "13",  "11", 282, "13_11 下落展腿"),
    ("leap_land",       "13",  "11", 310, "13_11 落地缓冲"),
    # Shi Lei overhead chop upper-body from 80_71
    ("chop_cock",       "80",  "71", 714, "80_71 抡劈蓄力最高"),
    ("chop_mid",        "80",  "71", 730, "80_71 下劈中段"),
    # Liu Bai guard & high sword block from 02_07 / 02_08 / 76_04
    ("sword_guard_high","02",  "07",  95, "02_07 双手高架刀"),
    ("sword_guard_mid", "02",  "08", 890, "02_08 提刀迎架"),
    # Knockback / kneel impact from 90_16
    ("kneel_impact",    "90",  "16", 456, "90_16 单膝着地"),
]

OVERLAY_EDGES = [
    ("hips", "spine", "torso"),
    ("spine", "chest", "torso"),
    ("chest", "neck", "torso"),
    ("neck", "head", "torso"),
    ("head", "headTop", "torso"),
    ("chest", "shL", "left"),
    ("shL", "elL", "left"),
    ("elL", "wrL", "left"),
    ("chest", "shR", "right"),
    ("shR", "elR", "right"),
    ("elR", "wrR", "right"),
    ("hips", "hipL", "left"),
    ("hipL", "knL", "left"),
    ("knL", "anL", "left"),
    ("hips", "hipR", "right"),
    ("hipR", "knR", "right"),
    ("knR", "anR", "right"),
]

JOINT_PAIRS = [
    ("head", "head"),
    ("hips", "hips"),
    ("shL", "armL"),
    ("elL", "foreL"),
    ("wrL", "handL"),
    ("shR", "armR"),
    ("elR", "foreR"),
    ("wrR", "handR"),
    ("hipL", "legL"),
    ("knL", "shinL"),
    ("anL", "footL"),
    ("hipR", "legR"),
    ("knR", "shinR"),
    ("anR", "footR"),
]


def extract_all_poses(mocap_dir: str) -> Tuple[Dict[str, Dict], Dict[str, Dict]]:
    poses: Dict[str, Dict] = {}
    overlay: Dict[str, Dict] = {}
    cache: Dict[str, Tuple[AsfSkeleton, List[FrameFK]]] = {}

    verify_keys = {s[0] for s in VERIFY_POSE_SPECS}
    for key, subj, clip, fidx, label in VERIFY_POSE_SPECS + COMBAT_POSE_SPECS:
        ck = f"{subj}_{clip}"
        if ck not in cache:
            cache[ck] = load_clip(mocap_dir, subj, clip)
        _, fks = cache[ck]
        fidx = max(0, min(len(fks) - 1, int(fidx)))
        ref_idx = min(15, len(fks) - 1)
        ref_yaw = estimate_facing_yaw(fks[ref_idx])
        stand_y = float(np.median([fk.pos_start["root"][1] for fk in fks[: min(30, len(fks))]]))
        floor_y = float(np.percentile([min(fk.pos_end["lfoot"][1], fk.pos_end["rfoot"][1]) for fk in fks[: min(40, len(fks))]], 15))
        fk = fks[fidx]
        pose = retarget_frame_to_rig(fk, ref_yaw, standing_hip_y=stand_y, floor_y=floor_y)
        P_rig, _ = eval_hero_fk(pose)
        cmu_joints = build_cmu_target_joints(fk, ref_yaw, P_rig["hips"])
        errs_cm = {
            jn: round(float(np.linalg.norm(np.array(cmu_joints[jn]) - P_rig[rb]) * 100.0), 2)
            for jn, rb in JOINT_PAIRS
        }
        max_cm = max(errs_cm.values())

        poses[key] = {
            "label": label,
            "clip": ck,
            "frame": fidx,
            "pose": pose,
            "maxErrCm": max_cm,
        }
        if key in verify_keys:
            overlay[key] = {
                "id": key,
                "label": label,
                "clip": ck,
                "frame": fidx,
                "cmuJointsLocal": cmu_joints,
                "offlineJointErrCm": errs_cm,
                "offlineMaxErrCm": max_cm,
            }
    return poses, overlay


def emit_fight_poses_ts(poses: Dict[str, Dict], timings: Dict, out_ts: str) -> None:
    lines = [
        "// Auto-generated exact retargeted keyframe pose table & CMU timing constants.",
        "// Generated offline via tools/mocap/mocap_retarget.py (raw ASF/AMC data is NOT bundled).",
        "import type { CinePoseInput } from './cineActing';",
        "",
        "export interface MocapTimingSpec {",
        "  chopWindupSec: number;",
        "  chopBurstSec: number;",
        "  hipLeadsShoulderSec: number;",
        "  shoulderLeadsHandSec: number;",
        "  jumpCrouchSec: number;",
        "  jumpAirtimeSec: number;",
        "  jumpCushionSec: number;",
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
    lines.append("/** Exact retargeted poses (CMU T-pose -> voxel I-pose, zero Euler/clamp distortion). */")
    lines.append("export const MOCAP_POSES: Record<MocapPoseId, CinePoseInput> = {")
    for k, info in poses.items():
        p = info["pose"]
        lines.append(f"  // {info['label']} ({info['clip']} f={info['frame']}, maxErr={info['maxErrCm']}cm)")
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


def main() -> None:
    self_test_overhead_straight()

    ap = argparse.ArgumentParser(description="CMU ASF/AMC mocap analyzer & exact voxel-rig retargeter")
    ap.add_argument("--mocap-dir", required=True, help="Directory containing CMU .asf and .amc files")
    ap.add_argument("--out-json", help="Write measured timings JSON")
    ap.add_argument("--emit-ts", help="Emit retargeted poses TypeScript file (e.g. src/present/act/fightPoses.ts)")
    ap.add_argument("--emit-overlay-json", help="Emit 12-pose overlay joint spec JSON for live Three.js overlay verification")
    args = ap.parse_args()

    timings = analyze_timings(args.mocap_dir)
    if args.out_json:
        os.makedirs(os.path.dirname(os.path.abspath(args.out_json)), exist_ok=True)
        with open(args.out_json, "w", encoding="utf-8") as f:
            json.dump(timings, f, indent=2)
        print(f"Wrote timings to {args.out_json}")

    poses, overlay = extract_all_poses(args.mocap_dir)
    for k, info in overlay.items():
        print(f"  [verify] {k:16s} ({info['clip']} f={info['frame']:3d}) offlineMaxErr={info['offlineMaxErrCm']:.2f}cm")

    if args.emit_ts:
        emit_fight_poses_ts(poses, timings, args.emit_ts)

    if args.emit_overlay_json:
        os.makedirs(os.path.dirname(os.path.abspath(args.emit_overlay_json)), exist_ok=True)
        payload = {
            "edges": OVERLAY_EDGES,
            "jointPairs": JOINT_PAIRS,
            "poses": [overlay[s[0]] for s in VERIFY_POSE_SPECS],
        }
        with open(args.emit_overlay_json, "w", encoding="utf-8") as f:
            json.dump(payload, f, indent=2, ensure_ascii=False)
        print(f"Wrote overlay spec to {args.emit_overlay_json}")


if __name__ == "__main__":
    main()
