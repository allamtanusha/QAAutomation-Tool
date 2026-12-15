"""Local defect-summary studio.

Open Start Defect Studio.bat, enter the project, drop a bug tracker, and
download the same one-page summary used for the SIT reports.
"""

from __future__ import annotations

import warnings

warnings.filterwarnings("ignore", category=DeprecationWarning, module="cgi")

import cgi
import json
import re
import secrets
import tempfile
import threading
import webbrowser
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from html import escape
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from urllib.parse import urlparse

import openpyxl
from playwright.sync_api import sync_playwright

warnings.filterwarnings("ignore", category=UserWarning, module="openpyxl")

ROOT = Path(__file__).resolve().parent
PROFILES_PATH = ROOT / "profiles.json"
INDEX_PATH = ROOT / "index.html"

HOST = "127.0.0.1"
MAX_UPLOAD = 40 * 1024 * 1024
MAX_STORED = 6

LOCK = threading.Lock()
UPLOADS: dict[str, dict] = {}
UPLOAD_ORDER: list[str] = []

CORE_LEGEND = ("new", "progress", "deferred", "closed")
OPEN_KEYS = {"new", "progress", "assigned", "active", "reopened"}
BUCKET_ORDER = (
    "new",
    "progress",
    "assigned",
    "active",
    "reopened",
    "retest",
    "deferred",
    "rejected",
    "verified",
    "closed",
    "not_set",
)
LABELS = {
    "new": "New",
    "progress": "In progress",
    "assigned": "Assigned",
    "active": "Active",
    "reopened": "Reopened",
    "retest": "Ready for retest",
    "deferred": "Deferred",
    "rejected": "Rejected",
    "verified": "Verified",
    "closed": "Closed",
    "not_set": "Not set",
}
COLORS = {
    "new": "#ef6c00",
    "progress": "#1565c0",
    "assigned": "#1d4ed8",
    "active": "#0369a1",
    "reopened": "#c2410c",
    "retest": "#0d9488",
    "deferred": "#6d4aff",
    "rejected": "#64748b",
    "verified": "#3f6212",
    "closed": "#128a45",
    "not_set": "#94a3b8",
}
EXTRA_COLORS = ("#b45309", "#7c3aed", "#0e7490", "#be123c", "#4d7c0f", "#0369a1")
FOLD = {
    "new": "new",
    "in progress": "progress",
    "in-progress": "progress",
    "inprogress": "progress",
    "wip": "progress",
    "assigned": "assigned",
    "active": "active",
    "reopened": "reopened",
    "re-opened": "reopened",
    "deferred": "deferred",
    "deffered": "deferred",
    "defferred": "deferred",
    "differed": "deferred",
    "on hold": "deferred",
    "closed": "closed",
    "close": "closed",
    "verified": "verified",
    "ready for retest": "retest",
    "ready for re-test": "retest",
    "fixed": "retest",
    "rejected": "rejected",
    "not a defect": "rejected",
}
SYNONYMS = {
    "id": ("bug id", "defect id", "issue id", "bugid"),
    "date": ("date raised", "raised date", "date logged", "logged date", "created date", "date"),
    "page": ("page", "module", "screen", "area"),
    "summary": ("issue summary", "summary", "title", "short description", "defect summary"),
    "status": ("status", "bug status", "defect status"),
    "assignee": ("assigned to", "assignee", "owner", "assign to", "developer"),
    "severity": ("severity", "sev"),
    "priority": ("priority", "pri"),
}
SEED_PROFILES = {
    "last": "PAMB Issuance Dashboard",
    "projects": {
        "PAMB Issuance Dashboard": {
            "project": "PAMB Issuance Dashboard",
            "environment": "UAT",
            "title": "SIT DEFECT SUMMARY",
            "preparedBy": "Tanusha Allam",
            "role": "QA",
        }
    },
}


def norm_text(value) -> str:
    text = "" if value is None else str(value)
    text = text.replace("–", "-").replace("—", "-")
    text = re.sub(r"\s+", " ", text).strip().lower()
    return text


def suggest_columns(headers: list[str]) -> dict[str, int]:
    norms = [norm_text(header) for header in headers]
    used: set[int] = set()
    found: dict[str, int] = {}
    for key, names in SYNONYMS.items():
        for name in names:
            if name in norms:
                index = norms.index(name)
                if index not in used:
                    found[key] = index
                    used.add(index)
                    break
    return found


def sheet_headers(ws, limit: int = 30):
    for index, row in enumerate(ws.iter_rows(max_row=limit, values_only=True)):
        headers = ["" if cell is None else str(cell).strip() for cell in row]
        while headers and not headers[-1]:
            headers.pop()
        if not any(headers):
            continue
        norms = [norm_text(header) for header in headers]
        if "status" in norms or "bug status" in norms or "defect status" in norms:
            if any(name in norms for name in ("bug id", "defect id", "page", "issue summary", "summary", "assigned to")):
                return index, headers
    return None, []


def inspect_workbook(data: bytes) -> list[dict]:
    workbook = openpyxl.load_workbook(BytesIO(data), read_only=True, data_only=True)
    found = []
    fallback = []
    try:
        for name in workbook.sheetnames:
            ws = workbook[name]
            header_row, headers = sheet_headers(ws)
            if header_row is None:
                first = next(ws.iter_rows(max_row=1, values_only=True), ())
                headers = ["" if cell is None else str(cell).strip() for cell in first]
                while headers and not headers[-1]:
                    headers.pop()
                if any(headers):
                    fallback.append({
                        "name": name,
                        "headerRow": 0,
                        "headers": headers,
                        "columns": suggest_columns(headers),
                    })
                continue
            found.append({
                "name": name,
                "headerRow": header_row,
                "headers": headers,
                "columns": suggest_columns(headers),
            })
    finally:
        workbook.close()
    return found or fallback


def parse_date(value):
    if value is None or value == "":
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return (datetime(1899, 12, 30) + timedelta(days=float(value))).date()
    text = str(value).strip()
    if not text:
        return None
    head = text[:10]
    for fmt, sample in (("%Y-%m-%d", head), ("%d-%m-%Y", text), ("%d/%m/%Y", text), ("%m/%d/%Y", text), ("%d-%b-%Y", text), ("%d %b %Y", text)):
        try:
            return datetime.strptime(sample if fmt == "%Y-%m-%d" else text, fmt).date()
        except ValueError:
            continue
    return None


def cell_text(value) -> str:
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    if isinstance(value, datetime):
        return value.strftime("%Y-%m-%d")
    if isinstance(value, date):
        return value.isoformat()
    return str(value).strip()


def status_bucket(value) -> tuple[str, str]:
    text = cell_text(value)
    key = norm_text(text).rstrip(".")
    if not key:
        return "not_set", LABELS["not_set"]
    folded = FOLD.get(key)
    if folded:
        return folded, LABELS[folded]
    slug = "x:" + re.sub(r"[^a-z0-9]+", "-", key).strip("-")
    label = text.strip()
    return slug, label or "Other"


def bucket_color(key: str) -> str:
    if key in COLORS:
        return COLORS[key]
    digest = sum(ord(char) for char in key)
    return EXTRA_COLORS[digest % len(EXTRA_COLORS)]


def severity_name(value) -> str:
    key = norm_text(value)
    if key in {"high", "critical"}:
        return "High"
    if key in {"medium", "med"}:
        return "Medium"
    if key == "low":
        return "Low"
    if not key:
        return "Not set"
    return cell_text(value) or "Not set"


def is_p1(value) -> bool:
    key = norm_text(value).replace(" ", "")
    return key in {"p1", "1", "critical", "highest"}


def fmt_day(value: date) -> str:
    return f"{value.day} {value.strftime('%b %Y')}"


def fmt_range(start: date | None, end: date | None) -> str:
    if start is None or end is None:
        return "Dates not in the sheet"
    if start == end:
        return fmt_day(start)
    if start.year == end.year:
        return f"{start.day} {start.strftime('%b')} – {fmt_day(end)}"
    return f"{fmt_day(start)} – {fmt_day(end)}"


def initials_for(name: str) -> str:
    parts = [part for part in re.split(r"\s+", name.strip()) if part]
    if not parts:
        return "QA"
    if len(parts) == 1:
        return parts[0][:2].upper()
    return (parts[0][0] + parts[-1][0]).upper()


def join_and(parts: list[str]) -> str:
    if not parts:
        return ""
    if len(parts) == 1:
        return parts[0]
    if len(parts) == 2:
        return f"{parts[0]} and {parts[1]}"
    return ", ".join(parts[:-1]) + ", and " + parts[-1]


def id_span(ids: list[str]) -> str:
    cleaned = [item for item in ids if item]
    if not cleaned:
        return ""
    if len(cleaned) == 1:
        return cleaned[0]

    def clip(items: list[str]) -> str:
        if len(items) <= 8:
            return ", ".join(items)
        return ", ".join(items[:8]) + f" and {len(items) - 8} more"

    parsed = []
    prefix = None
    width = None
    for raw in cleaned:
        match = re.fullmatch(r"([A-Za-z]+-?)(\d+)", raw.strip())
        if not match:
            return clip(cleaned)
        this_prefix, digits = match.group(1), match.group(2)
        if prefix is None:
            prefix = this_prefix
            width = len(digits)
        elif prefix != this_prefix or len(digits) != width:
            return clip(cleaned)
        parsed.append(int(digits))
    ordered = sorted(set(parsed))
    if len(ordered) != len(parsed):
        return clip(cleaned)
    if ordered[-1] - ordered[0] + 1 != len(ordered):
        return clip(cleaned)
    return f"{prefix}{ordered[0]:0{width}d} to {prefix}{ordered[-1]:0{width}d}"


def column_index(columns: dict, key: str):
    if not columns or key not in columns or columns[key] is None or columns[key] == "":
        return None
    return int(columns[key])


def read_rows(data: bytes, sheet_name: str, columns: dict):
    workbook = openpyxl.load_workbook(BytesIO(data), data_only=True)
    if sheet_name not in workbook.sheetnames:
        workbook.close()
        raise ValueError(f"Sheet '{sheet_name}' is not in this workbook.")
    ws = workbook[sheet_name]
    info = next((item for item in inspect_workbook(data) if item["name"] == sheet_name), None)
    header_row = 0 if info is None else info["headerRow"]
    if columns is None or columns.get("status") is None:
        columns = {} if info is None else dict(info["columns"])
    status_at = column_index(columns, "status")
    if status_at is None:
        workbook.close()
        raise ValueError("Choose the Status column. This sheet does not have one named Status.")
    indexes = {key: column_index(columns, key) for key in SYNONYMS}
    rows = []
    for raw in ws.iter_rows(min_row=header_row + 2, values_only=True):
        if raw is None or all(cell is None or str(cell).strip() == "" for cell in raw):
            continue
        def take(key):
            index = indexes[key]
            if index is None or index >= len(raw):
                return None
            return raw[index]
        bug_id = cell_text(take("id"))
        if norm_text(bug_id) in {"bug id", "defect id", "id"}:
            continue
        status_value = take("status")
        page = cell_text(take("page")) or "Unspecified"
        summary = cell_text(take("summary"))
        assignee = cell_text(take("assignee")) or "Unassigned"
        if not bug_id and not cell_text(status_value) and page == "Unspecified" and not summary:
            continue
        bucket, label = status_bucket(status_value)
        rows.append({
            "id": bug_id,
            "date": parse_date(take("date")),
            "page": page,
            "summary": summary,
            "bucket": bucket,
            "label": label,
            "assignee": assignee,
            "severity": severity_name(take("severity")),
            "p1": is_p1(take("priority")),
        })
    workbook.close()
    return rows, columns


def ordered_buckets(rows: list[dict]) -> list[tuple[str, str]]:
    present = {}
    for row in rows:
        present[row["bucket"]] = row["label"]
    ordered = []
    for key in BUCKET_ORDER:
        if key in present or key in CORE_LEGEND:
            ordered.append((key, LABELS[key]))
            present.pop(key, None)
    for key, label in sorted(present.items(), key=lambda item: item[1].lower()):
        ordered.append((key, label))
    return ordered


def build_model(rows: list[dict], meta: dict, filename: str, sheet: str):
    counts = Counter(row["bucket"] for row in rows)
    labels = {key: label for key, label in ordered_buckets(rows)}
    for key in CORE_LEGEND:
        labels.setdefault(key, LABELS[key])
        counts.setdefault(key, 0)
    total = len(rows)
    dates = [row["date"] for row in rows if row["date"]]
    date_min = min(dates) if dates else None
    date_max = max(dates) if dates else None
    snapshot_text = (meta.get("snapshot") or "").strip()
    snapshot = parse_date(snapshot_text) if snapshot_text else None
    if snapshot is None:
        snapshot = date_max or date.today()

    pages = defaultdict(lambda: Counter())
    page_high = Counter()
    assignees = defaultdict(lambda: Counter())
    open_severity = Counter()
    for row in rows:
        pages[row["page"]][row["bucket"]] += 1
        if row["bucket"] in OPEN_KEYS:
            if row["severity"] == "High":
                page_high[row["page"]] += 1
            open_severity[row["severity"]] += 1
            assignees[row["assignee"]][row["bucket"]] += 1

    page_rows = []
    for name, bucket_counts in pages.items():
        page_total = sum(bucket_counts.values())
        open_count = sum(bucket_counts[key] for key in OPEN_KEYS)
        page_rows.append({
            "name": name,
            "counts": dict(bucket_counts),
            "total": page_total,
            "open": open_count,
            "high": page_high[name],
        })
    preferred = {
        "regional": 0,
        "summary": 1,
        "agent listing": 2,
        "leader listing": 3,
        "recruitment": 4,
    }

    def page_key(item):
        rank = preferred.get(item["name"].strip().lower())
        if rank is None:
            return (1, -item["total"], item["name"].lower())
        return (0, rank, item["name"].lower())

    page_rows.sort(key=page_key)

    assignee_rows = []
    for name, bucket_counts in assignees.items():
        open_count = sum(bucket_counts.values())
        if open_count:
            assignee_rows.append({"name": name, "counts": dict(bucket_counts), "total": open_count})
    assignee_rows.sort(key=lambda item: (-item["total"], item["name"].lower()))

    logged = [row for row in rows if row["date"] == snapshot]
    logged.sort(key=lambda item: item["id"])
    missing = [row for row in rows if row["bucket"] == "not_set"]
    open_p1 = [row for row in rows if row["p1"] and row["bucket"] in OPEN_KEYS]
    open_p1.sort(key=lambda item: item["id"])

    project = (meta.get("project") or "").strip() or "Project"
    prepared = (meta.get("preparedBy") or "").strip() or "QA"
    return {
        "title": (meta.get("title") or "").strip() or "DEFECT SUMMARY",
        "project": project,
        "environment": (meta.get("environment") or "").strip() or "Not set",
        "preparedBy": prepared,
        "role": (meta.get("role") or "").strip() or "QA",
        "initials": initials_for(prepared),
        "snapshot": snapshot,
        "dateMin": date_min,
        "dateMax": date_max,
        "filename": filename,
        "sheet": sheet,
        "total": total,
        "counts": dict(counts),
        "labels": labels,
        "pages": page_rows,
        "assignees": assignee_rows[:15],
        "assigneeExtra": max(0, len(assignee_rows) - 15),
        "openSeverity": dict(open_severity),
        "logged": logged,
        "missing": missing,
        "openP1": open_p1,
        "open": sum(counts[key] for key in OPEN_KEYS),
        "closed": counts["closed"],
        "deferred": counts["deferred"],
        "high": open_severity["High"],
    }


def legend_keys(model: dict) -> list[str]:
    keys = [key for key in CORE_LEGEND]
    for key in model["labels"]:
        if key not in keys and model["counts"].get(key, 0):
            keys.append(key)
    rank = {key: index for index, key in enumerate(BUCKET_ORDER)}
    keys.sort(key=lambda key: (rank.get(key, 100), model["labels"][key].lower()))
    return [key for key in keys if key in CORE_LEGEND or model["counts"].get(key, 0)]


def note_html(model: dict) -> str:
    chunks = []
    logged = model["logged"]
    snapshot = fmt_day(model["snapshot"])
    if logged:
        noun = "defect was" if len(logged) == 1 else "defects were"
        span = id_span([row["id"] for row in logged])
        span_html = f" ({escape(span)})" if span else ""
        chunks.append(f"<b>{len(logged)} {noun} logged on {snapshot}</b>{span_html}.")
        if len(logged) <= 3:
            bits = []
            for row in logged:
                label = escape(row["id"] or "No ID")
                page = escape(row["page"])
                summary = escape(row["summary"] or "No summary")
                bits.append(f"{label} ({page}): {summary}")
            chunks.append(" ".join(bits) + ".")
        else:
            pages = Counter(row["page"] for row in logged)
            page_bit = ", ".join(f"{name} {count}" for name, count in pages.most_common())
            chunks.append(escape(page_bit) + ".")
    else:
        chunks.append(f"No defects were logged on {snapshot}.")
    if model["counts"].get("retest"):
        count = model["counts"]["retest"]
        noun = "defect is" if count == 1 else "defects are"
        chunks.append(f"{count} {noun} Ready for retest and still outside the open count.")
    if model["openP1"]:
        ids = ", ".join(escape(row["id"] or "No ID") for row in model["openP1"][:12])
        count = len(model["openP1"])
        noun = "defect remains" if count == 1 else "defects remain"
        chunks.append(f"<b>{count} open P1 {noun}</b>: {ids}.")
    if model["missing"]:
        shown = model["missing"][:5]
        bits = [f"{escape(row['id'] or 'One row')} ({escape(row['page'])})" for row in shown]
        verb = "has" if len(model["missing"]) == 1 else "have"
        pronoun = "is" if len(model["missing"]) == 1 else "are"
        extra = ""
        if len(model["missing"]) > 5:
            extra = f" and {len(model['missing']) - 5} more"
        chunks.append(f"{', '.join(bits)}{extra} {verb} no status and {pronoun} not counted as open.")
    extra_open = [LABELS[key] for key in ("assigned", "active", "reopened") if model["counts"].get(key)]
    if extra_open:
        chunks.append("<br>Open = New + In progress + " + " + ".join(extra_open) + ".")
    else:
        chunks.append("<br>Open = New + In progress.")
    return " ".join(chunks)


def bar_spans(counts: dict, denom: int, keys: list[str]) -> str:
    if denom <= 0:
        return ""
    parts = []
    for key in keys:
        count = counts.get(key, 0)
        if count:
            width = 100.0 * count / denom
            parts.append(f'<i style="width:{width:.2f}%;background:{bucket_color(key)}"></i>')
    return "".join(parts)


def num_cell(value: int, kind: str = "") -> str:
    parts = ["num"]
    if kind:
        parts.append(kind)
    if value == 0:
        parts.append("z")
    return f'<td class="{" ".join(parts)}">{value}</td>'


def render_report(model: dict) -> str:
    keys = legend_keys(model)
    visible = [key for key in keys if model["counts"].get(key, 0) or key in CORE_LEGEND]
    donut_keys = [key for key in visible if model["counts"].get(key, 0)]
    stops = []
    cursor = 0.0
    total = model["total"] or 1
    for index, key in enumerate(donut_keys):
        end = 100.0 if index == len(donut_keys) - 1 else cursor + (100.0 * model["counts"][key] / model["total"])
        stops.append(f"{bucket_color(key)} {cursor:.2f}% {end:.2f}%")
        cursor = end
    donut_bg = f"conic-gradient({', '.join(stops)})" if stops else "#e7edf4"
    legend = []
    for key in visible:
        if key not in CORE_LEGEND and not model["counts"].get(key, 0):
            continue
        legend.append(
            f'<li><i class="dot" style="background:{bucket_color(key)}"></i>{model["counts"].get(key, 0)} {escape(model["labels"][key])}</li>'
        )
    donut_label = ", ".join(
        f'{model["counts"].get(key, 0)} {model["labels"][key]}' for key in donut_keys
    ) or "no defects"

    open_parts = []
    for key in keys:
        if key in OPEN_KEYS and model["counts"].get(key, 0):
            open_parts.append(f'{model["counts"][key]} {model["labels"][key]}')
    open_sentence = join_and(open_parts) or "No open defects"
    closed_pct = (100.0 * model["closed"] / model["total"]) if model["total"] else 0.0
    deferred_pages = sorted(
        ((page["name"], page["counts"].get("deferred", 0)) for page in model["pages"]),
        key=lambda item: (-item[1], item[0].lower()),
    )
    deferred_pages = [(name, count) for name, count in deferred_pages if count]
    deferred_sentence = join_and([f"{count} on {name}" for name, count in deferred_pages[:4]]) or "None deferred"
    if deferred_sentence != "None deferred":
        deferred_sentence += "."
    else:
        deferred_sentence += "."

    max_page = max((page["total"] for page in model["pages"]), default=0)
    page_keys = [key for key in keys if any(page["counts"].get(key, 0) for page in model["pages"]) or key in CORE_LEGEND]
    page_bars = []
    for page in model["pages"]:
        page_bars.append(
            '<div class="prow">'
            f'<div class="pname">{escape(page["name"])}</div>'
            f'<div class="track">{bar_spans(page["counts"], max_page, page_keys)}</div>'
            f'<div class="ptot">{page["total"]}</div>'
            "</div>"
        )
    key_html = "".join(
        f'<span><i style="background:{bucket_color(key)}"></i>{escape(model["labels"][key])}</span>'
        for key in page_keys
        if key in CORE_LEGEND or any(page["counts"].get(key, 0) for page in model["pages"])
    )

    max_assignee = max((row["total"] for row in model["assignees"]), default=0)
    open_key_list = [key for key in keys if key in OPEN_KEYS]
    assignee_bars = []
    for row in model["assignees"]:
        assignee_bars.append(
            '<div class="arow">'
            f'<div class="aname">{escape(row["name"])}</div>'
            f'<div class="abar">{bar_spans(row["counts"], max_assignee, open_key_list)}</div>'
            f'<div class="atot">{row["total"]}</div>'
            "</div>"
        )
    if model["assigneeExtra"]:
        assignee_bars.append(f'<p class="sub">{model["assigneeExtra"]} more assignees are in the workbook.</p>')
    assignee_key = "".join(
        f'<span><i style="background:{bucket_color(key)}"></i>{escape(model["labels"][key])}</span>'
        for key in open_key_list
        if any(row["counts"].get(key, 0) for row in model["assignees"])
    )

    severity_order = ["High", "Medium", "Low"]
    for name in model["openSeverity"]:
        if name not in severity_order:
            severity_order.append(name)
    severity_colors = {"High": "#d61f33", "Medium": "#ef6c00", "Low": "#1565c0", "Not set": "#94a3b8"}
    peak = max((model["openSeverity"].get(name, 0) for name in severity_order), default=0)
    mini = []
    for name in severity_order:
        count = model["openSeverity"].get(name, 0)
        if count == 0 and name not in {"High", "Medium", "Low"}:
            continue
        height = 8 if peak == 0 or count == 0 else max(8, round(58 * count / peak))
        color = severity_colors.get(name, "#64748b")
        short = {"Medium": "Med"}.get(name, name)
        mini.append(
            f'<div class="mini"><span style="height:{height}px;background:{color}"></span><em>{escape(short)} {count}</em></div>'
        )

    head = ["Page"]
    head_keys = []
    open_inserted = False
    for key in visible:
        counted = model["counts"].get(key, 0)
        if key not in CORE_LEGEND and not counted:
            continue
        if key in OPEN_KEYS:
            head.append(model["labels"][key])
            head_keys.append(key)
            continue
        if not open_inserted:
            head.append("Open")
            head_keys.append("open")
            open_inserted = True
        if counted or key in {"deferred", "closed"}:
            head.append(model["labels"][key])
            head_keys.append(key)
    if not open_inserted:
        head.append("Open")
        head_keys.append("open")
    head.extend(["Total", "Open High"])
    head_html = "".join(
        f'<th class="{"num" if index else ""}">{escape(label)}</th>' for index, label in enumerate(head)
    )

    def row_html(page, total_row=False):
        cells = [f'<td class="page">{escape(page["name"])}</td>']
        kinds = {"new": "n", "progress": "p", "deferred": "d", "closed": "c", "retest": "p"}
        for key in head_keys:
            if key == "open":
                cells.append(num_cell(page["open"]))
            else:
                cells.append(num_cell(page["counts"].get(key, 0), kinds.get(key, "")))
        cells.append(num_cell(page["total"]))
        cells.append(num_cell(page["high"], "h"))
        klass = ' class="total"' if total_row else ""
        return f"<tr{klass}>{''.join(cells)}</tr>"

    body_rows = [row_html(page) for page in model["pages"]]
    total_counts = Counter()
    for page in model["pages"]:
        total_counts.update(page["counts"])
    total_page = {
        "name": "Total",
        "counts": dict(total_counts),
        "open": model["open"],
        "total": model["total"],
        "high": model["high"],
    }
    body_rows.append(row_html(total_page, total_row=True))

    open_bar_keys = [key for key in open_key_list if model["counts"].get(key, 0)]
    open_denom = model["open"] or 1
    range_label = fmt_range(model["dateMin"], model["dateMax"])
    high_color = "#d61f33" if model["high"] else "#128a45"
    source = (
        f'Source: {escape(model["filename"])} · sheet {escape(model["sheet"])} · '
        f'{model["total"]} defects · Open = New + In progress.'
    )
    prepared = f'{escape(model["preparedBy"])}<span class="role">{escape(model["role"])} &nbsp;·&nbsp; Prepared {fmt_day(model["snapshot"])}</span>'
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>{escape(model["title"])} — {fmt_day(model["snapshot"])}</title>
<style>
  :root {{
    --bg: #e8edf3; --ink: #141820; --track: #e7edf4;
  }}
  * {{ box-sizing: border-box; }}
  html, body {{ margin: 0; background: var(--bg); }}
  body {{
    font-family: "Segoe UI", Calibri, Arial, sans-serif;
    color: var(--ink);
    width: 1360px;
    -webkit-font-smoothing: antialiased;
  }}
  .page {{ padding: 26px 30px 28px; }}
  header {{ display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; }}
  h1 {{ margin: 0; font-size: 28px; letter-spacing: -0.035em; font-weight: 750; }}
  .meta {{ margin: 7px 0 0; color: #6b7482; font-size: 13.5px; line-height: 1.4; }}
  .who {{ display: flex; align-items: center; gap: 10px; padding-top: 4px; flex: 0 0 auto; }}
  .avatar {{
    width: 36px; height: 36px; border-radius: 50%; background: #3d4ed7; color: #fff;
    display: grid; place-items: center; font-size: 12px; font-weight: 700;
  }}
  .name {{ font-weight: 650; font-size: 14.5px; }}
  .role {{ display: block; color: #8b93a0; font-size: 12px; font-weight: 500; margin-top: 1px; }}
  .kpis {{ display: grid; grid-template-columns: 1.15fr 1fr 0.92fr 0.92fr 1.05fr; gap: 14px; margin-top: 18px; }}
  .card {{
    background: #fff; border-radius: 16px; padding: 16px 18px 15px;
    box-shadow: 0 1px 2px rgba(16, 24, 40, 0.05), 0 10px 24px rgba(16, 24, 40, 0.05);
  }}
  .card h2 {{ margin: 0; font-size: 13.5px; font-weight: 650; color: #3a4250; }}
  .big {{ font-size: 42px; line-height: 1; font-weight: 760; letter-spacing: -0.045em; margin: 10px 0 0; }}
  .sub {{ margin: 8px 0 0; color: #7b8492; font-size: 12.5px; line-height: 1.35; }}
  .split {{ display: flex; justify-content: space-between; align-items: center; gap: 10px; }}
  .legend {{ list-style: none; margin: 12px 0 0; padding: 0; display: grid; gap: 5px; font-size: 13px; color: #3e4654; }}
  .legend li {{ display: flex; align-items: center; gap: 8px; }}
  .dot {{ width: 9px; height: 9px; border-radius: 50%; display: inline-block; }}
  .donut {{
    width: 112px; height: 112px; border-radius: 50%; display: grid; place-items: center;
    position: relative; flex: 0 0 auto; background: {donut_bg};
  }}
  .donut::after {{ content: ""; position: absolute; width: 72px; height: 72px; border-radius: 50%; background: #fff; }}
  .donut b {{ position: relative; z-index: 1; font-size: 18px; letter-spacing: -0.03em; }}
  .stack {{ display: flex; height: 12px; border-radius: 999px; overflow: hidden; background: var(--track); margin-top: 14px; }}
  .stack i, .track i, .abar i {{ display: block; height: 100%; }}
  .mini-bars {{ display: flex; align-items: flex-end; gap: 14px; height: 72px; margin-top: 12px; }}
  .mini {{ display: flex; flex-direction: column; align-items: center; justify-content: flex-end; height: 100%; gap: 6px; }}
  .mini span {{ width: 22px; border-radius: 5px 5px 2px 2px; display: block; }}
  .mini em {{ font-style: normal; font-size: 11px; color: #7b8492; white-space: nowrap; }}
  .grid2 {{ display: grid; grid-template-columns: 1.35fr 0.9fr; gap: 14px; margin-top: 14px; }}
  .section-label {{ margin: 0 0 12px; font-size: 13.5px; font-weight: 700; color: #2c3442; }}
  .hint {{ color: #8b93a0; font-weight: 500; font-size: 12px; margin-left: 6px; }}
  .key {{ display: flex; flex-wrap: wrap; gap: 12px; font-size: 12px; color: #5c6778; margin: -4px 0 12px; }}
  .key i {{ width: 8px; height: 8px; border-radius: 50%; display: inline-block; margin-right: 5px; }}
  .prow {{ display: grid; grid-template-columns: 140px 1fr 42px; align-items: center; gap: 10px; margin-top: 11px; }}
  .prow .pname {{ font-size: 13.5px; font-weight: 600; color: #242b36; line-height: 1.25; }}
  .track, .abar {{ height: 16px; background: var(--track); border-radius: 999px; overflow: hidden; display: flex; }}
  .abar {{ height: 14px; background: #eef2f7; }}
  .ptot, .atot {{ text-align: right; font-size: 13px; font-weight: 700; font-variant-numeric: tabular-nums; }}
  .arow {{ display: grid; grid-template-columns: 148px 1fr 32px; align-items: center; gap: 10px; margin-top: 9px; }}
  .arow .aname {{ font-size: 13.5px; color: #242b36; font-weight: 600; line-height: 1.25; }}
  .table-card {{ margin-top: 14px; padding: 8px 8px 6px; overflow-x: auto; }}
  table {{ width: 100%; border-collapse: collapse; }}
  th {{ text-align: left; font-size: 12px; color: #8b93a0; font-weight: 650; padding: 10px 12px; }}
  td {{ padding: 11px 12px; border-top: 1px solid #eef1f5; font-size: 14.5px; }}
  td.num, th.num {{ text-align: right; font-variant-numeric: tabular-nums; }}
  td.page {{ font-weight: 650; }}
  .n {{ color: #ef6c00; font-weight: 750; }}
  .p {{ color: #1565c0; font-weight: 750; }}
  .d {{ color: #6d4aff; font-weight: 750; }}
  .c {{ color: #128a45; font-weight: 750; }}
  .h {{ color: #d61f33; font-weight: 750; }}
  .z {{ color: #b0b7c2; font-weight: 650; }}
  tr.total td {{ border-top: 2px solid #dfe5ec; font-weight: 750; background: #f8fafc; }}
  .note {{
    margin-top: 14px; background: #fff; border-radius: 14px; padding: 14px 16px 14px 18px;
    box-shadow: 0 1px 2px rgba(16, 24, 40, 0.05), 0 8px 18px rgba(16, 24, 40, 0.04);
    border-left: 4px solid #d61f33; color: #3c4553; font-size: 13px; line-height: 1.5;
  }}
  .note b {{ color: #141820; }}
  .src {{ margin: 10px 2px 0; color: #8b93a0; font-size: 11.5px; }}
</style>
</head>
<body>
<div class="page">
  <header>
    <div>
      <h1>{escape(model["title"])}</h1>
      <p class="meta">Project: {escape(model["project"])} &nbsp;|&nbsp; Environment: {escape(model["environment"])} &nbsp;|&nbsp; {escape(model["sheet"])}, {escape(range_label)} &nbsp;|&nbsp; Snapshot: {fmt_day(model["snapshot"])}</p>
    </div>
    <div class="who">
      <span class="avatar">{escape(model["initials"])}</span>
      <span class="name">{prepared}</span>
    </div>
  </header>
  <div class="kpis">
    <section class="card">
      <h2>Defects logged</h2>
      <div class="split">
        <ul class="legend">{''.join(legend)}</ul>
        <div class="donut" role="img" aria-label="{model["total"]} defects: {escape(donut_label)}"><b>{model["total"]}</b></div>
      </div>
    </section>
    <section class="card">
      <h2>Open</h2>
      <p class="big">{model["open"]}</p>
      <div class="stack" aria-hidden="true">{bar_spans({key: model["counts"].get(key, 0) for key in open_bar_keys}, open_denom, open_bar_keys)}</div>
      <p class="sub">{escape(open_sentence)}. Deferred is not included.</p>
    </section>
    <section class="card">
      <h2>Closed</h2>
      <p class="big" style="color:#128a45">{model["closed"]}</p>
      <div class="stack" aria-hidden="true"><i style="width:{closed_pct:.2f}%;background:#128a45"></i></div>
      <p class="sub">{closed_pct:.1f}% of {model["total"]} defects are closed.</p>
    </section>
    <section class="card">
      <h2>Deferred</h2>
      <p class="big" style="color:#6d4aff">{model["deferred"]}</p>
      <div class="stack" aria-hidden="true"><i style="width:{(100.0 * model["deferred"] / model["total"]) if model["total"] else 0:.2f}%;background:#6d4aff"></i></div>
      <p class="sub">{escape(deferred_sentence)}</p>
    </section>
    <section class="card">
      <h2>Open · High</h2>
      <p class="big" style="color:{high_color}">{model["high"]}</p>
      <div class="mini-bars" aria-hidden="true">{''.join(mini)}</div>
    </section>
  </div>
  <div class="grid2">
    <section class="card">
      <p class="section-label">Defects by page <span class="hint">bar length is the page total</span></p>
      <div class="key">{key_html}</div>
      {''.join(page_bars) or '<p class="sub">No pages in this sheet.</p>'}
    </section>
    <section class="card">
      <p class="section-label">Open defects by assignee <span class="hint">{model["open"]}</span></p>
      <div class="key">{assignee_key}</div>
      {''.join(assignee_bars) or '<p class="sub">No open defects.</p>'}
    </section>
  </div>
  <section class="card table-card">
    <table>
      <thead><tr>{head_html}</tr></thead>
      <tbody>{''.join(body_rows)}</tbody>
    </table>
  </section>
  <div class="note">{note_html(model)}</div>
  <p class="src">{source}</p>
</div>
</body>
</html>
"""


def safe_filename(project: str, snapshot: date) -> str:
    stem = re.sub(r"[^A-Za-z0-9._-]+", "_", project).strip("_") or "Defect_Summary"
    return f"{stem}_Defect_Summary_{snapshot.strftime('%d%b%Y')}"


def build_from_upload(token: str, payload: dict) -> dict:
    with LOCK:
        stored = UPLOADS.get(token)
    if stored is None:
        raise ValueError("That workbook is no longer loaded. Drop the file again.")
    sheets = stored["sheets"]
    sheet_name = (payload.get("sheet") or "").strip()
    if not sheet_name:
        preferred = next((item for item in sheets if item["name"].lower() == "all bugs"), None)
        sheet_name = (preferred or sheets[0])["name"] if sheets else ""
    match = next((item for item in sheets if item["name"] == sheet_name), None)
    if match is None:
        raise ValueError("Choose a sheet from this workbook.")
    columns = payload.get("columns") or match["columns"]
    rows, used_columns = read_rows(stored["data"], sheet_name, columns)
    model = build_model(rows, payload, stored["filename"], sheet_name)
    html = render_report(model)
    download = safe_filename(model["project"], model["snapshot"])
    with LOCK:
        stored["html"] = html
        stored["download"] = download
    headline = {
        "total": model["total"],
        "open": model["open"],
        "closed": model["closed"],
        "deferred": model["deferred"],
        "high": model["high"],
    }
    return {
        "html": html,
        "headline": headline,
        "snapshot": model["snapshot"].isoformat(),
        "downloadName": download,
        "sheet": sheet_name,
        "columns": {key: value for key, value in used_columns.items() if value is not None},
    }


def load_profiles() -> dict:
    if not PROFILES_PATH.exists():
        PROFILES_PATH.write_text(json.dumps(SEED_PROFILES, indent=2), encoding="utf-8")
    try:
        data = json.loads(PROFILES_PATH.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        data = json.loads(json.dumps(SEED_PROFILES))
    data.setdefault("projects", {})
    return data


def save_profile(payload: dict) -> dict:
    project = (payload.get("project") or "").strip()
    if not project:
        raise ValueError("Add a project name before saving.")
    data = load_profiles()
    data["projects"][project] = {
        "project": project,
        "environment": (payload.get("environment") or "").strip(),
        "title": (payload.get("title") or "").strip() or "DEFECT SUMMARY",
        "preparedBy": (payload.get("preparedBy") or "").strip(),
        "role": (payload.get("role") or "").strip() or "QA",
    }
    data["last"] = project
    PROFILES_PATH.write_text(json.dumps(data, indent=2), encoding="utf-8")
    return data


def remember_upload(token: str, filename: str, data: bytes, sheets: list[dict]) -> None:
    with LOCK:
        if token not in UPLOAD_ORDER and len(UPLOAD_ORDER) >= MAX_STORED:
            oldest = UPLOAD_ORDER.pop(0)
            UPLOADS.pop(oldest, None)
        if token not in UPLOAD_ORDER:
            UPLOAD_ORDER.append(token)
        UPLOADS[token] = {"filename": filename, "data": data, "sheets": sheets, "html": "", "download": "Defect_Summary"}


def read_body(handler: BaseHTTPRequestHandler) -> bytes:
    length = int(handler.headers.get("Content-Length", "0") or "0")
    if length < 0 or length > MAX_UPLOAD:
        raise ValueError("That file is too large. Use a workbook under 40 MB.")
    return handler.rfile.read(length)


def send_bytes(handler: BaseHTTPRequestHandler, code: int, body: bytes, content_type: str, filename: str | None = None) -> None:
    handler.send_response(code)
    handler.send_header("Content-Type", content_type)
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("Cache-Control", "no-store")
    if filename:
        handler.send_header("Content-Disposition", f'attachment; filename="{filename}"')
    handler.end_headers()
    handler.wfile.write(body)


def send_json(handler: BaseHTTPRequestHandler, code: int, payload: dict) -> None:
    send_bytes(handler, code, json.dumps(payload).encode("utf-8"), "application/json; charset=utf-8")


def screenshot_html(html: str) -> bytes:
    with tempfile.TemporaryDirectory() as folder:
        root = Path(folder)
        html_path = root / "report.html"
        png_path = root / "report.png"
        html_path.write_text(html, encoding="utf-8")
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch()
            page = browser.new_page(viewport={"width": 1360, "height": 900}, device_scale_factor=2)
            page.goto(html_path.as_uri())
            page.screenshot(path=str(png_path), full_page=True)
            browser.close()
        return png_path.read_bytes()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt: str, *args) -> None:
        return

    def do_GET(self) -> None:
        path = urlparse(self.path).path
        if path in ("/", "/index.html"):
            send_bytes(self, 200, INDEX_PATH.read_bytes(), "text/html; charset=utf-8")
            return
        if path == "/api/profiles":
            send_json(self, 200, load_profiles())
            return
        send_json(self, 404, {"error": "Not found."})

    def do_POST(self) -> None:
        path = urlparse(self.path).path
        try:
            if path == "/api/upload":
                self.handle_upload()
                return
            body = read_body(self)
            payload = json.loads(body.decode("utf-8") or "{}")
            if path == "/api/build":
                send_json(self, 200, build_from_upload(payload.get("token", ""), payload))
                return
            if path == "/api/png":
                self.handle_png(payload)
                return
            if path == "/api/profiles":
                send_json(self, 200, save_profile(payload))
                return
            send_json(self, 404, {"error": "Not found."})
        except ValueError as error:
            send_json(self, 400, {"error": str(error)})
        except Exception as error:
            send_json(self, 500, {"error": f"Could not build the summary. {error}"})

    def handle_upload(self) -> None:
        form = cgi.FieldStorage(
            fp=self.rfile,
            headers=self.headers,
            environ={
                "REQUEST_METHOD": "POST",
                "CONTENT_TYPE": self.headers.get("Content-Type", ""),
                "CONTENT_LENGTH": self.headers.get("Content-Length", "0"),
            },
        )
        if "file" not in form:
            raise ValueError("Choose an Excel workbook.")
        item = form["file"]
        filename = Path(item.filename or "tracker.xlsx").name
        if not filename.lower().endswith((".xlsx", ".xlsm")):
            raise ValueError("Use an .xlsx or .xlsm workbook.")
        data = item.file.read()
        if not data:
            raise ValueError("That workbook is empty.")
        if len(data) > MAX_UPLOAD:
            raise ValueError("That file is too large. Use a workbook under 40 MB.")
        sheets = inspect_workbook(data)
        if not sheets:
            raise ValueError("No sheets with a header row were found.")
        token = secrets.token_urlsafe(12)
        remember_upload(token, filename, data, sheets)
        send_json(self, 200, {"token": token, "filename": filename, "sheets": sheets})

    def handle_png(self, payload: dict) -> None:
        token = payload.get("token", "")
        with LOCK:
            stored = UPLOADS.get(token)
            html = "" if stored is None else stored.get("html") or ""
            download = "Defect_Summary" if stored is None else stored.get("download") or "Defect_Summary"
        if not html:
            raise ValueError("Build the summary before downloading the image.")
        try:
            png = screenshot_html(html)
        except Exception as error:
            raise ValueError(f"The image could not be created. Download the HTML instead. {error}") from error
        send_bytes(self, 200, png, "image/png", f"{download}.png")


def pick_port() -> int:
    import socket

    for port in range(8765, 8775):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                sock.bind((HOST, port))
            except OSError:
                continue
            return port
    raise RuntimeError("Ports 8765–8774 are already in use.")


def main() -> None:
    load_profiles()
    port = pick_port()
    url = f"http://{HOST}:{port}"
    threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    print(f"Defect Studio is running at {url}", flush=True)
    print("Keep this window open. Close it when you are finished.", flush=True)
    ThreadingHTTPServer((HOST, port), Handler).serve_forever()


if __name__ == "__main__":
    main()
