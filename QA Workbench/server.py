"""PAMB QA Workbench.

A local test library for the Issuance dashboard: functional and KPI cases,
scripts, execution, Gold-to-source checks, and mockup screenshots.
"""

from __future__ import annotations

import warnings

warnings.filterwarnings("ignore", category=DeprecationWarning, module="cgi")

import cgi
import json
import os
import re
import threading
import webbrowser
from collections import Counter
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import openpyxl
from playwright.sync_api import sync_playwright

from execute import execute_cases

warnings.filterwarnings("ignore", category=DeprecationWarning, module="cgi")
warnings.filterwarnings("ignore", category=UserWarning, module="openpyxl")

ROOT = Path(__file__).resolve().parent
LIBRARY_PATH = ROOT / "library.json"
QUERIES_PATH = ROOT / "queries.json"
EVIDENCE_DIR = ROOT / "evidence"
def find_mockup() -> Path:
    names = ("Issuance_Dashboard-V11.html", "Issuance_Dashboard-V11 18 (1).html")
    folders = (ROOT, Path.home() / "Downloads")
    for folder in folders:
        for name in names:
            candidate = folder / name
            if candidate.exists():
                return candidate
    return ROOT / "Issuance_Dashboard-V11.html"


MOCKUP = find_mockup()
HOST = "127.0.0.1"
LIBRARY_VERSION = 1
MAX_UPLOAD = 40 * 1024 * 1024
RUN_LOCK = threading.Lock()
RUN = {
    "running": False,
    "done": 0,
    "total": 0,
    "pass": 0,
    "fail": 0,
    "current": "",
    "error": "",
    "finished": "",
}

PAGES = [
    {
        "id": "summary",
        "name": "Summary",
        "landing": "Issuance Performance - Summary",
        "sections": [
            "Business Outcomes — Card, Trend View, Till Date",
            "Agency Health — Card, Trend View, Till Date",
            "Upward Mobility",
            "Segment Contribution",
            "Product Mix",
        ],
        "drills": [
            {"id": "dt-biz", "name": "Business Outcomes by region"},
            {"id": "dt-health", "name": "Agency Health by region"},
        ],
        "kpis": ["Total APE", "Total TPC (Issuance)", "Issued cases", "New Recruits", "Total Manpower", "Active Agents", "Activity Ratio", "Productivity", "Average Case Size"],
        "sample": [
            ["Total APE", "380,903,950", "+22.2%"],
            ["Total TPC (Issuance)", "358,435,260", "+26.7%"],
            ["Issued cases", "90,000", "+26.2%"],
            ["New Recruits", "1,000", "−47.2%"],
        ],
    },
    {
        "id": "regional",
        "name": "Regional",
        "landing": "Regional War-Room Performance",
        "sections": ["Regional War-Room Performance", "Five KPI cards", "Region table"],
        "drills": [
            {"id": "dt-region", "name": "Branch breakdown"},
            {"id": "dt-agent", "name": "Agent detail breakdown"},
            {"id": "dt-recruit", "name": "Recruit detail breakdown"},
        ],
        "kpis": ["Issuance APE", "Balance to Go — Issuance APE", "Recruitment progress"],
        "sample": [],
    },
    {
        "id": "recruitment",
        "name": "Recruitment",
        "landing": "Recruitment",
        "sections": [
            "MAPA — Y1 rolling basis and New Recruits",
            "New Recruits trend",
            "3-year Y1 comparison",
            "New Recruit Leader Performance",
            "Unique and Active Recruiter by Rank",
            "Unique and Active Introducer by Rank",
            "Age group and education",
            "Y1 activation and retention",
        ],
        "drills": [
            {"id": "dt-nrlist", "name": "New Recruit Listing"},
            {"id": "dt-y1", "name": "Y1 Recruits rolling basis"},
            {"id": "dt-nr", "name": "New Recruits breakdown"},
            {"id": "dt-urec", "name": "Unique Recruiter by Rank"},
            {"id": "dt-arec", "name": "Active Recruiter by Rank"},
            {"id": "dt-uintro", "name": "Unique Introducer by Rank"},
            {"id": "dt-aintro", "name": "Active Introducer by Rank"},
        ],
        "kpis": ["New Recruits", "Y1 Manpower", "Activity Ratio", "Productivity", "Average Case Size", "Y1 Activation Rate", "Y1 Retention Ratio"],
        "sample": [],
    },
    {
        "id": "leaders",
        "name": "Leader Listing",
        "landing": "Leader Performance & Contribution",
        "sections": ["Leader Performance & Contribution", "Leader Performance Segmentation", "Master Leader Listing"],
        "drills": [],
        "kpis": ["Leader Count", "Group TPC", "Direct Unit", "AM Group"],
        "sample": [],
    },
    {
        "id": "agents",
        "name": "Agent Listing",
        "landing": "Agent Master Listing",
        "sections": ["Agent Master Listing", "Search by Unit Code and Agent Code", "Column sort"],
        "drills": [],
        "kpis": ["Issuance APE listing total"],
        "sample": [],
    },
]

SEEDS = [
    ("summary", Path(r"C:\Users\Tanusha\Downloads\Issuance-Summary-Test cases.xlsx")),
    ("regional", Path(r"C:\Users\Tanusha\Downloads\Issuance-Regression-Regional-Test cases.xlsx")),
    ("recruitment", Path(r"C:\Users\Tanusha\Downloads\Issuance-Recruitment-Test cases.xlsx")),
    ("leaders", Path(r"C:\Users\Tanusha\Downloads\Issuance-LeaderListing-Test cases.xlsx")),
    ("agents", Path(r"C:\Users\Tanusha\Downloads\Issuance-Agent-Listing- Regression -Test cases.xlsx")),
]

STLC = [
    ("Requirement review", "Complete", "BRD reviewed. QA Test Plan V3 signed by Shirley Lai, BA, on 9 Oct 2026."),
    ("Test planning", "Complete", "Scope, environments, entry and exit criteria, and deliverables are in the test plan."),
    ("Test scenario preparation", "Complete", "Scenarios cover landing, filters, navigation, visuals, drill-through, and KPI periods."),
    ("Test case preparation", "In progress", "Summary, Regional, Recruitment, Leader Listing, and Agent Listing packs are in the library."),
    ("Test execution", "In progress", "Regional, Leader Listing, and Agent Listing have results. Summary is not run. Recruitment is in progress."),
    ("Defect logging", "In progress", "SIT defects are logged in the bug tracker. Critical means a wrong KPI or a down system."),
    ("Retesting", "In progress", "Regression packs keep the known Regional page-load fail and clear the cases still to be rerun."),
    ("Regression", "In progress", "Regional and Agent Listing regression workbooks are the current packs."),
    ("SIT", "In progress", "End-to-end check from sample results to the dashboard. Environment in the defect reports is UAT."),
    ("UAT support", "Not started", "Business sign-off is an exit criterion and is still open."),
]

DEFECT_STEPS = [
    ("Identify", "QA records the defect against the page, visual, or KPI."),
    ("Assign", "The defect is assigned to the development or BI owner."),
    ("Open", "Investigation is active. Tracker status: New or In progress."),
    ("Retest", "QA retests the fix. The outcome is Rejected, Deferred, or ready to verify."),
    ("Verified", "The retest matches the expected result."),
    ("Close", "The defect is closed, or it stays Deferred for a later release."),
]

ETL = [
    ("Source files", "DCMS Excel, manual files, submission, PWP, and campaign sources are the reconciliation baseline."),
    ("Azure Data Factory", "Ingestion lands the source extract. QA checks completeness of the load."),
    ("UDP Raw", "Schema, types, nulls, and duplicates are checked before transformation."),
    ("UDP Structured", "Business rules and mappings are checked against the source-to-target map."),
    ("UDP Curated", "Gold figures used by the dashboard are checked here."),
    ("Semantic model", "Measures for APE, TPC, cases, recruits, manpower, and ratios match the KPI catalogue."),
    ("Fabric workspace", "The published dataset is the one the dashboard refreshes from."),
    ("Power BI", "Landing page, pages, visuals, drill-through, and navigation match the V11 mockup and the Gold values."),
]

FILTERS = "Type PAMB · Period TODAY / MTD / QTD / YTD · Year · Quarter · Month · Day · Region · Product · Branch · Race · Agent Segment · Leader Segment"

LIBRARY = {"version": LIBRARY_VERSION, "cases": []}
QUERIES = {}
LOCK = threading.Lock()


def norm_status(value) -> str:
    text = "" if value is None else str(value).replace("\xa0", " ").strip().lower()
    if text in {"", "none"}:
        return "Not run"
    if text == "pass":
        return "Pass"
    if text == "fail":
        return "Fail"
    if text in {"in progress", "in-progress", "wip"}:
        return "In progress"
    return str(value).strip()


def sheet_kind(name: str, headers: list[str]) -> str:
    folded = name.lower()
    if "kpi" in folded or "validation" in folded:
        return "kpi"
    if "functional" in folded:
        return "functional"
    header_text = " ".join(headers).lower()
    if "kpi" in header_text:
        return "kpi"
    return "functional"


def find_header(rows):
    for index, row in enumerate(rows[:8]):
        labels = ["" if cell is None else str(cell).strip() for cell in row]
        norms = [label.lower() for label in labels]
        if any(label in norms for label in ("test case id", "test id")):
            return index, labels
    return None, []


def column_index(headers: list[str], *names: str):
    norms = [header.lower() for header in headers]
    for name in names:
        if name in norms:
            return norms.index(name)
    return None


def cell(row, index) -> str:
    if index is None or index >= len(row) or row[index] is None:
        return ""
    return str(row[index]).replace("\xa0", " ").strip()


def import_workbook(data: bytes, filename: str, page_id: str) -> list[dict]:
    workbook = openpyxl.load_workbook(BytesIO(data), data_only=True)
    found = []
    for sheet_name in workbook.sheetnames:
        ws = workbook[sheet_name]
        rows = list(ws.iter_rows(values_only=True))
        header_at, headers = find_header(rows)
        if header_at is None:
            continue
        kind = sheet_kind(sheet_name, headers)
        indexes = {
            "id": column_index(headers, "test case id", "test id"),
            "title": column_index(headers, "test scenario", "test case description"),
            "kpi": column_index(headers, "kpi name- catalogue", "kpi name- catalague", "kpi id"),
            "pre": column_index(headers, "preconditions", "pre-condition"),
            "steps": column_index(headers, "test steps"),
            "expected": column_index(headers, "expected result"),
            "actual": column_index(headers, "actual result"),
            "status": column_index(headers, "status", "test result", "pass / fail"),
            "severity": column_index(headers, "severity"),
            "filters": column_index(headers, "filters (data for ref)"),
            "comment": column_index(headers, "comment", "comments"),
        }
        seen = Counter()
        for raw in rows[header_at + 1 :]:
            if raw is None or not any(value not in (None, "") for value in raw):
                continue
            source_id = cell(raw, indexes["id"])
            title = cell(raw, indexes["title"])
            if not source_id and not title:
                continue
            if source_id.lower() in {"test case id", "test id"}:
                continue
            seen[source_id] += 1
            suffix = "" if seen[source_id] == 1 else f"-{seen[source_id]}"
            case_key = source_id or f"ROW-{header_at + seen[source_id]}"
            found.append({
                "id": f"{page_id}:{kind}:{case_key}{suffix}",
                "page": page_id,
                "kind": kind,
                "sourceId": case_key + suffix,
                "title": title or cell(raw, indexes["kpi"]) or case_key,
                "kpi": cell(raw, indexes["kpi"]),
                "pre": cell(raw, indexes["pre"]),
                "steps": cell(raw, indexes["steps"]),
                "expected": cell(raw, indexes["expected"]),
                "actual": cell(raw, indexes["actual"]),
                "status": norm_status(raw[indexes["status"]] if indexes["status"] is not None and indexes["status"] < len(raw) else ""),
                "severity": cell(raw, indexes["severity"]),
                "filters": cell(raw, indexes["filters"]),
                "comment": cell(raw, indexes["comment"]),
                "pack": filename,
                "shots": [],
            })
    workbook.close()
    return found


def tally(cases: list[dict]) -> dict:
    counts = Counter(case["status"] for case in cases)
    return {
        "total": len(cases),
        "pass": counts["Pass"],
        "fail": counts["Fail"],
        "progress": counts["In progress"],
        "blank": counts["Not run"],
    }


def page_by_id(page_id: str) -> dict:
    return next(page for page in PAGES if page["id"] == page_id)


def catalog() -> dict:
    cases = LIBRARY["cases"]
    pages = []
    for page in PAGES:
        functional = [case for case in cases if case["page"] == page["id"] and case["kind"] == "functional"]
        kpi = [case for case in cases if case["page"] == page["id"] and case["kind"] == "kpi"]
        pages.append({
            **page,
            "functional": tally(functional),
            "kpi": tally(kpi),
            "execution": tally(functional + kpi),
        })
    kpi_cases = [case for case in cases if case["kind"] == "kpi"]
    mismatches = [case for case in kpi_cases if case["status"] == "Fail"]
    return {
        "project": "PAMB Issuance Dashboard",
        "mockup": MOCKUP.name,
        "filters": FILTERS,
        "refreshed": "12 Nov 2026, 05:36 PM",
        "pages": pages,
        "gold": {
            "queries": len(PAGES),
            "results": tally(kpi_cases),
            "mismatches": len(mismatches),
        },
        "stlc": [{"name": name, "status": status, "detail": detail} for name, status, detail in STLC],
        "defects": [{"name": name, "detail": detail} for name, detail in DEFECT_STEPS],
        "etl": [{"name": name, "detail": detail} for name, detail in ETL],
        "severities": [
            ["Critical", "System unavailable or a KPI is wrong"],
            ["High", "Major function is impacted"],
            ["Medium", "Part of a function is impacted"],
            ["Low", "Cosmetic or formatting"],
        ],
    }


def cases_for(page_id: str, kind: str) -> list[dict]:
    cases = LIBRARY["cases"]
    if kind == "execution":
        selected = [case for case in cases if case["page"] == page_id]
    elif kind in {"functional", "kpi"}:
        selected = [case for case in cases if case["page"] == page_id and case["kind"] == kind]
    else:
        selected = []
    return selected


def script_for(page_id: str) -> str:
    page = page_by_id(page_id)
    lines = [
        f"# Functional UI script — {page['name']}",
        f"# Generated from the imported test steps.",
        f"# Mockup: {MOCKUP.name}",
        "# Open the page, follow the steps, and save a screenshot with the result.",
        "",
        "from pathlib import Path",
        "from playwright.sync_api import sync_playwright",
        "",
        f"MOCKUP = Path(r'{MOCKUP}')",
        f"PAGE = '{page_id}'",
        "",
        "def open_page(page):",
        "    page.goto(MOCKUP.as_uri())",
        "    page.click('[data-page=\"' + PAGE + '\"]')",
        "",
    ]
    for case in cases_for(page_id, "functional"):
        function_name = re.sub(r"[^a-z0-9]+", "_", case["sourceId"].lower()).strip("_") or "case"
        shot = case["id"].replace(":", "_")
        lines.append(f"def test_{function_name}(page):")
        lines.append(f"    # {case['title']}")
        lines.append("    open_page(page)")
        for step in [part.strip() for part in re.split(r"\s(?=\d+\.\s)", case["steps"]) if part.strip()]:
            safe_step = step.replace("\n", " ")
            lines.append(f"    # {safe_step}")
        lines.append(f"    page.locator('#{page_id}').screenshot(path=r'evidence/{shot}.png')")
        lines.append("")
    if len(lines) < 16:
        lines.append(f"# No functional cases are loaded for {page['name']}.")
    return "\n".join(lines)


def save_library() -> None:
    LIBRARY_PATH.write_text(json.dumps(LIBRARY, ensure_ascii=False), encoding="utf-8")


def save_queries() -> None:
    QUERIES_PATH.write_text(json.dumps(QUERIES, ensure_ascii=False, indent=2), encoding="utf-8")


def seed_library() -> None:
    global LIBRARY, QUERIES
    if LIBRARY_PATH.exists():
        loaded = json.loads(LIBRARY_PATH.read_text(encoding="utf-8"))
        if loaded.get("version") == LIBRARY_VERSION and loaded.get("cases"):
            LIBRARY = loaded
            if QUERIES_PATH.exists():
                QUERIES = json.loads(QUERIES_PATH.read_text(encoding="utf-8"))
            return
    cases = []
    for page_id, path in SEEDS:
        if not path.exists():
            print(f"Missing sample: {path.name}", flush=True)
            continue
        imported = import_workbook(path.read_bytes(), path.name, page_id)
        cases.extend(imported)
        print(f"Loaded {len(imported)} cases from {path.name}", flush=True)
    LIBRARY = {"version": LIBRARY_VERSION, "cases": cases}
    save_library()
    if QUERIES_PATH.exists():
        QUERIES = json.loads(QUERIES_PATH.read_text(encoding="utf-8"))


def replace_page(page_id: str, imported: list[dict]) -> None:
    kinds = {case["kind"] for case in imported}
    LIBRARY["cases"] = [
        case for case in LIBRARY["cases"]
        if not (case["page"] == page_id and case["kind"] in kinds)
    ] + imported
    save_library()


def add_case(payload: dict) -> dict:
    page_id = payload.get("page") or "summary"
    kind = payload.get("kind") or "functional"
    title = (payload.get("title") or "").strip()
    if not title:
        raise ValueError("Add a test scenario before saving the case.")
    source_id = (payload.get("sourceId") or "").strip() or f"NEW-{datetime.now().strftime('%H%M%S')}"
    case = {
        "id": f"{page_id}:{kind}:{source_id}",
        "page": page_id,
        "kind": kind,
        "sourceId": source_id,
        "title": title,
        "kpi": (payload.get("kpi") or "").strip(),
        "pre": (payload.get("pre") or "").strip(),
        "steps": (payload.get("steps") or "").strip(),
        "expected": (payload.get("expected") or "").strip(),
        "actual": (payload.get("actual") or "").strip(),
        "status": norm_status(payload.get("status") or "Not run"),
        "severity": (payload.get("severity") or "").strip(),
        "filters": FILTERS,
        "comment": "",
        "pack": "Created in QA Workbench",
        "shots": [],
    }
    LIBRARY["cases"] = [item for item in LIBRARY["cases"] if item["id"] != case["id"]] + [case]
    save_library()
    return case


def cases_for_run(payload: dict) -> list[dict]:
    case_id = payload.get("id") or ""
    if case_id:
        return [case for case in LIBRARY["cases"] if case["id"] == case_id]
    if payload.get("scope") == "all":
        return list(LIBRARY["cases"])
    page_id = payload.get("page") or ""
    kind = payload.get("kind") or "functional"
    return cases_for(page_id, kind)


def start_execution(payload: dict) -> dict:
    with RUN_LOCK:
        if RUN["running"]:
            raise ValueError("A run is already in progress.")
        selected = cases_for_run(payload)
        if not selected:
            raise ValueError("There are no cases to run.")
        RUN.update({
            "running": True,
            "done": 0,
            "total": len(selected),
            "pass": 0,
            "fail": 0,
            "current": "Opening the V11 dashboard…",
            "error": "",
            "finished": "",
        })
    threading.Thread(target=execute_background, args=(selected,), daemon=True).start()
    return {"started": True, "total": len(selected)}


def execute_background(selected: list[dict]) -> None:
    def progress(index: int, total: int, case: dict) -> None:
        RUN["done"] = index - 1
        RUN["current"] = f"{case.get('sourceId', '')} {case.get('title', '')}".strip()
        if index % 40 == 0:
            save_library()

    try:
        summary = execute_cases(selected, MOCKUP, EVIDENCE_DIR, progress)
        RUN["pass"] = summary["pass"]
        RUN["fail"] = summary["fail"]
        RUN["done"] = summary["total"]
        RUN["current"] = "Results saved."
    except Exception as error:
        RUN["error"] = str(error)
    finally:
        save_library()
        RUN["running"] = False
        RUN["finished"] = datetime.now().strftime("%H:%M")


def update_case(payload: dict) -> dict:
    case_id = payload.get("id")
    for case in LIBRARY["cases"]:
        if case["id"] == case_id:
            if "status" in payload:
                case["status"] = norm_status(payload.get("status"))
            if "actual" in payload:
                case["actual"] = str(payload.get("actual") or "")
            save_library()
            return case
    raise ValueError("That case is not in the library.")


def attach_shot(case_id: str, filename: str) -> None:
    for case in LIBRARY["cases"]:
        if case["id"] == case_id:
            if filename not in case["shots"]:
                case["shots"].append(filename)
            save_library()
            return
    raise ValueError("That case is not in the library.")


def capture_case(case_id: str) -> str:
    case = next((item for item in LIBRARY["cases"] if item["id"] == case_id), None)
    if case is None:
        raise ValueError("That case is not in the library.")
    if not MOCKUP.exists():
        raise ValueError("The V11 mockup was not found in Downloads.")
    EVIDENCE_DIR.mkdir(exist_ok=True)
    filename = case_id.replace(":", "_") + ".png"
    target = EVIDENCE_DIR / filename
    page_id = case["page"]
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(MOCKUP.as_uri())
        page.click(f'[data-page="{page_id}"]')
        page.locator(f"section#{page_id}").screenshot(path=str(target))
        browser.close()
    attach_shot(case_id, filename)
    return filename


def read_body(handler: BaseHTTPRequestHandler) -> bytes:
    length = int(handler.headers.get("Content-Length", "0") or "0")
    if length > MAX_UPLOAD:
        raise ValueError("That file is larger than 40 MB.")
    return handler.rfile.read(length)


def send_bytes(handler, code, body, content_type, filename=None):
    handler.send_response(code)
    handler.send_header("Content-Type", content_type)
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("Cache-Control", "no-store")
    if filename:
        handler.send_header("Content-Disposition", f'attachment; filename="{filename}"')
    handler.end_headers()
    handler.wfile.write(body)


def send_json(handler, code, payload):
    send_bytes(handler, code, json.dumps(payload, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        return

    def do_GET(self):
        path = urlparse(self.path).path
        query = parse_qs(urlparse(self.path).query)
        try:
            if path in ("/", "/index.html"):
                send_bytes(self, 200, (ROOT / "index.html").read_bytes(), "text/html; charset=utf-8")
                return
            if path == "/mockup":
                send_bytes(self, 200, mockup_page(), "text/html; charset=utf-8")
                return
            if path == "/api/catalog":
                send_json(self, 200, catalog())
                return
            if path == "/api/run":
                send_json(self, 200, RUN)
                return
            if path == "/api/cases":
                page_id = query.get("page", ["summary"])[0]
                kind = query.get("kind", ["functional"])[0]
                send_json(self, 200, {"cases": cases_for(page_id, kind), "tally": tally(cases_for(page_id, kind))})
                return
            if path == "/api/script":
                page_id = query.get("page", ["summary"])[0]
                send_json(self, 200, {"script": script_for(page_id), "page": page_by_id(page_id)["name"]})
                return
            if path == "/api/gold":
                kpi_cases = [case for case in LIBRARY["cases"] if case["kind"] == "kpi"]
                mismatches = [case for case in kpi_cases if case["status"] == "Fail"]
                send_json(self, 200, {
                    "queries": [
                        {
                            "page": page["id"],
                            "name": page["name"],
                            "rule": "The dashboard value matches Source and Gold for the same entity, period, and slicers.",
                            "filters": FILTERS,
                            "note": QUERIES.get(page["id"], ""),
                        }
                        for page in PAGES
                    ],
                    "results": kpi_cases,
                    "mismatches": mismatches,
                })
                return
            if path.startswith("/evidence/"):
                filename = Path(path).name
                target = EVIDENCE_DIR / filename
                if not target.exists():
                    send_json(self, 404, {"error": "Screenshot not found."})
                    return
                send_bytes(self, 200, target.read_bytes(), "image/png")
                return
            send_json(self, 404, {"error": "Not found."})
        except Exception as error:
            send_json(self, 500, {"error": str(error)})

    def do_POST(self):
        path = urlparse(self.path).path
        try:
            if path == "/api/import":
                self.handle_import()
                return
            if path == "/api/evidence":
                self.handle_evidence()
                return
            payload = json.loads(read_body(self).decode("utf-8") or "{}")
            if path == "/api/cases":
                send_json(self, 200, add_case(payload))
                return
            if path == "/api/status":
                send_json(self, 200, update_case(payload))
                return
            if path == "/api/run":
                send_json(self, 200, start_execution(payload))
                return
            if path == "/api/capture":
                filename = capture_case(payload.get("id", ""))
                send_json(self, 200, {"file": filename})
                return
            if path == "/api/query":
                page_id = payload.get("page") or ""
                if page_id not in {page["id"] for page in PAGES}:
                    raise ValueError("Choose a dashboard page.")
                QUERIES[page_id] = str(payload.get("note") or "")
                save_queries()
                send_json(self, 200, {"saved": True})
                return
            send_json(self, 404, {"error": "Not found."})
        except ValueError as error:
            send_json(self, 400, {"error": str(error)})
        except Exception as error:
            send_json(self, 500, {"error": str(error)})

    def handle_import(self):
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
            raise ValueError("Choose a sample workbook.")
        item = form["file"]
        filename = Path(item.filename or "sample.xlsx").name
        if not filename.lower().endswith((".xlsx", ".xlsm")):
            raise ValueError("Use an .xlsx sample workbook.")
        page_id = form.getfirst("page") or guess_page(filename)
        data = item.file.read()
        imported = import_workbook(data, filename, page_id)
        if not imported:
            raise ValueError("No test-case sheet was found. The sample needs a Test Case ID column.")
        replace_page(page_id, imported)
        send_json(self, 200, {"page": page_id, "imported": len(imported), "catalog": catalog()})

    def handle_evidence(self):
        form = cgi.FieldStorage(
            fp=self.rfile,
            headers=self.headers,
            environ={
                "REQUEST_METHOD": "POST",
                "CONTENT_TYPE": self.headers.get("Content-Type", ""),
                "CONTENT_LENGTH": self.headers.get("Content-Length", "0"),
            },
        )
        case_id = form.getfirst("id") or ""
        if "file" not in form:
            raise ValueError("Choose a screenshot.")
        item = form["file"]
        raw_name = Path(item.filename or "evidence.png").name
        if not raw_name.lower().endswith((".png", ".jpg", ".jpeg", ".webp")):
            raise ValueError("Use a PNG or JPG screenshot.")
        EVIDENCE_DIR.mkdir(exist_ok=True)
        filename = case_id.replace(":", "_") + "_" + re.sub(r"[^A-Za-z0-9._-]+", "_", raw_name)
        (EVIDENCE_DIR / filename).write_bytes(item.file.read())
        attach_shot(case_id, filename)
        send_json(self, 200, {"file": filename})


def mockup_page() -> bytes:
    text = MOCKUP.read_text(encoding="utf-8")
    if "hashchange" not in text:
        needle = 'show(titles[start] ? start : "summary");'
        addition = """show(titles[start] ? start : "summary");
  window.addEventListener("hashchange", () => {
    const next = (location.hash || "#/summary").replace(/^#\\/?/, "");
    show(titles[next] ? next : "summary");
  });"""
        if needle in text:
            text = text.replace(needle, addition, 1)
    return text.encode("utf-8")


def guess_page(filename: str) -> str:
    name = filename.lower()
    if "recruit" in name:
        return "recruitment"
    if "leader" in name:
        return "leaders"
    if "agent" in name:
        return "agents"
    if "region" in name:
        return "regional"
    return "summary"


def pick_port() -> int:
    import socket

    for port in range(8780, 8790):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            try:
                sock.bind((HOST, port))
            except OSError:
                continue
            return port
    raise RuntimeError("Ports 8780–8789 are already in use.")


def main() -> None:
    EVIDENCE_DIR.mkdir(exist_ok=True)
    print("Loading the Issuance test packs…", flush=True)
    seed_library()
    print(f"{len(LIBRARY['cases'])} cases ready.", flush=True)
    port = pick_port()
    url = f"http://{HOST}:{port}"
    if os.environ.get("QA_NO_BROWSER") != "1":
        threading.Timer(0.4, lambda: webbrowser.open(url)).start()
    print(f"QA Workbench is running at {url}", flush=True)
    print("Keep this window open. Close it when you are finished.", flush=True)
    ThreadingHTTPServer((HOST, port), Handler).serve_forever()


if __name__ == "__main__":
    main()
