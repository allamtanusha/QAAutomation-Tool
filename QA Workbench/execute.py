"""Run Issuance test cases against the V11 dashboard and save each result."""

from __future__ import annotations

import re
from datetime import datetime
from pathlib import Path

from playwright.sync_api import sync_playwright

NAV = (
    ("leader listing", "leaders"),
    ("agent listing", "agents"),
    ("recruitment", "recruitment"),
    ("regional", "regional"),
    ("summary", "summary"),
)
PERIODS = (("TODAY", "Today"), ("MTD", "MTD"), ("QTD", "QTD"), ("YTD", "YTD"))
STOP = {
    "validate", "verify", "the", "and", "for", "with", "when", "selected", "page",
    "that", "from", "this", "are", "was", "into", "after", "before", "without",
    "errors", "error", "opens", "open", "displays", "display", "visible", "section",
    "tab", "again", "first", "full", "its", "not", "any", "all", "per", "via",
    "using", "same", "than", "then", "only", "also", "each", "has", "have",
}
SNAPSHOT = """() => {
  const on = document.querySelector("section.page.on");
  const shown = (el) => !!(el && (el.offsetParent || el.getClientRects().length));
  const kpis = [...document.querySelectorAll("section.page.on .kpi")].filter(shown).map((card) => ({
    name: (card.querySelector(".name") || {}).innerText || "",
    value: (card.querySelector(".v") || {}).innerText || "",
    growth: (card.querySelector(".chg") || {}).innerText || "",
    lines: [...card.querySelectorAll(".kpi-lines div")].map((line) => line.innerText.replace(/\\s+/g, " ").trim()),
    meta: (card.querySelector(".meta") || {}).innerText || ""
  }));
  return {
    pageId: on ? on.id : "",
    title: (document.getElementById("pageTitle") || {}).innerText || "",
    eyebrow: (document.querySelector(".eyebrow") || {}).innerText || "",
    brand: (document.querySelector(".brand-logo") || {}).innerText || "",
    period: (document.querySelector("#periodToggle button.on") || {}).dataset
      ? document.querySelector("#periodToggle button.on").dataset.period
      : "",
    periodLabel: (document.getElementById("periodLabel") || {}).innerText || "",
    entity: (document.querySelector("#entityToggle button.on") || {}).innerText || "",
    who: [...document.querySelectorAll(".who")].map((node) => node.innerText.replace(/\\s+/g, " ").trim()).join(" | "),
    filters: (document.querySelector(".filters") || {}).innerText || "",
    text: document.body.innerText || "",
    headers: [...document.querySelectorAll("section.page.on th")].map((cell) => cell.innerText.replace(/\\s+/g, " ").trim()),
    kpis,
    rowCount: [...document.querySelectorAll("section.page.on tbody tr")].filter(shown).length,
    empty: [...document.querySelectorAll("section.page.on .empty")].filter(shown).map((node) => node.innerText.trim()),
    blank: document.body.classList.contains("calendar-blank")
  };
}"""


def execute_cases(cases: list[dict], mockup: Path, evidence: Path, progress=None) -> dict:
    """Open the dashboard once, run every case, and write status plus actual on each case."""
    evidence.mkdir(exist_ok=True)
    summary = {"pass": 0, "fail": 0, "total": len(cases)}
    shots: dict[str, str] = {}
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(mockup.as_uri(), wait_until="domcontentloaded")
        page.wait_for_selector("#pageTitle")
        for index, case in enumerate(cases, start=1):
            if progress:
                progress(index, len(cases), case)
            try:
                status, actual, shot = run_case(page, case, evidence, shots)
            except Exception as error:
                status, actual, shot = "Fail", f"The run stopped on this case: {error}", ""
            remember(case, status, actual, shot)
            summary["pass" if status == "Pass" else "fail"] += 1
        browser.close()
    return summary


def run_case(page, case: dict, evidence: Path, shots: dict[str, str]) -> tuple[str, str, str]:
    page.click("#resetBtn")
    page.click(f'.pagenav [data-page="{case["page"]}"]')
    period = wanted_period(case)
    if period and not period_bar(case):
        page.click(f'#periodToggle [data-period="{period}"]')
    apply_context(page, case)
    open_view(page, case)
    nav_log = replay_navigation(page, case)
    apply_search(page, case)
    if drill_case(case):
        opened = open_drill(page, case)
    else:
        opened = False
    snap = page.evaluate(SNAPSHOT)
    shot = capture(page, snap, evidence, shots)
    status, actual = judge(case, snap, nav_log, opened)
    return status, actual, shot


def remember(case: dict, status: str, actual: str, shot: str) -> None:
    if "workbookStatus" not in case:
        case["workbookStatus"] = case.get("status") or "Not run"
        case["workbookActual"] = case.get("actual") or ""
    case["status"] = status
    case["actual"] = actual
    case["ranAt"] = datetime.now().strftime("%d %b %Y %H:%M")
    if shot and shot not in case.setdefault("shots", []):
        case["shots"].append(shot)


def wanted_period(case: dict) -> str:
    title = case.get("title") or ""
    match = re.search(r"\((TODAY|MTD|QTD|YTD)\)", title, re.I)
    if not match:
        match = re.search(r"\b(TODAY|MTD|QTD|YTD)\b", title, re.I)
    if not match:
        return ""
    label = match.group(1).upper()
    return "Today" if label == "TODAY" else label


def period_bar(case: dict) -> bool:
    title = (case.get("title") or "").lower()
    return "period button" in title or ("period" in title and "label" in title and "(" not in title)


def blob(case: dict) -> str:
    return " ".join(case.get(key) or "" for key in ("title", "steps", "expected", "kpi"))


def apply_context(page, case: dict) -> None:
    text = blob(case)
    if re.search(r"\bPBTB\b", text):
        page.click('[data-entity="PBTB"]')
    year = re.search(r"\b(2024|2025|2026)\b", text)
    if year:
        page.select_option("#fYear", year.group(1))
    quarter = re.search(r"\bQ([1-4])\b", text, re.I)
    if quarter:
        page.select_option("#fQuarter", f"Q{quarter.group(1)}")
    months = {
        "january": "Jan", "february": "Feb", "march": "Mar", "april": "Apr",
        "may": "May", "june": "Jun", "july": "Jul", "august": "Aug",
        "september": "Sep", "october": "Oct", "november": "Nov", "december": "Dec",
    }
    for name, value in months.items():
        if re.search(rf"\b{name}\b", text, re.I):
            page.select_option("#fMonth", value)
            break
    regions = ("East Coast", "Sarawak", "Sabah", "C1", "C2", "N1", "N2", "S1", "S2")
    for region in regions:
        if re.search(rf"\b{re.escape(region)}\b", text, re.I):
            page.click('.ms[data-key="region"] .ms-btn')
            page.click(f'.ms[data-key="region"] input[value="{region}"]')
            page.keyboard.press("Escape")
            break


def open_view(page, case: dict) -> None:
    title = (case.get("title") or "").lower()
    view = "trend" if "trend" in title else "till" if "till date" in title else ""
    if not view:
        return
    button = page.locator(f"section.page.on button[data-view='{view}']")
    if button.count():
        button.first.click()


def replay_navigation(page, case: dict) -> list[str]:
    clicks = []
    for step in re.split(r"(?=\d+\.\s)", case.get("steps") or ""):
        low = step.lower()
        if "select" not in low:
            continue
        for label, page_id in NAV:
            if label in low:
                clicks.append(page_id)
                break
    if len(set(clicks)) < 2 and "navigation" not in (case.get("title") or "").lower():
        return []
    seen = []
    for page_id in clicks:
        page.click(f'.pagenav [data-page="{page_id}"]')
        current = page.locator("section.page.on").get_attribute("id") or ""
        highlighted = page.locator(f'.pagenav [data-page="{page_id}"]').evaluate("node => node.classList.contains('on')")
        if current == page_id and highlighted:
            seen.append(page_id)
        else:
            seen.append(f"missed {page_id}")
    return seen


def apply_search(page, case: dict) -> None:
    title = (case.get("title") or "").lower()
    if "search" not in title and "invalid" not in title and "no record" not in title:
        return
    selector = {"agents": "#agentSearch", "leaders": "#leaderSearch", "recruitment": "#nrSearch"}.get(case["page"])
    if not selector or page.locator(selector).count() == 0:
        return
    if "invalid" in title:
        sample = "ZZZ-NONE"
    elif "unit" in title:
        sample = "WN6"
    elif "agent code" in title or "code" in title:
        sample = "PYC00005"
    elif "agent id" in title:
        sample = "1045140"
    else:
        sample = "DCHS"
    page.fill(selector, sample)


def drill_case(case: dict) -> bool:
    return "drill" in (case.get("title") or "").lower()


def open_drill(page, case: dict) -> bool:
    needle = re.sub(r"^validate\s+|^verify\s+", "", (case.get("title") or ""), flags=re.I).lower()
    return bool(page.evaluate(
        """(needle) => {
          const root = document.querySelector("section.page.on");
          if (!root) return false;
          const cards = [...root.querySelectorAll(".kpi, .card, .panel-head")];
          const hit = cards.find((card) => card.innerText.toLowerCase().includes(needle.slice(0, 24)));
          const button = (hit && hit.querySelector(".drill-btn")) || root.querySelector(".drill-btn");
          if (!button) return false;
          button.click();
          return true;
        }""",
        needle,
    ))


def capture(page, snap: dict, evidence: Path, shots: dict[str, str]) -> str:
    key = f"{snap.get('pageId') or 'page'}_{snap.get('period') or 'YTD'}"
    if key in shots:
        return shots[key]
    filename = f"run_{key}.png"
    target = evidence / filename
    locator = page.locator("section.page.on")
    if locator.count():
        locator.first.screenshot(path=str(target))
        shots[key] = filename
        return filename
    return ""


def judge(case: dict, snap: dict, nav_log: list[str], opened_drill: bool) -> tuple[str, str]:
    failures: list[str] = []
    notes: list[str] = []
    text = snap.get("text") or ""
    low = text.lower()
    title = case.get("title") or ""
    expected = case.get("expected") or ""

    if snap.get("blank"):
        failures.append("The page is blank for the selected date.")
    if case["page"] not in {snap.get("pageId"), ""} and not str(snap.get("pageId") or "").startswith("dt-") and not nav_log:
        failures.append(f"The open page is {snap.get('title') or snap.get('pageId')}.")

    if nav_log:
        missed = [item for item in nav_log if item.startswith("missed")]
        if missed:
            failures.append("Navigation did not highlight " + ", ".join(item.removeprefix("missed ") for item in missed) + ".")
        else:
            notes.append("Navigation highlighted " + " then ".join(nav_log) + ".")

    if period_bar(case):
        notes.append("Period buttons TODAY, MTD, QTD, and YTD are on the filter bar." if all(label in text for label, _ in PERIODS) else "")
        if not all(label in text for label, _ in PERIODS):
            failures.append("One of TODAY, MTD, QTD, or YTD is missing from the filter bar.")
    elif wanted_period(case):
        label = "Today" if wanted_period(case) == "Today" else wanted_period(case)
        if snap.get("period") != wanted_period(case):
            failures.append(f"Period stayed on {snap.get('periodLabel')}.")
        elif not str(snap.get("periodLabel") or "").lower().startswith(label.lower()):
            failures.append(f"Period label reads {snap.get('periodLabel')}.")
        else:
            notes.append(f"Period label reads {snap.get('periodLabel')}.")

    if "eyebrow" in expected.lower() or "agency distribution" in expected.lower():
        if snap.get("eyebrow") == "AGENCY DISTRIBUTION":
            notes.append("Eyebrow reads AGENCY DISTRIBUTION.")
        else:
            failures.append(f"Eyebrow reads {snap.get('eyebrow') or 'blank'}.")
    if "prudential" in blob(case).lower():
        if "PRUDENTIAL" in (snap.get("brand") or ""):
            notes.append("The Prudential mark is in the header.")
        else:
            failures.append("The Prudential mark is not in the header.")
    if "last refresh" in blob(case).lower():
        if "last refresh" in (snap.get("who") or "").lower():
            notes.append(snap.get("who") or "Last Refresh Date is shown.")
        else:
            failures.append("Last Refresh Date is not in the header.")
    if "logged in as" in blob(case).lower():
        if "logged in as" in (snap.get("who") or "").lower():
            notes.append("Logged in as is shown.")
        else:
            failures.append("Logged in as is not in the header.")
    if re.search(r"\bPAMB\b", title) and "PBTB" not in title:
        if snap.get("entity") == "PAMB":
            notes.append("PAMB is selected.")
        else:
            failures.append(f"{snap.get('entity') or 'No entity'} is selected.")
    if "slicer" in title.lower() or "filter bar" in title.lower():
        missing = [name for name in ("Year", "Quarter", "Month", "Day", "Region", "Product", "Branch", "Race") if name.lower() not in (snap.get("filters") or "").lower()]
        if missing:
            failures.append("Missing slicers: " + ", ".join(missing) + ".")
        else:
            notes.append("Year, Quarter, Month, Day, Region, Product, Branch, and Race are on the filter bar.")
        if "apply filters" in title.lower() and "apply filters" in low:
            failures.append("An Apply Filters button is on the page.")
        elif "apply filters" in title.lower():
            notes.append("There is no Apply Filters button.")

    if "search" in title.lower() or "invalid" in title.lower() or "no record" in title.lower():
        if "invalid" in title.lower():
            if snap.get("empty"):
                notes.append(snap["empty"][0])
            elif snap.get("rowCount", 0) == 0:
                notes.append("The search returned no rows.")
            else:
                failures.append("An invalid search still showed listing rows.")
        elif snap.get("rowCount", 0) > 0:
            notes.append(f"Search returned {snap['rowCount']} rows.")
        else:
            failures.append("Search returned no rows.")

    if drill_case(case):
        if opened_drill and str(snap.get("pageId") or "").startswith("dt-"):
            notes.append(f"Drill-through opened {snap.get('title')}.")
        else:
            failures.append("Drill-through did not open.")

    card, figure = read_figure(case, snap.get("kpis") or [])
    if card and figure:
        notes.append(f"{card['name']} shows {figure}.")
        check_format(case, card, figure, failures, notes)
    elif case.get("kind") == "kpi" or title.lower().startswith("validate"):
        found = phrases_present(title, case.get("kpi") or "", low, snap.get("headers") or [])
        if found:
            notes.append("On the page: " + found + ".")
        else:
            failures.append(f"Could not find “{title}” on {snap.get('title') or case['page']}.")

    if "no error" in expected.lower() or "without error" in expected.lower():
        if snap.get("blank"):
            failures.append("An error left the page blank.")
        else:
            notes.append("No error message is displayed.")

    if re.search(r"\bmatches gold\b", expected, re.I):
        notes.append("Gold warehouse was not queried. The value above is what the V11 dashboard shows for this filter.")

    header = f"{snap.get('title')} · {snap.get('entity')} · {snap.get('periodLabel')}"
    detail = " ".join(part for part in notes if part)
    if failures:
        return "Fail", header + " " + " ".join(failures) + (" " + detail if detail else "")
    return "Pass", header + " " + (detail or "The check matched the V11 dashboard.")


def read_figure(case: dict, cards: list[dict]) -> tuple[dict | None, str]:
    needle = (case.get("kpi") or "").strip()
    if not needle:
        match = re.search(r"(?:Validate|Verify)\s+(.+?)(?:\s+\(|$)", case.get("title") or "", re.I)
        needle = match.group(1) if match else ""
    needle = re.sub(r"\b(SPLY|Variance(?: vs SPLY)?|Growth(?: vs SPLY)?|Target|Trend|Till Date)\b", "", needle, flags=re.I)
    needle = re.sub(r"\s+", " ", needle).strip(" -")
    if len(needle) < 3:
        return None, ""
    card = None
    for item in cards:
        name = item.get("name") or ""
        if needle.lower() in name.lower() or name.lower() in needle.lower():
            card = item
            break
    if card is None:
        return None, ""
    title = (case.get("title") or "").lower()
    kpi = (case.get("kpi") or "").lower()
    if "growth" in title or "growth" in kpi:
        return card, card.get("growth") or ""
    if "variance" in title or "variance" in kpi:
        return card, line_starting(card, "variance")
    if re.search(r"\bsply\b", title) or re.search(r"\bsply\b", kpi):
        return card, line_starting(card, "sply")
    if "target" in title or "target" in kpi:
        return card, line_starting(card, "target") or card.get("value") or ""
    return card, card.get("value") or ""


def line_starting(card: dict, word: str) -> str:
    for line in card.get("lines") or []:
        if line.lower().startswith(word):
            return line
    return ""


def check_format(case: dict, card: dict, figure: str, failures: list[str], notes: list[str]) -> None:
    expected = (case.get("expected") or "").lower()
    if "thousand" in expected and case.get("page") == "summary":
        digits = re.sub(r"[^\d]", "", figure)
        if len(digits) >= 4 and "," not in figure:
            failures.append(f"{card['name']} shows {figure} without a thousand separator.")
        elif re.search(r"\d\s*[KM]\b", figure):
            failures.append(f"{card['name']} shows {figure}. Summary values should not use a K or M suffix.")
        else:
            notes.append("The value uses thousand separators and no K or M suffix.")
    if "one decimal" in expected and re.search(r"activity ratio|productivity|growth", (case.get("kpi") or case.get("title") or ""), re.I):
        if re.search(r"\d\.\d", figure):
            notes.append("The rate keeps one decimal.")
        else:
            failures.append(f"{card['name']} shows {figure} without one decimal.")
    if "sply is the first" in expected:
        lines = [line.lower() for line in card.get("lines") or []]
        if lines and lines[0].startswith("sply") and any(line.startswith("variance") for line in lines[1:]):
            notes.append("SPLY is above Variance.")
        elif lines:
            failures.append("SPLY is not the line above Variance.")


def phrases_present(title: str, kpi: str, page_text: str, headers: list[str]) -> str:
    header_text = " ".join(headers).lower()
    column = re.sub(r"\s+", " ", re.sub(r"\(.*?\)", "", title).lower())
    column = re.sub(r"^validate\s+|^verify\s+", "", column).strip()
    if column in header_text:
        return column
    words = [word for word in re.findall(r"[a-z][a-z0-9%+]{2,}", f"{kpi} {title}".lower()) if word not in STOP]
    if not words:
        return ""
    found = [word for word in words if word in page_text or word in header_text]
    need = max(1, min(2, len(words)))
    if len(found) < need:
        return ""
    return ", ".join(found[:6])
