#!/usr/bin/env python3
"""Honey Studio local server.

Serves the editor as a static web app and proxies the two March7thHoney
SRTools-compatible endpoints so the browser never has to deal with CORS:

    POST /sr-tools-export  (uid + password) -> current player data
    POST /sr-tools         (uid + password + data) -> replace avatar / relic /
                                                   light-cone state in game

Only the Python standard library is required.
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import os
import re
import shutil
import socket
import sqlite3
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parent  # folder that holds server.py/config.json/freesr-data.json
if getattr(sys, "frozen", False):
    # Launcher exe lives in the app root; program logic stays external in server/.
    APP_ROOT = Path(sys.executable).resolve().parent
    _resource_candidates = []
    if hasattr(sys, "_MEIPASS"):
        _resource_candidates.append(Path(sys._MEIPASS))
    _resource_candidates.append(APP_ROOT)
else:
    APP_ROOT = ROOT.parent if (ROOT.parent / "web").is_dir() and (ROOT.parent / "data").is_dir() else ROOT
    _resource_candidates = [APP_ROOT, ROOT]
BUNDLE_ROOT = next(
    (
        candidate
        for candidate in _resource_candidates
        if (candidate / "web").is_dir() and (candidate / "data").is_dir()
    ),
    APP_ROOT,
)
WEB_ROOT = BUNDLE_ROOT / "web"
DATA_ROOT = BUNDLE_ROOT / "data"
DEFAULT_CONFIG = {
    "march7th_server_dir": r"E:\StarRail5.0\CyreneLauncher\server",
    "march7th_url": "http://127.0.0.1:21000",
    "ppSR_dir": r"E:\StarRail5.0\ppSR\ppSR_REL_4.8.5X",
    "freesr_json_path": "",
}
CONFIG_PATH = ROOT / "config.json"
MAX_BODY_BYTES = 16 * 1024 * 1024

# Trailblazer (开拓者) forms share the avatar id range 8001-8012. March7thHoney
# exports all of their equipment with equip_avatar=8001, which makes every path's
# gear pile up on a single character in the editor. The known-good
# freesr-data.json next to this file tells us which Trailblazer form really owns
# each piece of equipment, so pulled data can be remapped before it is shown.
TRAILBLAZER_FIRST_ID = 8001
TRAILBLAZER_LAST_ID = 8012
TRAILBLAZER_REFERENCE_PATH = next(
    (
        path
        for path in (ROOT / "freesr-data.json", BUNDLE_ROOT / "freesr-data.json")
        if path.exists()
    ),
    ROOT / "freesr-data.json",
)
TRAILBLAZER_REFERENCE_LOCK = threading.Lock()

# Official-server showcase lookup (MiHoMo API). The base can be overridden with
# HONEY_MIHOMO_API for tests or a mirror.
MIHOMO_API_BASE = os.environ.get("HONEY_MIHOMO_API", "https://api.mihomo.me").rstrip("/")
UID_PATTERN = re.compile(r"^\d{5,12}$")
CATALOG_CACHE_LOCK = threading.Lock()
_CATALOG_CACHE: dict[str, Any] = {}


def load_config() -> dict[str, Any]:
    config = dict(DEFAULT_CONFIG)
    if CONFIG_PATH.exists():
        try:
            loaded = json.loads(CONFIG_PATH.read_text(encoding="utf-8-sig"))
            if isinstance(loaded, dict):
                config.update(loaded)
        except Exception as exc:  # noqa: BLE001 - a bad local config should not stop the UI
            print(f"[config] ignored {CONFIG_PATH.name}: {exc}")
    env_url = os.environ.get("HONEY_SERVER_URL")
    if env_url:
        config["march7th_url"] = env_url
    env_dir = os.environ.get("HONEY_SERVER_DIR")
    if env_dir:
        config["march7th_server_dir"] = env_dir
    env_freesr = os.environ.get("HONEY_FREESR_JSON")
    if env_freesr:
        config["freesr_json_path"] = env_freesr
    return config


CONFIG = load_config()


def normalize_base_url(value: str) -> str:
    value = (value or "").strip().rstrip("/")
    parsed = urllib.parse.urlparse(value)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("服务器地址必须以 http:// 或 https:// 开头")
    return value


def tcp_open(host: str, port: int, timeout: float = 0.6) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def server_is_online(base_url: str) -> bool:
    try:
        parsed = urllib.parse.urlparse(normalize_base_url(base_url))
        host = parsed.hostname or "127.0.0.1"
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
        return tcp_open(host, port)
    except Exception:  # noqa: BLE001
        return False


FREESR_WRITE_LOCK = threading.Lock()
EX_RANK_STATE_LOCK = threading.Lock()
EX_RANK_STATE_PATH = ROOT / ".cache" / "ex-rank-state.json"


def freesr_json_path() -> Path:
    """The local freesr-data.json that mirrors the latest game save."""
    configured = str(CONFIG.get("freesr_json_path") or "").strip()
    if configured:
        path = Path(configured).expanduser()
        if not path.is_absolute():
            path = ROOT / path
        return path.absolute()
    if getattr(sys, "frozen", False):
        return (ROOT / "freesr-data.json").absolute()
    server_dir = str(CONFIG.get("march7th_server_dir") or "").strip()
    if server_dir:
        return (Path(server_dir) / "Config" / "Json" / "freesr-data.json").absolute()
    return ROOT / "freesr-data.json"


def save_freesr_file(raw_body: str) -> dict[str, Any]:
    """Atomically replace the local freesr-data.json with a game export.

    The previous file is kept as <name>.bak. The caller decides whether the
    local copy should be refreshed (pull/sync) or left alone (verify-only).
    """
    target = freesr_json_path()
    info: dict[str, Any] = {"path": str(target), "updated": False, "error": None}
    try:
        payload = raw_body.encode("utf-8")
        with FREESR_WRITE_LOCK:
            target.parent.mkdir(parents=True, exist_ok=True)
            if target.exists():
                try:
                    if target.read_bytes() == payload:
                        info["up_to_date"] = True
                        return info
                except OSError:
                    pass
                backup = target.with_name(target.name + ".bak")
                shutil.copy2(target, backup)
                info["backup"] = str(backup)
            fd, temp_name = tempfile.mkstemp(
                prefix=target.name + ".", suffix=".tmp", dir=str(target.parent)
            )
            try:
                with os.fdopen(fd, "wb") as handle:
                    handle.write(payload)
                    handle.flush()
                    os.fsync(handle.fileno())
                os.replace(temp_name, target)
            except BaseException:
                try:
                    os.unlink(temp_name)
                except OSError:
                    pass
                raise
        info["updated"] = True
        info["bytes"] = len(payload)
    except Exception as exc:  # noqa: BLE001 - surface the reason to the editor
        info["error"] = f"{type(exc).__name__}: {exc}"
    return info


def _int_or_zero(value: Any) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return 0


def _is_trailblazer(value: Any) -> bool:
    number = _int_or_zero(value)
    return TRAILBLAZER_FIRST_ID <= number <= TRAILBLAZER_LAST_ID


def _relic_fingerprint(relic: dict[str, Any]) -> tuple:
    subs = []
    for sub in relic.get("sub_affixes") or []:
        if not isinstance(sub, dict):
            continue
        subs.append((
            _int_or_zero(sub.get("sub_affix_id")),
            _int_or_zero(sub.get("count")),
            _int_or_zero(sub.get("step")),
        ))
    subs.sort()
    return (
        _int_or_zero(relic.get("relic_id")),
        _int_or_zero(relic.get("level")),
        _int_or_zero(relic.get("main_affix_id")),
        tuple(subs),
    )


def _lightcone_fingerprint(lightcone: dict[str, Any]) -> tuple:
    return (
        _int_or_zero(lightcone.get("item_id")),
        _int_or_zero(lightcone.get("level")),
        _int_or_zero(lightcone.get("rank")),
        _int_or_zero(lightcone.get("promotion")),
    )


def _trailblazer_gear_collapsed(data: dict[str, Any]) -> bool:
    """True when one Trailblazer form has more gear than the game allows."""
    relic_counts: dict[int, int] = {}
    lightcone_counts: dict[int, int] = {}
    for relic in data.get("relics") or []:
        if isinstance(relic, dict) and _is_trailblazer(relic.get("equip_avatar")):
            owner = _int_or_zero(relic.get("equip_avatar"))
            relic_counts[owner] = relic_counts.get(owner, 0) + 1
    for lightcone in data.get("lightcones") or []:
        if isinstance(lightcone, dict) and _is_trailblazer(lightcone.get("equip_avatar")):
            owner = _int_or_zero(lightcone.get("equip_avatar"))
            lightcone_counts[owner] = lightcone_counts.get(owner, 0) + 1
    return any(count > 6 for count in relic_counts.values()) or any(
        count > 1 for count in lightcone_counts.values()
    )


def _load_trailblazer_reference() -> dict[tuple[str, tuple], deque[int]]:
    """Build equipment-owner queues from the known-good freesr-data.json."""
    try:
        reference = json.loads(TRAILBLAZER_REFERENCE_PATH.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        return {}
    if not isinstance(reference, dict):
        return {}
    queues: dict[tuple[str, tuple], deque[int]] = {}
    with TRAILBLAZER_REFERENCE_LOCK:
        for relic in reference.get("relics") or []:
            if isinstance(relic, dict) and _is_trailblazer(relic.get("equip_avatar")):
                key = ("relic", _relic_fingerprint(relic))
                queues.setdefault(key, deque()).append(_int_or_zero(relic.get("equip_avatar")))
        for lightcone in reference.get("lightcones") or []:
            if isinstance(lightcone, dict) and _is_trailblazer(lightcone.get("equip_avatar")):
                key = ("lightcone", _lightcone_fingerprint(lightcone))
                queues.setdefault(key, deque()).append(_int_or_zero(lightcone.get("equip_avatar")))
    return queues


def correct_trailblazer_equipment(data: dict[str, Any]) -> dict[str, Any]:
    """Restore the real Trailblazer owners on data pulled from March7thHoney.

    The server folds every Trailblazer form's gear onto 8001. Matching each
    piece against the reference save gives the right equip_avatar back without
    touching any other part of the pulled data. Returns a small status dict.
    """
    info: dict[str, Any] = {"applied": 0, "unmatched": 0}
    if not isinstance(data, dict) or not _trailblazer_gear_collapsed(data):
        return info
    queues = _load_trailblazer_reference()
    if not queues:
        info["error"] = f"缺少开拓者参考存档：{TRAILBLAZER_REFERENCE_PATH}"
        return info
    for relic in data.get("relics") or []:
        if not isinstance(relic, dict) or not _is_trailblazer(relic.get("equip_avatar")):
            continue
        bucket = queues.get(("relic", _relic_fingerprint(relic)))
        if bucket:
            relic["equip_avatar"] = bucket.popleft()
            info["applied"] += 1
        else:
            info["unmatched"] += 1
    for lightcone in data.get("lightcones") or []:
        if not isinstance(lightcone, dict) or not _is_trailblazer(lightcone.get("equip_avatar")):
            continue
        bucket = queues.get(("lightcone", _lightcone_fingerprint(lightcone)))
        if bucket:
            lightcone["equip_avatar"] = bucket.popleft()
            info["applied"] += 1
        else:
            info["unmatched"] += 1
    if info["applied"] or info["unmatched"]:
        print(
            f"[freesr] Trailblazer gear owners: fixed={info['applied']} "
            f"unmatched={info['unmatched']}"
        )
    return info


def normalize_pulled_data(data: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Apply known server-export quirk fixes to freshly pulled data.

    Skill-tree ids are intentionally left untouched: the server/game accept
    both the base and enhanced node ids exactly as exported, and rewriting
    them made characters such as Huohuo read as unlevelled in game.
    """
    return {
        "trailblazer_fix": correct_trailblazer_equipment(data),
    }


class UidImportError(Exception):
    """Friendly error raised while looking up an official UID."""

    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


def _catalog_file(name: str) -> Any:
    """Cached read of one of the JSON catalog files in data/."""
    with CATALOG_CACHE_LOCK:
        if name not in _CATALOG_CACHE:
            try:
                _CATALOG_CACHE[name] = json.loads((DATA_ROOT / name).read_text(encoding="utf-8-sig"))
            except (OSError, ValueError):
                _CATALOG_CACHE[name] = {}
        return _CATALOG_CACHE[name]


def _int_value(value: Any, default: int = 0) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        try:
            return int(float(value))
        except (TypeError, ValueError):
            return default


def _clamp_int(value: Any, low: int, high: int, default: int) -> int:
    return max(low, min(high, _int_value(value, default)))


def fetch_mihomo_profile(uid: str) -> dict[str, Any]:
    """Fetch a player's public showcase from the MiHoMo parsed API."""
    uid = str(uid or "").strip()
    if not UID_PATTERN.match(uid):
        raise UidImportError("请输入正确的正式服 UID（5–12 位数字）")
    url = f"{MIHOMO_API_BASE}/sr_info_parsed/{uid}?lang=chs"
    request = urllib.request.Request(url, headers={
        "User-Agent": "HoneyStudio/1.0 (local save editor)",
        "Accept": "application/json",
    })
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            raw = response.read(8 * 1024 * 1024 + 1)
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            raise UidImportError("没有找到该 UID 的公开角色数据：请确认 UID 正确，且玩家已开放角色展柜。", 404) from exc
        if exc.code == 429:
            raise UidImportError("MiHoMo 接口请求过于频繁，请稍等片刻再试。", 429) from exc
        detail = ""
        try:
            detail = upstream_message(exc.read().decode("utf-8", "replace"))
        except Exception:  # noqa: BLE001 - error body is best-effort only
            pass
        raise UidImportError(
            f"MiHoMo 接口返回 HTTP {exc.code}{('：' + detail) if detail else ''}",
            502,
        ) from exc
    except (urllib.error.URLError, socket.timeout, TimeoutError, ConnectionError) as exc:
        raise UidImportError(f"无法连接 MiHoMo 接口，请检查网络或系统代理后重试：{exc}", 502) from exc
    if len(raw) > 8 * 1024 * 1024:
        raise UidImportError("MiHoMo 返回的数据过大，已停止处理。", 502)
    try:
        data = json.loads(raw.decode("utf-8", "replace"))
    except json.JSONDecodeError as exc:
        raise UidImportError("MiHoMo 返回的数据不是有效 JSON。", 502) from exc
    if not isinstance(data, dict):
        raise UidImportError("MiHoMo 返回的数据格式不符合预期。", 502)
    return data


def _relic_affix_maps(
    piece: dict[str, Any],
    main_catalog: dict[str, Any],
    sub_catalog: dict[str, Any],
) -> tuple[dict[str, int], dict[str, int]]:
    """Map MiHoMo property names to Honey Studio affix ids for one relic piece."""
    main_group = (main_catalog.get(str(piece.get("main_affix_id"))) or {}).get("affixes") or {}
    sub_group = (sub_catalog.get(str(piece.get("sub_affix_id"))) or {}).get("affixes") or {}
    mains: dict[str, int] = {}
    subs: dict[str, int] = {}
    for item in main_group.values():
        if isinstance(item, dict) and item.get("property") and item.get("affix_id") is not None:
            mains[str(item["property"])] = _int_value(item["affix_id"])
    for item in sub_group.values():
        if isinstance(item, dict) and item.get("property") and item.get("affix_id") is not None:
            subs[str(item["property"])] = _int_value(item["affix_id"])
    return mains, subs


def convert_mihomo_character(character: dict[str, Any]) -> dict[str, Any]:
    """Convert one MiHoMo parsed character into Honey Studio (freesr) entries."""
    avatars_catalog = _catalog_file("avatars.json")
    relics_catalog = _catalog_file("relics.json")
    main_catalog = _catalog_file("relic-main-affixes.json")
    sub_catalog = _catalog_file("relic-sub-affixes.json")

    avatar_id = _int_value(character.get("id"))
    if avatar_id <= 0:
        raise ValueError("角色数据缺少有效 ID")
    meta = avatars_catalog.get(str(avatar_id)) or {}
    enhanced = bool(character.get("enhanced"))

    skills: dict[str, int] = {}
    for node in character.get("skill_trees") or []:
        if not isinstance(node, dict):
            continue
        node_id = str(node.get("id") or "")
        level = _int_value(node.get("level"))
        if node_id and level > 0:
            skills[node_id] = level
    if not skills:
        for skill in character.get("skills") or []:
            if not isinstance(skill, dict):
                continue
            skill_id = str(skill.get("id") or "")
            level = _int_value(skill.get("level"))
            if skill_id and level > 0:
                skills[skill_id] = level

    sp_max = meta.get("max_sp_enhanced") if enhanced and meta.get("max_sp_enhanced") else meta.get("max_sp")
    techniques = [
        _int_value(item.get("id"))
        for item in meta.get("technique_buff") or []
        if isinstance(item, dict) and item.get("id") is not None
    ]
    avatar = {
        "owner_uid": 0,
        "avatar_id": avatar_id,
        "data": {"rank": _clamp_int(character.get("rank"), 0, 6, 0), "skills": skills},
        "level": _clamp_int(character.get("level"), 1, 80, 80),
        "promotion": _clamp_int(character.get("promotion"), 0, 6, 0),
        "techniques": techniques,
        "sp_value": 0,
        "sp_max": _int_value(sp_max),
        "enhanced_id": 1 if enhanced else 0,
    }

    lightcone_entry = None
    lightcone = character.get("light_cone")
    if isinstance(lightcone, dict) and _int_value(lightcone.get("id")) > 0:
        lightcone_entry = {
            "level": _clamp_int(lightcone.get("level"), 1, 80, 80),
            "equip_avatar": avatar_id,
            "item_id": _int_value(lightcone.get("id")),
            "rank": _clamp_int(lightcone.get("rank"), 1, 5, 1),
            "promotion": _clamp_int(lightcone.get("promotion"), 0, 6, 0),
        }

    relic_entries = []
    for relic in character.get("relics") or []:
        if not isinstance(relic, dict):
            continue
        relic_id = _int_value(relic.get("id"))
        piece = relics_catalog.get(str(relic_id))
        if not piece:
            continue
        mains, subs = _relic_affix_maps(piece, main_catalog, sub_catalog)
        main_affix = relic.get("main_affix") if isinstance(relic.get("main_affix"), dict) else {}
        main_affix_id = mains.get(str(main_affix.get("type")))
        if main_affix_id is None:
            continue
        sub_affixes = []
        for sub in relic.get("sub_affix") or []:
            if not isinstance(sub, dict):
                continue
            sub_id = subs.get(str(sub.get("type")))
            if sub_id is None:
                continue
            sub_affixes.append({
                "sub_affix_id": sub_id,
                "count": _clamp_int(sub.get("count"), 1, 6, 1),
                "step": _clamp_int(sub.get("step"), 0, 5, 0),
            })
        relic_entries.append({
            "level": _clamp_int(relic.get("level"), 0, _int_value(piece.get("max_level"), 15), 0),
            "relic_id": relic_id,
            "main_affix_id": main_affix_id,
            "equip_avatar": avatar_id,
            "sub_affixes": sub_affixes,
        })

    lightcone_summary = None
    if isinstance(lightcone, dict) and lightcone.get("id"):
        lightcone_summary = {
            "id": str(lightcone.get("id")),
            "name": str(lightcone.get("name") or ""),
            "rank": _int_value(lightcone.get("rank"), 1),
        }
    return {
        "id": str(avatar_id),
        "name": str(character.get("name") or f"角色 {avatar_id}"),
        "rarity": _int_value(character.get("rarity"), _int_value(meta.get("rarity"), 5)),
        "rank": _clamp_int(character.get("rank"), 0, 6, 0),
        "level": _clamp_int(character.get("level"), 1, 80, 80),
        "promotion": _clamp_int(character.get("promotion"), 0, 6, 0),
        "enhanced": enhanced,
        "path": character.get("path") if isinstance(character.get("path"), dict) else {},
        "element": character.get("element") if isinstance(character.get("element"), dict) else {},
        "in_catalog": bool(meta),
        "lightcone": lightcone_summary,
        "relics": [
            {"id": str(relic.get("id")), "name": str(relic.get("name") or "")}
            for relic in character.get("relics") or []
            if isinstance(relic, dict) and relic.get("id")
        ],
        "freesr": {"avatar": avatar, "lightcone": lightcone_entry, "relics": relic_entries},
    }


def import_from_uid(uid: str) -> dict[str, Any]:
    """Look up an official UID and return selectable, converted characters."""
    profile = fetch_mihomo_profile(uid)
    player_raw = profile.get("player") if isinstance(profile.get("player"), dict) else {}
    characters_raw = profile.get("characters") if isinstance(profile.get("characters"), list) else []
    player = {
        "uid": str(player_raw.get("uid") or uid),
        "nickname": str(player_raw.get("nickname") or ""),
        "level": _int_value(player_raw.get("level")),
        "world_level": _int_value(player_raw.get("world_level")),
        "signature": str(player_raw.get("signature") or ""),
    }
    characters = []
    skipped = 0
    for character in characters_raw:
        if not isinstance(character, dict):
            skipped += 1
            continue
        try:
            characters.append(convert_mihomo_character(character))
        except Exception as exc:  # noqa: BLE001 - one bad character should not kill the lookup
            skipped += 1
            print(f"[uid] skipped character: {exc}")
    if not characters:
        raise UidImportError("没有解析到可导入的角色数据：请确认该玩家已公开展示角色。", 404)
    return {"player": player, "characters": characters, "skipped": skipped}


def read_accounts() -> list[dict[str, Any]]:
    """Return lightweight account hints for the connection dialog."""
    db_path = Path(CONFIG.get("march7th_server_dir", "")) / "Config" / "Database" / "March7thHoney.db"
    if not db_path.exists():
        return []
    con = None
    try:
        con = sqlite3.connect(db_path.as_uri() + "?mode=ro", uri=True, timeout=1.5)
        cur = con.cursor()
        cur.execute(
            "SELECT a.Uid, a.Username, p.Name, p.Level "
            "FROM Account a LEFT JOIN Player p ON p.Uid = a.Uid "
            "ORDER BY a.Uid LIMIT 20"
        )
        accounts = []
        for uid, username, nickname, level in cur.fetchall():
            accounts.append({
                "uid": int(uid),
                "username": username or "",
                "nickname": nickname or "",
                "level": int(level or 0),
            })
        return accounts
    except sqlite3.Error as exc:
        print(f"[db] account hint unavailable: {exc}")
        return []
    finally:
        if con is not None:
            con.close()


def ppsr_sample_path() -> Path:
    base = Path(CONFIG.get("ppSR_dir", ""))
    return base / "misc" / "freesr-data.json"


def catalog_version() -> str:
    try:
        version = json.loads((DATA_ROOT / "version.json").read_text(encoding="utf-8"))
        return str(version.get("version", ""))
    except Exception:  # noqa: BLE001
        return ""


def app_info() -> dict[str, Any]:
    base_url = str(CONFIG.get("march7th_url", ""))
    sample = ppsr_sample_path()
    freesr_path = freesr_json_path()
    return {
        "app": "Honey Studio",
        "version": 1,
        "catalog_version": catalog_version(),
        "march7th_url": base_url,
        "server_online": server_is_online(base_url),
        "server_dir": str(CONFIG.get("march7th_server_dir", "")),
        "db_available": (Path(CONFIG.get("march7th_server_dir", "")) / "Config" / "Database" / "March7thHoney.db").exists(),
        "accounts": read_accounts(),
        "ppSR_sample_available": sample.exists(),
        "freesr_json_path": str(freesr_path),
        "freesr_json_exists": freesr_path.exists(),
    }


def decode_body(raw: bytes) -> str:
    for encoding in ("utf-8-sig", "utf-8", "gb18030"):
        try:
            return raw.decode(encoding)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", "replace")


def upstream_message(body: str) -> str:
    """Extract a short human-readable message from March7thHoney errors."""
    text = (body or "").strip()
    if not text:
        return "服务器没有返回错误信息"
    try:
        obj = json.loads(text)
        if isinstance(obj, dict):
            for key in ("message", "msg", "error", "detail", "title"):
                value = obj.get(key)
                if isinstance(value, str) and value.strip():
                    return value.strip()
            if isinstance(obj.get("data"), dict):
                inner = obj["data"]
                for key in ("message", "msg", "error"):
                    if isinstance(inner.get(key), str) and inner[key].strip():
                        return inner[key].strip()
        elif isinstance(obj, str):
            return obj
    except Exception:  # noqa: BLE001
        pass
    # HTML error pages: keep it readable instead of dumping markup.
    import re
    stripped = re.sub(r"<[^>]+>", " ", text)
    stripped = re.sub(r"\s+", " ", stripped).strip()
    return stripped[:500] or "未知错误"


def friendly_error(message: str, status: int) -> str:
    msg = (message or "").strip()
    lower = msg.lower()
    if "player offline" in lower:
        return "游戏角色不在线：请先启动游戏并登录角色，再拉取或同步。"
    if "uid not found" in lower:
        return "服务器里找不到这个 UID，请检查账号编号。"
    if "username field" in lower and "uid" in lower:
        return "UID 必须是数字（比如 10001）。"
    if "invalid username or password" in lower or "invalid password" in lower or "credentials" in lower:
        return "账号或密码不正确。请填游戏账号密码，不是昔涟启动器的密码。"
    if "unauthorized" in lower:
        return "账号验证失败，请检查密码。"
    if "locked" in lower:
        return "存档正在被占用，请稍后重试。"
    if status == 404:
        return "这个地址没有可用的 SRTools 导入接口，请确认是三月七蜂蜜 4.8.51 测试服。"
    if status == 503:
        return "没有连接到三月七蜂蜜服务端，请先启动昔涟启动器并进入游戏。"
    return msg


def post_upstream(
    url: str,
    payload: dict[str, Any],
    timeout: float = 25.0,
    headers: dict[str, str] | None = None,
) -> tuple[int, str, str]:
    """POST JSON to the game server. Returns (status, body text, content type)."""
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    request_headers = {
        "Content-Type": "application/json; charset=utf-8",
        "Accept": "application/json, text/plain",
        "User-Agent": "HoneyStudio/1.0",
    }
    if headers:
        request_headers.update(headers)
    request = urllib.request.Request(
        url,
        data=data,
        method="POST",
        headers=request_headers,
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.status, decode_body(response.read()), response.headers.get("Content-Type", "")
    except urllib.error.HTTPError as exc:
        return exc.code, decode_body(exc.read()), exc.headers.get("Content-Type", "")
    except (urllib.error.URLError, socket.timeout, TimeoutError, ConnectionError) as exc:
        reason = getattr(exc, "reason", exc)
        raise ConnectionError(str(reason)) from exc


def ex_rank_definitions() -> dict[str, list[int]]:
    """Known 奇缘星魂 (EX rank) ids per avatar, keyed by path avatar id."""
    result: dict[str, list[int]] = {}
    try:
        raw = json.loads((DATA_ROOT / "ex-ranks.json").read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        return result
    if not isinstance(raw, dict):
        return result
    for avatar_id, items in raw.items():
        if not isinstance(items, list):
            continue
        ids: list[int] = []
        for item in items:
            if not isinstance(item, dict):
                continue
            try:
                rank_id = int(item.get("id"))
            except (TypeError, ValueError):
                continue
            if rank_id > 0 and rank_id not in ids:
                ids.append(rank_id)
        if ids:
            result[str(avatar_id)] = ids
    return result


def march7th_db_path() -> Path:
    return Path(str(CONFIG.get("march7th_server_dir") or "")) / "Config" / "Database" / "March7thHoney.db"


def decode_ex_rank_blob(blob: Any) -> dict[int, list[int]] | None:
    """Decode March7thHoney's MemoryPack Dictionary<int, List<int>> ExRankIds blob."""
    if blob is None:
        return {}
    if isinstance(blob, memoryview):
        blob = blob.tobytes()
    if not isinstance(blob, (bytes, bytearray)):
        return None
    raw = bytes(blob)
    if not raw:
        return {}
    if len(raw) < 4:
        return None
    count = int.from_bytes(raw[0:4], "little", signed=True)
    if count < 0 or count > 10000:
        return None
    offset = 4
    result: dict[int, list[int]] = {}
    for _ in range(count):
        if offset + 4 > len(raw):
            return None
        avatar_id = int.from_bytes(raw[offset:offset + 4], "little", signed=True)
        offset += 4
        if offset + 4 > len(raw):
            return None
        size = int.from_bytes(raw[offset:offset + 4], "little", signed=True)
        offset += 4
        if size < 0 or size > 1000 or offset + size * 4 > len(raw):
            return None
        values = [
            int.from_bytes(raw[offset + index * 4:offset + index * 4 + 4], "little", signed=True)
            for index in range(size)
        ]
        offset += size * 4
        result[avatar_id] = values
    if offset != len(raw):
        return None
    return result


def read_ex_ranks_from_db(uid: int) -> dict[int, list[int]] | None:
    """Return {base_avatar_id: [ex_rank_id, ...]} from the game database, when readable."""
    db_path = march7th_db_path()
    if not db_path.exists():
        return None
    con = None
    try:
        con = sqlite3.connect(db_path.as_uri() + "?mode=ro", uri=True, timeout=1.5)
        cur = con.cursor()
        cur.execute("SELECT ExRankIds FROM Avatar WHERE Uid = ?", (int(uid),))
        row = cur.fetchone()
        if row is None:
            return {}
        return decode_ex_rank_blob(row[0])
    except (sqlite3.Error, OSError, ValueError):
        return None
    finally:
        if con is not None:
            con.close()


def _read_ex_state_file_unlocked() -> dict[str, Any]:
    try:
        raw = json.loads(EX_RANK_STATE_PATH.read_text(encoding="utf-8-sig"))
        return raw if isinstance(raw, dict) else {}
    except (OSError, ValueError):
        return {}


def _clean_ex_map(raw_map: dict[str, Any], definitions: dict[str, list[int]]) -> dict[str, list[int]]:
    cleaned: dict[str, list[int]] = {}
    for avatar_id, allowed_ids in definitions.items():
        raw_values = raw_map.get(avatar_id, [])
        if not isinstance(raw_values, (list, tuple)):
            raw_values = []
        allowed = set(allowed_ids)
        values: list[int] = []
        for value in raw_values:
            try:
                rank_id = int(value)
            except (TypeError, ValueError):
                continue
            if rank_id in allowed and rank_id not in values:
                values.append(rank_id)
        cleaned[avatar_id] = values
    return cleaned


def resolve_ex_rank_state(uid: str | int) -> tuple[dict[str, list[int]], bool]:
    """Resolve EX rank state from the game DB, falling back to a freshly synced sidecar.

    The sidecar is written immediately after HoneyStudio applies commands, because the
    game server persists its in-memory AvatarData to SQLite asynchronously.
    """
    definitions = ex_rank_definitions()
    if not definitions:
        return {}, False

    db_map = read_ex_ranks_from_db(int(uid))
    db_path = march7th_db_path()
    try:
        db_mtime = db_path.stat().st_mtime if db_map is not None and db_path.exists() else 0.0
    except OSError:
        db_mtime = 0.0

    entry: dict[str, Any] | None = None
    with EX_RANK_STATE_LOCK:
        raw_file = _read_ex_state_file_unlocked()
    candidate = raw_file.get(str(uid))
    if isinstance(candidate, dict):
        entry = candidate
    side_avatars = entry.get("avatars") if isinstance(entry, dict) else None
    try:
        side_time = float(entry.get("updated") or 0) if isinstance(entry, dict) else 0.0
    except (TypeError, ValueError):
        side_time = 0.0

    if isinstance(side_avatars, dict) and (db_map is None or side_time > db_mtime):
        return _clean_ex_map(side_avatars, definitions), True
    if db_map is not None:
        return _clean_ex_map({str(key): value for key, value in db_map.items()}, definitions), True
    if isinstance(side_avatars, dict):
        return _clean_ex_map(side_avatars, definitions), True
    return {avatar_id: [] for avatar_id in definitions}, False


def inject_ex_rank_state(data: dict[str, Any], uid: str | int) -> bool:
    """Add/clear data.ex_rank_id_list on exported avatars using known game state."""
    avatars = data.get("avatars")
    if not isinstance(avatars, dict):
        return False
    state, authoritative = resolve_ex_rank_state(uid)
    if not authoritative:
        return False
    changed = False
    for avatar_id, rank_ids in state.items():
        entry = avatars.get(avatar_id)
        if not isinstance(entry, dict):
            continue
        avatar_data = entry.get("data")
        if not isinstance(avatar_data, dict):
            if not rank_ids:
                continue
            avatar_data = {}
            entry["data"] = avatar_data
        desired = [int(value) for value in rank_ids]
        if desired:
            if avatar_data.get("ex_rank_id_list") != desired:
                avatar_data["ex_rank_id_list"] = desired
                changed = True
        elif "ex_rank_id_list" in avatar_data:
            del avatar_data["ex_rank_id_list"]
            changed = True
    return changed


def save_ex_rank_sidecar(uid: str | int, updates: dict[str, list[int]]) -> None:
    if not updates:
        return
    with EX_RANK_STATE_LOCK:
        raw = _read_ex_state_file_unlocked()
        entry = raw.get(str(uid)) if isinstance(raw.get(str(uid)), dict) else {}
        avatars = entry.get("avatars") if isinstance(entry.get("avatars"), dict) else {}
        avatars = dict(avatars)
        for avatar_id, rank_ids in updates.items():
            avatars[str(avatar_id)] = [int(value) for value in rank_ids]
        raw[str(uid)] = {"updated": time.time(), "avatars": avatars}
        try:
            EX_RANK_STATE_PATH.parent.mkdir(parents=True, exist_ok=True)
            temp_path = EX_RANK_STATE_PATH.with_name(EX_RANK_STATE_PATH.name + ".tmp")
            temp_path.write_text(json.dumps(raw, ensure_ascii=False, indent=2), encoding="utf-8")
            os.replace(temp_path, EX_RANK_STATE_PATH)
        except OSError as exc:
            print(f"[ex-rank] sidecar write failed: {exc}")


def _console_error_message(payload: Any, status: int, fallback: str) -> str:
    if isinstance(payload, dict):
        for key in ("message", "msg", "error"):
            value = payload.get(key)
            if isinstance(value, str) and value.strip():
                return value.strip()
    return fallback or f"HTTP {status}"


def player_console_login(base_url: str, uid: str, password: str) -> str:
    status, body, _ = post_upstream(
        f"{base_url}/player/login",
        {
            "identifier": uid,
            "username": uid,
            "uid": uid,
            "password": password,
            "remember": False,
        },
        timeout=30,
    )
    try:
        payload = json.loads(body)
    except json.JSONDecodeError:
        raise ValueError(_console_error_message(None, status, upstream_message(body)))
    code = payload.get("retcode", payload.get("code")) if isinstance(payload, dict) else None
    if not (200 <= status < 300) or (code is not None and int(code) != 0):
        raise ValueError(_console_error_message(payload, status, upstream_message(body)))
    data = payload.get("data") if isinstance(payload, dict) else None
    token = data.get("token") if isinstance(data, dict) else None
    if not token and isinstance(payload, dict):
        token = payload.get("token")
    if not token:
        raise ValueError("玩家控制台登录没有返回会话 token")
    return str(token)


def player_console_exec(
    base_url: str,
    command: str,
    uid: str,
    password: str,
    token: str | None = None,
) -> str:
    payload: dict[str, Any] = {"command": command, "username": uid, "uid": uid, "identifier": uid}
    if token:
        payload["token"] = token
    else:
        payload["password"] = password
    auth_headers = {"Authorization": f"Bearer {token}"} if token else None
    status, body, _ = post_upstream(f"{base_url}/player/exec", payload, timeout=30, headers=auth_headers)
    try:
        result = json.loads(body)
    except json.JSONDecodeError:
        result = None
    code = result.get("retcode", result.get("code")) if isinstance(result, dict) else None
    success = 200 <= status < 300 and (code is None or int(code) == 0)
    if not success:
        raise ValueError(_console_error_message(result, status, upstream_message(body)))
    if isinstance(result, dict):
        output = result.get("output")
        if isinstance(output, str):
            return output
        data = result.get("data")
        if isinstance(data, str):
            return data
    return ""


def player_console_logout(base_url: str, token: str) -> None:
    try:
        post_upstream(
            f"{base_url}/player/logout",
            {"token": token},
            timeout=10,
            headers={"Authorization": f"Bearer {token}"},
        )
    except Exception:  # noqa: BLE001 - best-effort cleanup
        pass


def sync_ex_ranks_to_game(uid: str, password: str, base_url: str, data: dict[str, Any]) -> dict[str, Any]:
    """Apply EX rank on/off through March7thHoney's player console.

    /sr-tools intentionally only imports the historical avatar fields and ignores
    data.ex_rank_id_list. The console `/set <avatar> plus on|off` command is the
    server's supported way to mutate the separate ExRankIds sidecar state.
    """
    definitions = ex_rank_definitions()
    avatars = data.get("avatars")
    result: dict[str, Any] = {"ok": True, "applied": [], "errors": [], "mode": ""}
    if not definitions or not isinstance(avatars, dict):
        return result

    targets: dict[str, bool] = {}
    for avatar_id, rank_ids in definitions.items():
        entry = avatars.get(avatar_id)
        if not isinstance(entry, dict):
            continue
        raw_ids = entry.get("data", {}).get("ex_rank_id_list") if isinstance(entry.get("data"), dict) else None
        allowed = set(rank_ids)
        enabled = False
        if isinstance(raw_ids, (list, tuple)):
            for value in raw_ids:
                try:
                    if int(value) in allowed:
                        enabled = True
                        break
                except (TypeError, ValueError):
                    continue
        targets[avatar_id] = enabled
    if not targets:
        return result

    token: str | None = None
    login_error: str | None = None
    try:
        token = player_console_login(base_url, uid, password)
        result["mode"] = "console-token"
    except Exception as exc:  # noqa: BLE001 - fall back to legacy player/exec credentials
        login_error = str(exc)

    updates: dict[str, list[int]] = {}
    for avatar_id, enabled in targets.items():
        command = f"/set {avatar_id} plus {'on' if enabled else 'off'}"
        try:
            player_console_exec(base_url, command, uid, password, token=token)
            result["applied"].append(avatar_id)
            updates[avatar_id] = list(definitions[avatar_id]) if enabled else []
        except Exception as exc:  # noqa: BLE001
            detail = str(exc)
            if token is None and login_error:
                detail = f"{login_error}; {detail}"
            result["errors"].append(f"{avatar_id}: {detail[:300]}")
            result["ok"] = False

    if token:
        player_console_logout(base_url, token)
        result["mode"] = "console-token"
    elif not login_error:
        result["mode"] = "console-password"
    else:
        result["mode"] = "console-password-fallback"

    if updates:
        save_ex_rank_sidecar(uid, updates)
    return result


def reload_freesr_and_save(uid: str, password: str, base_url: str) -> dict[str, Any]:
    """Re-read the post-sync game save and mirror it to freesr-data.json."""
    target = freesr_json_path()
    try:
        status, body, _ = post_upstream(
            f"{base_url}/sr-tools-export",
            {"username": uid, "password": password},
        )
    except Exception as exc:  # noqa: BLE001 - the import itself already succeeded
        return {"path": str(target), "updated": False, "error": f"重读游戏存档失败：{exc}"}
    if not (200 <= status < 300):
        return {
            "path": str(target),
            "updated": False,
            "error": f"重读游戏存档失败：{friendly_error(upstream_message(body), status)}",
        }
    try:
        data = json.loads(body)
    except json.JSONDecodeError:
        return {"path": str(target), "updated": False, "error": "重读游戏存档失败：返回内容不是有效 JSON"}
    if not isinstance(data, dict) or "avatars" not in data:
        return {"path": str(target), "updated": False, "error": "重读游戏存档失败：存档格式不符合预期"}
    fix_info = normalize_pulled_data(data)
    changed = bool(fix_info["trailblazer_fix"].get("applied"))
    if inject_ex_rank_state(data, uid):
        changed = True
    if changed:
        body = json.dumps(data, ensure_ascii=False)
    return save_freesr_file(body)


def validate_credentials(payload: dict[str, Any]) -> tuple[str, str, str]:
    uid = str(payload.get("uid", "")).strip()
    password = str(payload.get("password", ""))
    if not uid.isdigit() or int(uid) <= 0:
        raise ValueError("请填写数字 UID")
    if not password:
        raise ValueError("请填写游戏账号密码")
    base_url = normalize_base_url(str(payload.get("server_url") or CONFIG.get("march7th_url", "")))
    return uid, password, base_url


class Handler(BaseHTTPRequestHandler):
    server_version = "HoneyStudio/1.0"
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args: Any) -> None:
        # Keep the local console readable and never log request bodies.
        if self.path.startswith("/api/"):
            sys.stdout.write(f"[api] {fmt % args}\n")
            sys.stdout.flush()

    # ---------------- basic response helpers ----------------
    def send_json(self, status: int, obj: Any) -> None:
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def send_file(self, path: Path, cache: bool = False) -> None:
        try:
            data = path.read_bytes()
        except OSError:
            self.send_error(404)
            return
        mime = mimetypes.guess_type(str(path))[0] or "application/octet-stream"
        if path.suffix.lower() == ".webp":
            mime = "image/webp"
        elif path.suffix.lower() == ".js":
            mime = "text/javascript"
        elif path.suffix.lower() == ".css":
            mime = "text/css"
        if mime.startswith("text/") or mime in ("application/json", "application/javascript", "text/javascript"):
            mime += "; charset=utf-8"
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "public, max-age=86400" if cache else "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def read_json_body(self) -> dict[str, Any]:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if length <= 0:
            return {}
        if length > MAX_BODY_BYTES:
            raise ValueError("请求数据太大")
        raw = self.rfile.read(length)
        try:
            payload = json.loads(decode_body(raw))
        except json.JSONDecodeError as exc:
            raise ValueError(f"请求不是有效的 JSON：{exc.msg}") from exc
        if not isinstance(payload, dict):
            raise ValueError("请求格式不正确")
        return payload

    # ---------------- routes ----------------
    def do_GET(self) -> None:  # noqa: N802
        path = urllib.parse.urlparse(self.path).path
        if path == "/api/info":
            self.send_json(200, app_info())
            return
        if path == "/api/ppsr/sample":
            self.handle_ppsr_sample()
            return
        if path == "/api/health":
            self.send_json(200, {"ok": True})
            return
        if path.startswith("/api/"):
            self.send_json(404, {"ok": False, "error": "未知接口"})
            return
        self.handle_static(path)

    def do_POST(self) -> None:  # noqa: N802
        path = urllib.parse.urlparse(self.path).path
        try:
            if path == "/api/march7th/export":
                self.handle_export()
            elif path == "/api/march7th/sync":
                self.handle_sync()
            elif path == "/api/import/uid":
                self.handle_uid_import()
            else:
                self.send_json(404, {"ok": False, "error": "未知接口"})
        except ValueError as exc:
            self.send_json(400, {"ok": False, "error": str(exc)})
        except Exception as exc:  # noqa: BLE001 - keep the tool alive and readable
            print(f"[error] {self.path}: {exc}")
            self.send_json(500, {"ok": False, "error": f"内部错误：{exc}"})

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()

    # ---------------- API implementations ----------------
    def handle_static(self, path: str) -> None:
        if path in ("/", ""):
            self.send_file(WEB_ROOT / "index.html")
            return
        decoded = urllib.parse.unquote(path)
        rel = decoded.lstrip("/")
        if decoded.startswith("/data/"):
            base = DATA_ROOT
            rel = decoded[len("/data/"):]
            cache = True
        else:
            base = WEB_ROOT
            cache = "/assets/" in path or "/vendor/" in path
        target = (base / rel).resolve()
        try:
            target.relative_to(base.resolve())
        except ValueError:
            self.send_error(403)
            return
        if target.is_dir():
            target = target / "index.html"
        if not target.is_file():
            self.send_error(404)
            return
        self.send_file(target, cache=cache)

    def handle_ppsr_sample(self) -> None:
        sample = ppsr_sample_path()
        if not sample.exists():
            self.send_json(404, {"ok": False, "error": "没有找到 ppSR 的 freesr-data.json"})
            return
        try:
            data = json.loads(sample.read_text(encoding="utf-8-sig"))
        except Exception as exc:  # noqa: BLE001
            self.send_json(500, {"ok": False, "error": f"ppSR 示例配置读取失败：{exc}"})
            return
        self.send_json(200, {"ok": True, "data": data, "source": str(sample)})

    def handle_uid_import(self) -> None:
        payload = self.read_json_body()
        uid = str(payload.get("uid") or "").strip()
        try:
            result = import_from_uid(uid)
        except UidImportError as exc:
            self.send_json(exc.status, {"ok": False, "error": str(exc)})
            return
        self.send_json(200, {"ok": True, **result})

    def handle_export(self) -> None:
        payload = self.read_json_body()
        uid, password, base_url = validate_credentials(payload)
        url = f"{base_url}/sr-tools-export"
        try:
            status, body, _ = post_upstream(url, {"username": uid, "password": password})
        except ConnectionError as exc:
            self.send_json(503, {
                "ok": False,
                "error": friendly_error(f"连接失败：{exc}", 503),
                "detail": str(exc),
            })
            return

        if not (200 <= status < 300):
            message = friendly_error(upstream_message(body), status)
            self.send_json(status if 400 <= status < 500 else 502, {
                "ok": False, "error": message, "detail": upstream_message(body), "upstream_status": status,
            })
            return
        try:
            data = json.loads(body)
        except json.JSONDecodeError:
            self.send_json(502, {
                "ok": False,
                "error": "服务器返回的不是 freesr-data.json，请确认服务端支持 /sr-tools-export。",
                "detail": body[:500],
                "upstream_status": status,
            })
            return
        if not isinstance(data, dict) or "avatars" not in data:
            self.send_json(502, {
                "ok": False, "error": "服务器导出的数据格式不符合预期。", "detail": body[:500],
                "upstream_status": status,
            })
            return
        fix_info = normalize_pulled_data(data)
        changed = bool(fix_info["trailblazer_fix"].get("applied"))
        if inject_ex_rank_state(data, uid):
            changed = True
        stored_body = json.dumps(data, ensure_ascii=False) if changed else body
        response: dict[str, Any] = {
            "ok": True,
            "data": data,
            "upstream_status": status,
            "trailblazer_fix": fix_info["trailblazer_fix"],
        }
        if payload.get("save_freesr"):
            response["freesr_file"] = save_freesr_file(stored_body)
        self.send_json(200, response)

    def handle_sync(self) -> None:
        payload = self.read_json_body()
        uid, password, base_url = validate_credentials(payload)
        data = payload.get("data")
        if not isinstance(data, dict):
            raise ValueError("没有要同步的存档数据")
        avatars = data.get("avatars")
        if not isinstance(avatars, dict) or not avatars:
            raise ValueError("当前编辑器里没有角色，已取消同步")
        if not isinstance(data.get("relics", []), list) or not isinstance(data.get("lightcones", []), list):
            raise ValueError("遗器或光锥数据格式不正确")
        if not data.get("relics") and not data.get("lightcones") and not payload.get("allow_empty_gear"):
            # The game clears all equipped gear before importing. Refuse an
            # accidental empty payload rather than wiping the player's gear.
            raise ValueError("当前编辑器里没有遗器或光锥，已取消同步")

        url = f"{base_url}/sr-tools"
        try:
            status, body, _ = post_upstream(url, {"username": uid, "password": password, "data": data})
        except ConnectionError as exc:
            self.send_json(503, {
                "ok": False,
                "error": friendly_error(f"连接失败：{exc}", 503),
                "detail": str(exc),
            })
            return

        if not (200 <= status < 300):
            message = friendly_error(upstream_message(body), status)
            self.send_json(status if 400 <= status < 500 else 502, {
                "ok": False, "error": message, "detail": upstream_message(body), "upstream_status": status,
            })
            return
        # March7thHoney returns plain text on success, some forks return JSON.
        success_text = upstream_message(body)
        if "error" in success_text.lower() and "success" not in success_text.lower():
            self.send_json(502, {"ok": False, "error": friendly_error(success_text, status), "detail": success_text})
            return
        ex_sync: dict[str, Any]
        try:
            ex_sync = sync_ex_ranks_to_game(uid, password, base_url, data)
        except Exception as exc:  # noqa: BLE001 - the main save sync already succeeded
            print(f"[ex-rank] sync failed for uid {uid}: {exc}")
            ex_sync = {
                "ok": False,
                "applied": [],
                "errors": [f"奇缘星魂同步异常：{exc}"],
                "mode": "",
            }
        freesr_file = reload_freesr_and_save(uid, password, base_url)
        self.send_json(200, {
            "ok": True,
            "message": success_text,
            "upstream_status": status,
            "freesr_file": freesr_file,
            "ex_sync": ex_sync,
        })


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def bind_server(host: str, preferred_port: int) -> Server:
    last_error: OSError | None = None
    for port in range(preferred_port, preferred_port + 20):
        try:
            return Server((host, port), Handler)
        except OSError as exc:
            last_error = exc
    raise SystemExit(f"无法绑定端口 {preferred_port}-{preferred_port + 19}: {last_error}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Honey Studio local editor")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=21100)
    parser.add_argument("--open", action="store_true", help="Open the app in the default browser")
    parser.add_argument("--no-open", action="store_true", help="Do not open the browser automatically")
    parser.add_argument("--config", help="Path to an alternative config.json file")
    args = parser.parse_args()

    global CONFIG, CONFIG_PATH
    if args.config:
        CONFIG_PATH = Path(args.config).resolve()
        CONFIG = load_config()

    if getattr(sys, "frozen", False):
        try:
            import ctypes

            ctypes.windll.kernel32.SetConsoleTitleW("蜂蜜工坊")
        except Exception:  # noqa: BLE001 - console title is cosmetic
            pass

    httpd = bind_server(args.host, args.port)
    port = httpd.server_address[1]
    url = f"http://127.0.0.1:{port}/"
    print("=" * 64)
    print("  Honey Studio / 蜂蜜工坊")
    print(f"  打开: {url}")
    print(f"  游戏服务端: {CONFIG.get('march7th_url')}")
    print(f"  当前状态: {'在线' if server_is_online(str(CONFIG.get('march7th_url'))) else '未启动（可先启动昔涟启动器）'}")
    print(f"  freesr-data.json: {freesr_json_path()}")
    print("  Ctrl+C 关闭")
    print("=" * 64)
    if args.open or (getattr(sys, "frozen", False) and not args.no_open):
        threading.Timer(0.7, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n已关闭。")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
