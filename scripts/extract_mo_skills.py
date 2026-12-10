#!/usr/bin/env python3
"""Extract official Asia zh_sg commander skill names and legendary talents from global.mo.

Usage:
  python scripts/extract_mo_skills.py "C:\\Users\\n'h\\Desktop\\global.mo"
"""

from __future__ import annotations

import json
import os
import re
import struct
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

sys.stdout.reconfigure(encoding="utf-8")

ROOT = Path(__file__).resolve().parent.parent
SCHEMA_PATH = ROOT / "src" / "data" / "skill-grid-schema.json"
OUT_SKILLS = ROOT / "src" / "data" / "skills.zh-sg.json"
OUT_SPECIALS = ROOT / "src" / "data" / "special-captains.json"
DEFAULT_MO = Path(os.path.expanduser("~")) / "Desktop" / "global.mo"


def parse_mo(path: Path) -> dict[str, str]:
    data = path.read_bytes()
    magic = struct.unpack("<I", data[:4])[0]
    endian = "<" if magic == 0x950412DE else ">"
    if struct.unpack(endian + "I", data[:4])[0] != 0x950412DE:
        raise ValueError(f"Invalid .mo file magic in {path}")
    _, _version, count, orig_off, trans_off = struct.unpack(endian + "5I", data[:20])
    out: dict[str, str] = {}
    for i in range(count):
        ol, oo = struct.unpack(endian + "2I", data[orig_off + i * 8 : orig_off + i * 8 + 8])
        tl, to = struct.unpack(endian + "2I", data[trans_off + i * 8 : trans_off + i * 8 + 8])
        k = data[oo : oo + ol].decode("utf-8", errors="replace")
        v = data[to : to + tl].decode("utf-8", errors="replace")
        out[k] = v
    return out


# All 13 nations' legendary + key seasoned captain profiles mapped to global.mo talent codes
SPECIAL_PROFILES_SPEC: list[dict[str, Any]] = [
    {
        "id": "halsey",
        "moCode": "PAW102",
        "nation": "usa",
        "rank": "legendary",
        "displayName": "★ 威廉·哈尔西",
        "matchPatterns": ["哈尔西", "Halsey"],
        "improvedSkills": [
            {"moKey": "IDS_SKILL_GM_SHELL_RELOAD", "shipClasses": ["Battleship", "Cruiser"], "bonusSummary": "切弹时间缩短强化至 -60%"},
            {"moKey": "IDS_SKILL_GM_TURN", "shipClasses": ["Battleship", "Cruiser", "Destroyer"], "bonusSummary": "主炮回转速度强化提升"},
        ],
    },
    {
        "id": "john_doe",
        "nation": "usa",
        "rank": "seasoned",
        "displayName": "☆ 多伊兄弟",
        "matchPatterns": ["多伊", "Doe"],
        "improvedSkills": [
            {"moKey": "IDS_SKILL_GM_SHELL_RELOAD", "shipClasses": ["Battleship", "Cruiser"], "bonusSummary": "切弹时间缩短强化至 -60%"},
            {"moKey": "IDS_SKILL_GM_TURN", "shipClasses": ["Battleship", "Cruiser", "Destroyer"], "bonusSummary": "主炮回转速度强化提升"},
        ],
    },
    {
        "id": "yamamoto",
        "moCode": "PJW018",
        "nation": "japan",
        "rank": "legendary",
        "displayName": "★ 山本五十六",
        "matchPatterns": ["山本五十六", "Yamamoto"],
        "improvedSkills": [
            {"moKey": "IDS_SKILL_GM_TURN", "shipClasses": ["Battleship", "Cruiser", "Destroyer"], "bonusSummary": "主炮回转速度强化提升"},
            {"moKey": "IDS_SKILL_DEFENSE_CRIT_PROBABILITY", "shipClasses": ["Battleship", "Destroyer", "Submarine"], "bonusSummary": "配件瘫痪风险降低强化至 -45%"},
        ],
    },
    {
        "id": "suzuki",
        "nation": "japan",
        "rank": "seasoned",
        "displayName": "☆ 铃木兄弟",
        "matchPatterns": ["铃木", "Suzuki"],
        "improvedSkills": [
            {"moKey": "IDS_SKILL_DEFENSE_HP", "shipClasses": ["Cruiser", "Destroyer", "Submarine"], "bonusSummary": "每级额外生命值强化提升"},
            {"moKey": "IDS_SKILL_DEFENSE_CRIT_PROBABILITY", "shipClasses": ["Battleship", "Destroyer", "Submarine"], "bonusSummary": "配件瘫痪风险降低强化至 -45%"},
        ],
    },
    {
        "id": "kuznetsov",
        "moCode": "PRW406",
        "nation": "ussr",
        "rank": "legendary",
        "displayName": "★ 尼古拉·库兹涅佐夫",
        "matchPatterns": ["库兹涅佐夫", "Kuznetsov"],
        "improvedSkills": [
            {"moKey": "IDS_SKILL_CONSUMABLES_RELOAD", "shipClasses": ["Battleship", "Cruiser", "Destroyer", "Submarine"], "bonusSummary": "消耗品装填缩短强化至 -10%"},
        ],
    },
    {
        "id": "znamensky",
        "nation": "ussr",
        "rank": "seasoned",
        "displayName": "☆ 兹纳缅斯基兄弟",
        "matchPatterns": ["兹纳缅斯基", "Znamensky"],
        "improvedSkills": [
            {"moKey": "IDS_SKILL_GM_TURN", "shipClasses": ["Battleship", "Cruiser", "Destroyer"], "bonusSummary": "主炮回转速度强化提升"},
            {"moKey": "IDS_SKILL_DEFENSE_CRIT_PROBABILITY", "shipClasses": ["Battleship", "Destroyer", "Submarine"], "bonusSummary": "配件瘫痪风险降低强化至 -45%"},
            {"moKey": "IDS_SKILL_DETECTION_TORPEDO_RANGE", "shipClasses": ["Battleship"], "bonusSummary": "警觉性鱼雷捕获强化提升"},
        ],
    },
    {
        "id": "lutjens",
        "moCode": "PGW103",
        "nation": "germany",
        "rank": "legendary",
        "displayName": "★ 君特·吕特晏斯",
        "matchPatterns": ["吕特晏斯", "Lütjens", "Lutjens"],
        "improvedSkills": [
            {"moKey": "IDS_SKILL_DEFENSE_CRIT_PROBABILITY", "shipClasses": ["Battleship", "Destroyer", "Submarine"], "bonusSummary": "预防性维护强化至 -45%"},
            {"moKey": "IDS_SKILL_GM_TURN", "shipClasses": ["Battleship", "Cruiser", "Destroyer"], "bonusSummary": "齿轮润滑转炮强化提升"},
            {"moKey": "IDS_SKILL_PLANES_SPEED", "shipClasses": ["AirCarrier"], "bonusSummary": "改进型引擎飞机速度强化至 +7.5%"},
        ],
    },
    {
        "id": "hipper",
        "nation": "germany",
        "rank": "seasoned",
        "displayName": "☆ 弗朗茨·冯·希佩尔",
        "matchPatterns": ["希佩尔", "Hipper"],
        "improvedSkills": [
            {"moKey": "IDS_SKILL_DETECTION_TORPEDO_RANGE", "shipClasses": ["Battleship"], "bonusSummary": "警觉性强化提升"},
            {"moKey": "IDS_SKILL_PLANES_DEFENSE_DAMAGE_BUBBLES", "shipClasses": ["AirCarrier"], "bonusSummary": "增强型飞机装甲强化提升"},
        ],
    },
    {
        "id": "cunningham",
        "moCode": "PBW100",
        "nation": "uk",
        "rank": "legendary",
        "displayName": "★ Andrew Cunningham",
        "matchPatterns": ["Cunningham", "康宁汉姆"],
        "improvedSkills": [
            {"moKey": "IDS_SKILL_CONSUMABLES_RELOAD", "shipClasses": ["Battleship", "Cruiser", "Destroyer", "Submarine"], "bonusSummary": "消耗品专员冷却强化提升"},
            {"moKey": "IDS_SKILL_PLANES_DEFENSE_DAMAGE_CONSTANT", "shipClasses": ["AirCarrier"], "bonusSummary": "飞机装甲持续防空减伤强化"},
        ],
    },
    {
        "id": "dunkirk",
        "nation": "uk",
        "rank": "seasoned",
        "displayName": "☆ Dunkirk 兄弟",
        "matchPatterns": ["Dunkirk", "敦刻尔克"],
        "improvedSkills": [
            {"moKey": "IDS_SKILL_CONSUMABLES_RELOAD", "shipClasses": ["Battleship", "Cruiser", "Destroyer", "Submarine"], "bonusSummary": "消耗品专员强化提升"},
            {"moKey": "IDS_SKILL_GM_TURN", "shipClasses": ["Battleship", "Cruiser", "Destroyer"], "bonusSummary": "齿轮润滑强化提升"},
        ],
    },
    {
        "id": "auboyneau",
        "moCode": "PFW405",
        "nation": "france",
        "rank": "legendary",
        "displayName": "★ Philippe Auboyneau",
        "matchPatterns": ["Auboyneau", "奥博诺"],
        "improvedSkills": [
            {"moKey": "IDS_SKILL_DEFENSE_HP", "shipClasses": ["Cruiser", "Destroyer", "Submarine"], "bonusSummary": "生存专家每级生命值强化提升"},
        ],
    },
    {
        "id": "honore",
        "nation": "france",
        "rank": "seasoned",
        "displayName": "☆ Honoré 兄弟",
        "matchPatterns": ["Honoré", "Honore"],
        "improvedSkills": [
            {"moKey": "IDS_SKILL_ARMAMENT_RELOAD_AA_DAMAGE", "shipClasses": ["Battleship", "Cruiser", "Destroyer"], "bonusSummary": "肾上腺素飙升强化至每 1% 血量 -0.25%"},
            {"moKey": "IDS_SKILL_GM_TURN", "shipClasses": ["Battleship", "Cruiser", "Destroyer"], "bonusSummary": "齿轮润滑强化提升"},
        ],
    },
    {
        "id": "sansonetti",
        "moCode": "PIW101",
        "nation": "italy",
        "rank": "legendary",
        "displayName": "★ Luigi Sansonetti",
        "matchPatterns": ["Sansonetti", "桑索内蒂"],
        "improvedSkills": [
            {"moKey": "IDS_SKILL_GM_SHELL_RELOAD", "shipClasses": ["Battleship", "Cruiser"], "bonusSummary": "火炮装填手切弹强化至 -60%"},
            {"moKey": "IDS_SKILL_TORPEDO_SPEED", "shipClasses": ["Cruiser", "Destroyer", "Submarine"], "bonusSummary": "鱼雷加速强化至 +7%"},
        ],
    },
    {
        "id": "bergamini",
        "nation": "italy",
        "rank": "seasoned",
        "displayName": "☆ Carlo Bergamini",
        "matchPatterns": ["Bergamini"],
        "improvedSkills": [
            {"moKey": "IDS_SKILL_DEFENCE_CRIT_FIRE_FLOODING", "shipClasses": ["Battleship"], "bonusSummary": "基本存活性修复加速强化"},
        ],
    },
    {
        "id": "sa_zhenbing",
        "moCode": "PZW426",
        "nation": "pan_asia",
        "rank": "legendary",
        "displayName": "★ 萨镇冰",
        "matchPatterns": ["萨镇冰"],
        "improvedSkills": [
            {"moKey": "IDS_SKILL_DETECTION_TORPEDO_RANGE", "shipClasses": ["Battleship"], "bonusSummary": "警觉性强化提升"},
            {"moKey": "IDS_SKILL_CONSUMABLES_DURATION", "shipClasses": ["Cruiser", "Destroyer"], "bonusSummary": "消耗品强化持续时间提升"},
            {"moKey": "IDS_SKILL_PLANES_DEFENSE_DAMAGE_BUBBLES", "shipClasses": ["AirCarrier"], "bonusSummary": "增强型飞机装甲强化提升"},
        ],
    },
    {
        "id": "rong",
        "nation": "pan_asia",
        "rank": "seasoned",
        "displayName": "☆ Dà / Quán Róng",
        "matchPatterns": ["Róng", "Rong"],
        "improvedSkills": [
            {"moKey": "IDS_SKILL_HE_FIRE_PROBABILITY", "shipClasses": ["Battleship", "Cruiser", "Destroyer"], "bonusSummary": "破坏专家起火率强化至 +1.5%"},
            {"moKey": "IDS_SKILL_DEFENSE_HP", "shipClasses": ["Cruiser", "Destroyer", "Submarine"], "bonusSummary": "生存专家强化提升"},
        ],
    },
    {
        "id": "swirski",
        "moCode": "PWW010",
        "nation": "europe",
        "rank": "legendary",
        "displayName": "★ Jerzy Świrski",
        "matchPatterns": ["Świrski", "Swirski"],
        "improvedSkills": [
            {"moKey": "IDS_SKILL_ARMAMENT_RELOAD_AA_DAMAGE", "shipClasses": ["Battleship", "Cruiser", "Destroyer"], "bonusSummary": "肾上腺素飙升强化至每 1% 血量 -0.25%"},
            {"moKey": "IDS_SKILL_TORPEDO_SPEED", "shipClasses": ["Cruiser", "Destroyer", "Submarine"], "bonusSummary": "鱼雷加速强化提升"},
        ],
    },
    {
        "id": "lisboa",
        "moCode": "PVW100",
        "nation": "pan_america",
        "rank": "legendary",
        "displayName": "★ Joaquim Marques Lisboa",
        "matchPatterns": ["Lisboa", "里斯本"],
        "improvedSkills": [
            {"moKey": "IDS_SKILL_TRIGGER_SPEED_BB", "shipClasses": ["Battleship"], "bonusSummary": "隐蔽加速航速强化至 +12.5%"},
            {"moKey": "IDS_SKILL_DETECTION_TORPEDO_RANGE", "shipClasses": ["Battleship"], "bonusSummary": "警觉性鱼雷捕获强化提升"},
            {"moKey": "IDS_SKILL_CONSUMABLES_RELOAD", "shipClasses": ["Battleship", "Cruiser", "Destroyer"], "bonusSummary": "消耗品专员强化提升"},
        ],
    },
    {
        "id": "helfrich",
        "moCode": "PHW100",
        "nation": "netherlands",
        "rank": "legendary",
        "displayName": "★ Conrad Helfrich",
        "matchPatterns": ["Helfrich", "赫尔弗里希"],
        "improvedSkills": [
            {"moKey": "IDS_SKILL_HE_FIRE_PROBABILITY", "shipClasses": ["Battleship", "Cruiser", "Destroyer"], "bonusSummary": "破坏专家强化提升"},
            {"moKey": "IDS_SKILL_AA_PRIORITYSECTOR_DAMAGE_CONSTANT", "shipClasses": ["Battleship", "Cruiser"], "bonusSummary": "集火训练防空与空袭强化"},
        ],
    },
    {
        "id": "de_ruyter",
        "nation": "netherlands",
        "rank": "seasoned",
        "displayName": "☆ Michiel de Ruyter",
        "matchPatterns": ["de Ruyter", "德·鲁伊特"],
        "improvedSkills": [
            {"moKey": "IDS_SKILL_HE_FIRE_PROBABILITY", "shipClasses": ["Battleship", "Cruiser", "Destroyer"], "bonusSummary": "破坏专家强化提升"},
            {"moKey": "IDS_SKILL_AA_PRIORITYSECTOR_DAMAGE_CONSTANT", "shipClasses": ["Battleship", "Cruiser"], "bonusSummary": "集火训练强化提升"},
        ],
    },
    {
        "id": "collins",
        "moCode": "PUW100",
        "nation": "commonwealth",
        "rank": "legendary",
        "displayName": "★ John Augustine Collins",
        "matchPatterns": ["Collins", "柯林斯"],
        "improvedSkills": [
            {"moKey": "IDS_SKILL_CONSUMABLES_DURATION", "shipClasses": ["Cruiser", "Destroyer"], "bonusSummary": "消耗品强化持续时间提升"},
            {"moKey": "IDS_SKILL_DEFENSE_HP", "shipClasses": ["Cruiser", "Destroyer"], "bonusSummary": "生存专家每级生命值强化提升"},
        ],
    },
    {
        "id": "cervera",
        "moCode": "PSW100",
        "nation": "spain",
        "rank": "legendary",
        "displayName": "★ Pascual Cervera y Topete",
        "matchPatterns": ["Pascual", "Cervera", "塞韦拉"],
        "improvedSkills": [
            {"moKey": "IDS_SKILL_GM_TURN", "shipClasses": ["Battleship", "Cruiser", "Destroyer"], "bonusSummary": "齿轮润滑主炮回转强化提升"},
            {"moKey": "IDS_SKILL_CONSUMABLES_RELOAD", "shipClasses": ["Battleship", "Cruiser", "Destroyer"], "bonusSummary": "消耗品专员强化提升"},
        ],
    },
]


def extract_talents(mo: dict[str, str], mo_code: str) -> list[dict[str, str]]:
    talent_name_keys = sorted(
        k for k in mo if re.match(rf"^IDS_TALENT_{re.escape(mo_code)}_\d+(_\d+)*$", k)
    )
    talents: list[dict[str, str]] = []
    for tk in talent_name_keys:
        reg = mo.get(f"{tk}_DESCRIPTION_BATTLE_GROUP_REGULAR", "").strip()
        ops = mo.get(f"{tk}_DESCRIPTION_BATTLE_GROUP_OPERATIONS", "").strip()
        talents.append(
            {
                "code": tk.replace("IDS_TALENT_", ""),
                "nameZh": mo[tk].strip(),
                "triggerRegular": reg,
                "triggerOperations": ops,
            }
        )
    return talents


def main() -> None:
    mo_path = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_MO
    if not mo_path.exists():
        raise FileNotFoundError(f"global.mo not found at {mo_path}")

    mo = parse_mo(mo_path)
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))

    skills_by_class: dict[str, list[dict[str, Any]]] = {}
    skills_by_id: dict[str, dict[str, Any]] = {}
    missing_keys: list[str] = []

    for ship_class, nodes in schema["grid"].items():
        class_list: list[dict[str, Any]] = []
        for item in nodes:
            mo_key = item["moKey"]
            if mo_key not in mo:
                missing_keys.append(mo_key)
                name_zh = item["shortZh"]
            else:
                name_zh = mo[mo_key].strip()

            desc_key = mo_key.replace("IDS_SKILL_", "IDS_SKILL_DESC_", 1)
            trig_key = f"{mo_key}_TRIGGER_DESC"
            mo_desc = (mo.get(desc_key, "").strip() or mo.get(trig_key, "").strip())

            node_id = f"{ship_class}:{mo_key}"
            node = {
                "id": node_id,
                "moKey": mo_key,
                "shipClass": ship_class,
                "row": item["row"],
                "col": item["col"],
                "cost": item["row"],
                "nameZh": name_zh,
                "shortZh": item["shortZh"],
                "moDesc": mo_desc,
                "effectSummary": item["effectSummary"],
                "category": item["category"],
            }
            class_list.append(node)
            skills_by_id[node_id] = node
        skills_by_class[ship_class] = class_list

    if missing_keys:
        raise RuntimeError(f"Some moKeys were not found in global.mo: {missing_keys}")

    now_iso = datetime.now(timezone.utc).isoformat()
    skills_payload = {
        "schemaVersion": schema["schemaVersion"],
        "moSource": mo_path.name,
        "generatedAt": now_iso,
        "notes": schema["notes"],
        "skillsByClass": skills_by_class,
        "skillsById": skills_by_id,
    }
    OUT_SKILLS.write_text(json.dumps(skills_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    profiles_out: list[dict[str, Any]] = []
    total_talents = 0
    for spec in SPECIAL_PROFILES_SPEC:
        talents = extract_talents(mo, spec["moCode"]) if spec.get("moCode") else []
        total_talents += len(talents)
        prof = {**spec, "talents": talents}
        profiles_out.append(prof)

    specials_payload = {
        "generatedAt": now_iso,
        "moSource": mo_path.name,
        "profiles": profiles_out,
    }
    OUT_SPECIALS.write_text(json.dumps(specials_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(f"Wrote {OUT_SKILLS} ({len(skills_by_id)} skills across 5 classes, 0 missing moKeys)")
    for cls, lst in skills_by_class.items():
        print(f"  {cls:12s}: {len(lst)} skills")
    print(f"Wrote {OUT_SPECIALS} ({len(profiles_out)} profiles, {total_talents} official talents extracted)")
    assert len(skills_by_id) == 119, f"Expected 119 official skills (24*4 + 23 SS), got {len(skills_by_id)}"
    assert total_talents >= 30, f"Expected >= 30 legendary talents, got {total_talents}"
    print("ALL SKILL & TALENT ASSERTIONS PASSED!")


if __name__ == "__main__":
    main()
