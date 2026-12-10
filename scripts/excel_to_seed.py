#!/usr/bin/env python3
"""Convert 舰长表格-亚服港口_new.xlsx into public/data/port-seed.json.

Guarantees:
- Preserves all 13 nations, 433 ships, 166 assigned ships, and audit records.
- Assigns stable unique IDs so duplicate captain names (e.g. 2x ✦ 刘备,
  2x ✦ Master of the Seven Seas) never collide.
- Merges dual-nation captains (e.g. ✦ 嫦娥 shared by pan_asia & japan) into a
  single synchronized Captain entity while updating ship references.
- Normalizes truncated captain name '★ Pascual ' -> '★ Pascual Cervera y Topete'
  (retaining excelName for round-trip compatibility).
"""

from __future__ import annotations

import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import openpyxl

sys.stdout.reconfigure(encoding="utf-8")

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_XLSX = ROOT / "舰长表格-亚服港口_new.xlsx"
OUTPUT_JSON = ROOT / "public" / "data" / "port-seed.json"

NATION_MAP: dict[str, str] = {
    "美国": "usa",
    "日本": "japan",
    "苏联": "ussr",
    "德国": "germany",
    "英国": "uk",
    "法国": "france",
    "意大利": "italy",
    "泛亚": "pan_asia",
    "欧洲": "europe",
    "泛美": "pan_america",
    "荷兰": "netherlands",
    "英联邦": "commonwealth",
    "西班牙": "spain",
}

CLASS_MAP: dict[str, str] = {
    "战列舰(BB)": "Battleship",
    "巡洋舰(CA/CL)": "Cruiser",
    "驱逐舰(DD)": "Destroyer",
    "航空母舰(CV)": "AirCarrier",
    "潜艇(SS)": "Submarine",
}

CLASS_ORDER = ["Battleship", "Cruiser", "Destroyer", "AirCarrier", "Submarine"]

CATEGORY_MAP: dict[str, str] = {
    "银币船": "silver",
    "金币船": "premium",
    "特种船": "special",
}

RANK_MAP: dict[str, str] = {
    "传奇": "legendary",
    "老练": "seasoned",
    "二次元/联动": "collab",
    "普通": "normal",
}

TIER_MAP: dict[str, int] = {
    "⭐(XI)": 11,
    "★": 11,
    "XI": 11,
    "X": 10,
    "IX": 9,
    "VIII": 8,
    "VII": 7,
    "VI": 6,
    "V": 5,
    "IV": 4,
    "III": 3,
    "II": 2,
    "I": 1,
}

# Known Excel truncation fixes: (nation, raw_excel_name) -> normalized display name
NAME_NORMALIZATION: dict[tuple[str, str], str] = {
    ("spain", "★ Pascual "): "★ Pascual Cervera y Topete",
}

# Match legendary / seasoned captains to special-captains.json profile IDs
SPECIAL_PROFILE_PATTERNS: list[tuple[str, str]] = [
    ("halsey", "哈尔西"),
    ("halsey", "Halsey"),
    ("john_doe", "多伊"),
    ("yamamoto", "山本五十六"),
    ("suzuki", "铃木"),
    ("kuznetsov", "库兹涅佐夫"),
    ("znamensky", "兹纳缅斯基"),
    ("lutjens", "吕特晏斯"),
    ("hipper", "希佩尔"),
    ("cunningham", "Cunningham"),
    ("dunkirk", "Dunkirk"),
    ("auboyneau", "Auboyneau"),
    ("honore", "Honoré"),
    ("sansonetti", "Sansonetti"),
    ("bergamini", "Bergamini"),
    ("sa_zhenbing", "萨镇冰"),
    ("rong", "Róng"),
    ("swirski", "Świrski"),
    ("lisboa", "Lisboa"),
    ("helfrich", "Helfrich"),
    ("de_ruyter", "de Ruyter"),
    ("collins", "Collins"),
    ("cervera", "Pascual"),
]

DUAL_NATION_HINTS: list[tuple[str, list[str]]] = [
    ("日本/泛亚通用", ["pan_asia", "japan"]),
]


def clean_str(val: Any) -> str:
    if val is None:
        return ""
    return str(val).strip()


def slugify(text: str) -> str:
    s = re.sub(r"[^a-zA-Z0-9\u4e00-\u9fff]+", "_", text.strip()).strip("_").lower()
    return s or "item"


def match_special_profile(name: str) -> str | None:
    for pid, kw in SPECIAL_PROFILE_PATTERNS:
        if kw.lower() in name.lower():
            return pid
    return None


def default_priority(rank: str, level: int | None) -> int:
    rank_base = {"legendary": 1000, "seasoned": 700, "collab": 400, "normal": 200}.get(rank, 200)
    return rank_base + (level or 0) * 10


def strip_tier_prefix(bound_text: str) -> str:
    # e.g. "⭐ 埃德加" -> "埃德加", "X 圣文森特" -> "圣文森特"
    return re.sub(r"^(⭐\(XI\)|⭐|★|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)\s*", "", bound_text.strip()).strip()


def build_presets() -> list[dict[str, Any]]:
    return [
        {
            "id": "preset_bb_survival",
            "name": "战列常规生存",
            "shipClass": "Battleship",
            "label": "传统战列",
            "skillIds": [
                "Battleship:IDS_SKILL_GM_SHELL_RELOAD",
                "Battleship:IDS_SKILL_GM_TURN",
                "Battleship:IDS_SKILL_ARMAMENT_RELOAD_AA_DAMAGE",
                "Battleship:IDS_SKILL_DEFENCE_CRIT_FIRE_FLOODING",
                "Battleship:IDS_SKILL_CONSUMABLES_CRASHCREW_REGENCREW_UPGRADE",
                "Battleship:IDS_SKILL_DETECTION_VISIBILITY_RANGE",
                "Battleship:IDS_SKILL_DEFENCE_FIRE_PROBABILITY",
            ],
            "description": "切弹+转炮+肾上腺素+基本存活性+紧急维修专家+隐蔽+防火 (21pt)",
            "builtin": True,
        },
        {
            "id": "preset_bb_secondary",
            "name": "战列副炮近战",
            "shipClass": "Battleship",
            "label": "副炮战列",
            "skillIds": [
                "Battleship:IDS_SKILL_DEFENSE_CRIT_PROBABILITY",
                "Battleship:IDS_SKILL_GM_TURN",
                "Battleship:IDS_SKILL_ATBA_RANGE",
                "Battleship:IDS_SKILL_ARMAMENT_RELOAD_AA_DAMAGE",
                "Battleship:IDS_SKILL_ATBA_ACCURACY",
                "Battleship:IDS_SKILL_TRIGGER_GM_ATBA_RELOAD_BB",
                "Battleship:IDS_SKILL_CONSUMABLES_CRASHCREW_REGENCREW_UPGRADE",
            ],
            "description": "预防+转炮+副炮射程+肾上腺素+手动副炮+近距离作战+紧急维修专家 (21pt)",
            "builtin": True,
        },
        {
            "id": "preset_ca_standard",
            "name": "巡洋通用公海/隐蔽",
            "shipClass": "Cruiser",
            "label": "普通巡洋",
            "skillIds": [
                "Cruiser:IDS_SKILL_GM_SHELL_RELOAD",
                "Cruiser:IDS_SKILL_DETECTION_AIMING",
                "Cruiser:IDS_SKILL_ARMAMENT_RELOAD_AA_DAMAGE",
                "Cruiser:IDS_SKILL_DEFENSE_HP",
                "Cruiser:IDS_SKILL_CONSUMABLES_ADDITIONAL",
                "Cruiser:IDS_SKILL_TRIGGER_GM_ATBA_RELOAD_CA",
                "Cruiser:IDS_SKILL_DETECTION_VISIBILITY_RANGE",
            ],
            "description": "切弹+优先目标+肾上腺素+生存专家+监督者+顶尖炮手+隐蔽 (20pt)",
            "builtin": True,
        },
        {
            "id": "preset_dd_torp",
            "name": "驱逐传统雷驱",
            "shipClass": "Destroyer",
            "label": "传统雷驱",
            "skillIds": [
                "Destroyer:IDS_SKILL_DEFENSE_CRIT_PROBABILITY",
                "Destroyer:IDS_SKILL_MANEUVERABILITY",
                "Destroyer:IDS_SKILL_TORPEDO_SPEED",
                "Destroyer:IDS_SKILL_DEFENSE_HP",
                "Destroyer:IDS_SKILL_TORPEDO_RELOAD",
                "Destroyer:IDS_SKILL_ARMAMENT_RELOAD_AA_DAMAGE",
                "Destroyer:IDS_SKILL_DETECTION_VISIBILITY_RANGE",
                "Destroyer:IDS_SKILL_DETECTION_DIRECTION",
            ],
            "description": "预防+背水一战+鱼雷加速+加血+鱼雷装填+肾上腺素+隐蔽+无线电定位 (21pt)",
            "builtin": True,
        },
        {
            "id": "preset_dd_gunboat",
            "name": "驱逐隐蔽炮驱",
            "shipClass": "Destroyer",
            "label": "炮驱",
            "skillIds": [
                "Destroyer:IDS_SKILL_DEFENSE_CRIT_PROBABILITY",
                "Destroyer:IDS_SKILL_MANEUVERABILITY",
                "Destroyer:IDS_SKILL_DEFENSE_HP",
                "Destroyer:IDS_SKILL_ARMAMENT_RELOAD_AA_DAMAGE",
                "Destroyer:IDS_SKILL_GM_RELOAD_AA_DAMAGE_CONSTANT",
                "Destroyer:IDS_SKILL_DETECTION_VISIBILITY_RANGE",
                "Destroyer:IDS_SKILL_TRIGGER_GM_RELOAD",
            ],
            "description": "预防+背水一战+加血+肾上腺素+主炮专员+隐蔽+无畏斗士 (20pt)",
            "builtin": True,
        },
    ]


def parse_audit(ws: openpyxl.worksheet.worksheet.Worksheet) -> dict[str, Any]:
    title = clean_str(ws.cell(1, 1).value)
    ts_match = re.search(r"(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})", title)
    source_ts = ts_match.group(1) if ts_match else ""
    summary_lines = [clean_str(ws.cell(r, 1).value) for r in range(2, 7) if clean_str(ws.cell(r, 1).value)]

    unmatched: list[dict[str, Any]] = []
    updated: list[dict[str, Any]] = []
    mode = None

    for r in range(7, ws.max_row + 1):
        c1 = clean_str(ws.cell(r, 1).value)
        c2 = clean_str(ws.cell(r, 2).value)
        c9 = clean_str(ws.cell(r, 9).value)
        if c1 == "系别" and c9 == "未录入原因":
            mode = "unmatched"
            continue
        if c1 == "系别" and c9 == "变更字段":
            mode = "updated"
            continue
        if not c1 or c1.startswith("已匹配的旧记录"):
            continue
        if mode == "unmatched":
            unmatched.append(
                {
                    "id": f"audit_unmatched_{len(unmatched) + 1}",
                    "nationLabel": c1,
                    "nation": NATION_MAP.get(c1),
                    "oldName": c2,
                    "oldTier": clean_str(ws.cell(r, 3).value),
                    "oldCategory": clean_str(ws.cell(r, 4).value),
                    "oldClass": clean_str(ws.cell(r, 5).value),
                    "oldCaptain": clean_str(ws.cell(r, 6).value),
                    "oldRole": clean_str(ws.cell(r, 7).value),
                    "oldNote": clean_str(ws.cell(r, 8).value),
                    "reason": c9,
                    "resolved": False,
                }
            )
        elif mode == "updated":
            updated.append(
                {
                    "id": f"audit_updated_{len(updated) + 1}",
                    "nationLabel": c1,
                    "nation": NATION_MAP.get(c1),
                    "oldName": c2,
                    "oldTier": clean_str(ws.cell(r, 3).value),
                    "oldCategory": clean_str(ws.cell(r, 4).value),
                    "oldClass": clean_str(ws.cell(r, 5).value),
                    "oldCaptain": clean_str(ws.cell(r, 6).value),
                    "clientName": clean_str(ws.cell(r, 7).value),
                    "newTierCategory": clean_str(ws.cell(r, 8).value),
                    "changedFields": c9,
                }
            )

    return {
        "sourceTimestamp": source_ts,
        "summaryLines": summary_lines,
        "unmatchedRecords": unmatched,
        "updatedRecords": updated,
    }


def main(xlsx_path: Path = DEFAULT_XLSX, output_path: Path = OUTPUT_JSON) -> None:
    wb = openpyxl.load_workbook(xlsx_path, data_only=True)

    overview_r2 = clean_str(wb["总览"].cell(2, 1).value)
    ts_m = re.search(r"(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})", overview_r2)
    port_updated_at = ts_m.group(1) if ts_m else ""

    captains: dict[str, dict[str, Any]] = {}
    ships: dict[str, dict[str, Any]] = {}

    # Track (nation, raw_excel_name) -> list of captain_ids (handles duplicates; Excel MATCH hits index 0)
    cap_lookup: dict[tuple[str, str], list[str]] = {}
    # Dual-nation merge tracker by canonical name (e.g. "✦ 嫦娥")
    dual_merged_by_name: dict[str, str] = {}

    raw_sheet_rows = 0

    for sheet_name, nation in NATION_MAP.items():
        if sheet_name not in wb.sheetnames:
            continue
        ws = wb[sheet_name]

        cap_header = ship_header = None
        for r in range(1, ws.max_row + 1):
            v1 = clean_str(ws.cell(r, 1).value)
            if v1 == "舰长名称":
                cap_header = r
            elif v1 == "战舰名称":
                ship_header = r

        if cap_header is None or ship_header is None:
            raise RuntimeError(f"Sheet {sheet_name} missing expected headers")

        # 1. Parse captains
        seen_name_count: dict[str, int] = {}
        for r in range(cap_header + 1, ship_header - 2):
            raw_val = ws.cell(r, 1).value
            if raw_val is None or str(raw_val).strip() == "":
                continue
            raw_excel_name = str(raw_val)  # keep trailing space for exact lookup match!
            raw_sheet_rows += 1

            display_name = NAME_NORMALIZATION.get((nation, raw_excel_name), raw_excel_name.strip())
            lvl_raw = ws.cell(r, 2).value
            level = int(lvl_raw) if isinstance(lvl_raw, (int, float)) else None
            rank = RANK_MAP.get(clean_str(ws.cell(r, 3).value), "normal")
            raw_bound = clean_str(ws.cell(r, 4).value)
            note = clean_str(ws.cell(r, 11).value)

            builds: dict[str, dict[str, Any]] = {}
            for idx, cls in enumerate(CLASS_ORDER):
                lbl = clean_str(ws.cell(r, 6 + idx).value)
                builds[cls] = {"label": lbl, "skillIds": []}

            # Check dual-nation captain hint
            dual_nations: list[str] | None = None
            for hint, nations_list in DUAL_NATION_HINTS:
                if hint in note:
                    dual_nations = list(nations_list)
                    break

            if dual_nations and display_name in dual_merged_by_name:
                # Merge into existing synchronized captain entity
                existing_id = dual_merged_by_name[display_name]
                existing = captains[existing_id]
                if nation not in existing["nations"]:
                    existing["nations"].append(nation)
                if existing["level"] is None and level is not None:
                    existing["level"] = level
                elif level is not None and existing["level"] is not None:
                    existing["level"] = max(existing["level"], level)
                for cls in CLASS_ORDER:
                    if not existing["builds"][cls]["label"] and builds[cls]["label"]:
                        existing["builds"][cls]["label"] = builds[cls]["label"]
                if len(note) > len(existing["note"]):
                    existing["note"] = note
                if not existing.get("rawBoundShipText") and raw_bound:
                    existing["rawBoundShipText"] = raw_bound
                existing["priorityWeight"] = default_priority(existing["rank"], existing["level"])
                cap_lookup.setdefault((nation, raw_excel_name), []).append(existing_id)
                continue

            seen_name_count[display_name] = seen_name_count.get(display_name, 0) + 1
            dup_idx = seen_name_count[display_name]
            cap_id = f"cap_{nation}_{slugify(display_name)}_{dup_idx}"

            nations_field = dual_nations if dual_nations else [nation]
            if nation not in nations_field:
                nations_field.insert(0, nation)

            cap_obj: dict[str, Any] = {
                "id": cap_id,
                "name": display_name,
                "nations": nations_field,
                "level": level,
                "rank": rank,
                "boundSilverShipId": None,
                "builds": builds,
                "priorityWeight": default_priority(rank, level),
                "pinned": rank == "legendary",
                "note": note,
            }
            if raw_excel_name != display_name:
                cap_obj["excelName"] = raw_excel_name
            if raw_bound:
                cap_obj["rawBoundShipText"] = raw_bound
            sp = match_special_profile(display_name)
            if sp:
                cap_obj["specialProfileId"] = sp

            captains[cap_id] = cap_obj
            cap_lookup.setdefault((nation, raw_excel_name), []).append(cap_id)
            if dual_nations:
                dual_merged_by_name[display_name] = cap_id

        # 2. Parse ships
        ship_name_count: dict[str, int] = {}
        nation_silver_by_name: dict[str, str] = {}

        for r in range(ship_header + 1, ws.max_row + 1):
            sname = clean_str(ws.cell(r, 1).value)
            if not sname:
                continue
            tier_str = clean_str(ws.cell(r, 2).value)
            tier = TIER_MAP.get(tier_str, 10)
            sclass = CLASS_MAP[clean_str(ws.cell(r, 3).value)]
            assigned_raw = ws.cell(r, 4).value
            category = CATEGORY_MAP[clean_str(ws.cell(r, 6).value)]
            role = clean_str(ws.cell(r, 8).value)
            upgrade_note = clean_str(ws.cell(r, 9).value)
            freq = clean_str(ws.cell(r, 10).value)
            if freq not in ("", "高频", "常规", "收藏"):
                freq = ""
            snote = clean_str(ws.cell(r, 11).value)

            ship_name_count[sname] = ship_name_count.get(sname, 0) + 1
            sid = f"ship_{nation}_{slugify(sname)}" + (
                f"_{ship_name_count[sname]}" if ship_name_count[sname] > 1 else ""
            )

            assigned_cap_id = None
            if assigned_raw is not None and str(assigned_raw).strip() != "":
                raw_key = str(assigned_raw)
                matches = cap_lookup.get((nation, raw_key)) or cap_lookup.get((nation, raw_key.strip()))
                if matches:
                    assigned_cap_id = matches[0]
                else:
                    raise RuntimeError(
                        f"Unmatched captain reference in {sheet_name} R{r}: ship={sname!r}, cap={raw_key!r}"
                    )

            ships[sid] = {
                "id": sid,
                "nation": nation,
                "name": sname,
                "tier": tier,
                "type": sclass,
                "category": category,
                "assignedCaptainId": assigned_cap_id,
                "role": role,
                "upgradeNote": upgrade_note,
                "frequency": freq,
                "note": snote,
            }
            if category == "silver":
                nation_silver_by_name[sname] = sid

        # 3. Link boundSilverShipId for captains of this nation
        for cap in captains.values():
            if nation not in cap["nations"]:
                continue
            raw_b = cap.get("rawBoundShipText", "")
            if raw_b and not cap["boundSilverShipId"]:
                target_name = strip_tier_prefix(raw_b)
                if target_name in nation_silver_by_name:
                    cap["boundSilverShipId"] = nation_silver_by_name[target_name]

    audit = parse_audit(wb["导入核对"]) if "导入核对" in wb.sheetnames else {
        "sourceTimestamp": "",
        "summaryLines": [],
        "unmatchedRecords": [],
        "updatedRecords": [],
    }

    seed = {
        "schemaVersion": 1,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "sourceFile": xlsx_path.name,
        "portUpdatedAt": port_updated_at,
        "captains": captains,
        "ships": ships,
        "presets": build_presets(),
        "audit": audit,
    }

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(seed, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Verification assertions
    assigned_ships = sum(1 for s in ships.values() if s["assignedCaptainId"] is not None)
    dual_caps = [c["name"] for c in captains.values() if len(c["nations"]) > 1]
    liubei_ids = [c["id"] for c in captains.values() if c["name"] == "✦ 刘备"]
    master_ids = [c["id"] for c in captains.values() if c["name"] == "✦ Master of the Seven Seas"]
    bound_linked = sum(1 for c in captains.values() if c["boundSilverShipId"] is not None)

    print(f"Wrote {output_path}")
    print(f"  Raw captain rows: {raw_sheet_rows} -> Unique entities: {len(captains)} (dual merged: {dual_caps})")
    print(f"  Ships: {len(ships)}, Assigned: {assigned_ships}, Bound silver linked: {bound_linked}")
    print(f"  Duplicate IDs check -> ✦ 刘备: {liubei_ids}, Master of the Seven Seas: {master_ids}")
    print(f"  Audit -> unmatched: {len(audit['unmatchedRecords'])}, updated: {len(audit['updatedRecords'])}")

    assert len(ships) == 433, f"Expected 433 ships, got {len(ships)}"
    assert assigned_ships == 166, f"Expected 166 assigned ships, got {assigned_ships}"
    assert len(captains) == 120, f"Expected 120 unique captain entities (121 - 1 dual merge), got {len(captains)}"
    assert len(liubei_ids) == 2 and liubei_ids[0] != liubei_ids[1]
    assert len(master_ids) == 2 and master_ids[0] != master_ids[1]
    assert any(c["name"] == "★ Pascual Cervera y Topete" for c in captains.values())
    print("ALL SEED ASSERTIONS PASSED!")


if __name__ == "__main__":
    main()
