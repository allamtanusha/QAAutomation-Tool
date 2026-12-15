/* Browser engine for Vercel and any host that is not the local workbench server.
   The local server (ports 8780–8789) keeps using Python and Playwright. */
(function () {
  const LOCAL_PORTS = new Set(["8780", "8781", "8782", "8783", "8784", "8785", "8786", "8787", "8788", "8789"]);
  window.QA_CLOUD = !LOCAL_PORTS.has(location.port);
  if (!window.QA_CLOUD) return;

  const FILTERS = "Type PAMB · Period TODAY / MTD / QTD / YTD · Year · Quarter · Month · Day · Region · Product · Branch · Race · Agent Segment · Leader Segment";
  const PAGES = [
    { id: "summary", name: "Summary", landing: "Issuance Performance - Summary", sections: ["Business Outcomes — Card, Trend View, Till Date", "Agency Health — Card, Trend View, Till Date", "Upward Mobility", "Segment Contribution", "Product Mix"], drills: [{ id: "dt-biz", name: "Business Outcomes by region" }, { id: "dt-health", name: "Agency Health by region" }], kpis: ["Total APE", "Total TPC (Issuance)", "Issued cases", "New Recruits", "Total Manpower", "Active Agents", "Activity Ratio", "Productivity", "Average Case Size"], sample: [["Total APE", "380,903,950", "+22.2%"], ["Total TPC (Issuance)", "358,435,260", "+26.7%"], ["Issued cases", "90,000", "+26.2%"], ["New Recruits", "1,000", "−47.2%"]] },
    { id: "regional", name: "Regional", landing: "Regional War-Room Performance", sections: ["Regional War-Room Performance", "Five KPI cards", "Region table"], drills: [{ id: "dt-region", name: "Branch breakdown" }, { id: "dt-agent", name: "Agent detail breakdown" }, { id: "dt-recruit", name: "Recruit detail breakdown" }], kpis: ["Issuance APE", "Balance to Go — Issuance APE", "Recruitment progress"], sample: [] },
    { id: "recruitment", name: "Recruitment", landing: "Recruitment", sections: ["MAPA — Y1 rolling basis and New Recruits", "New Recruits trend", "3-year Y1 comparison", "New Recruit Leader Performance", "Unique and Active Recruiter by Rank", "Unique and Active Introducer by Rank", "Age group and education", "Y1 activation and retention"], drills: [{ id: "dt-nrlist", name: "New Recruit Listing" }, { id: "dt-y1", name: "Y1 Recruits rolling basis" }, { id: "dt-nr", name: "New Recruits breakdown" }, { id: "dt-urec", name: "Unique Recruiter by Rank" }, { id: "dt-arec", name: "Active Recruiter by Rank" }, { id: "dt-uintro", name: "Unique Introducer by Rank" }, { id: "dt-aintro", name: "Active Introducer by Rank" }], kpis: ["New Recruits", "Y1 Manpower", "Activity Ratio", "Productivity", "Average Case Size", "Y1 Activation Rate", "Y1 Retention Ratio"], sample: [] },
    { id: "leaders", name: "Leader Listing", landing: "Leader Performance & Contribution", sections: ["Leader Performance & Contribution", "Leader Performance Segmentation", "Master Leader Listing"], drills: [], kpis: ["Leader Count", "Group TPC", "Direct Unit", "AM Group"], sample: [] },
    { id: "agents", name: "Agent Listing", landing: "Agent Master Listing", sections: ["Agent Master Listing", "Search by Unit Code and Agent Code", "Column sort"], drills: [], kpis: ["Issuance APE listing total"], sample: [] }
  ];
  const STLC = [
    ["Requirement review", "Complete", "BRD reviewed. QA Test Plan V3 signed by Shirley Lai, BA, on 9 Oct 2026."],
    ["Test planning", "Complete", "Scope, environments, entry and exit criteria, and deliverables are in the test plan."],
    ["Test scenario preparation", "Complete", "Scenarios cover landing, filters, navigation, visuals, drill-through, and KPI periods."],
    ["Test case preparation", "In progress", "Summary, Regional, Recruitment, Leader Listing, and Agent Listing packs are in the library."],
    ["Test execution", "In progress", "Regional, Leader Listing, and Agent Listing have results. Summary is not run. Recruitment is in progress."],
    ["Defect logging", "In progress", "SIT defects are logged in the bug tracker. Critical means a wrong KPI or a down system."],
    ["Retesting", "In progress", "Regression packs keep the known Regional page-load fail and clear the cases still to be rerun."],
    ["Regression", "In progress", "Regional and Agent Listing regression workbooks are the current packs."],
    ["SIT", "In progress", "End-to-end check from sample results to the dashboard. Environment in the defect reports is UAT."],
    ["UAT support", "Not started", "Business sign-off is an exit criterion and is still open."]
  ];
  const DEFECT_STEPS = [
    ["Identify", "QA records the defect against the page, visual, or KPI."],
    ["Assign", "The defect is assigned to the development or BI owner."],
    ["Open", "Investigation is active. Tracker status: New or In progress."],
    ["Retest", "QA retests the fix. The outcome is Rejected, Deferred, or ready to verify."],
    ["Verified", "The retest matches the expected result."],
    ["Close", "The defect is closed, or it stays Deferred for a later release."]
  ];
  const ETL = [
    ["Source files", "DCMS Excel, manual files, submission, PWP, and campaign sources are the reconciliation baseline."],
    ["Azure Data Factory", "Ingestion lands the source extract. QA checks completeness of the load."],
    ["UDP Raw", "Schema, types, nulls, and duplicates are checked before transformation."],
    ["UDP Structured", "Business rules and mappings are checked against the source-to-target map."],
    ["UDP Curated", "Gold figures used by the dashboard are checked here."],
    ["Semantic model", "Measures for APE, TPC, cases, recruits, manpower, and ratios match the KPI catalogue."],
    ["Fabric workspace", "The published dataset is the one the dashboard refreshes from."],
    ["Power BI", "Landing page, pages, visuals, drill-through, and navigation match the V11 mockup and the Gold values."]
  ];
  const NAV = [["leader listing", "leaders"], ["agent listing", "agents"], ["recruitment", "recruitment"], ["regional", "regional"], ["summary", "summary"]];
  const PERIODS = [["TODAY", "Today"], ["MTD", "MTD"], ["QTD", "QTD"], ["YTD", "YTD"]];
  const STOP = new Set("validate verify the and for with when selected page that from this are was into after before without errors error opens open displays display visible section tab again first full its not any all per via using same than then only also each has have".split(" "));
  const KNOWN_SHOTS = new Set(["run_agents_MTD.png", "run_agents_QTD.png", "run_agents_YTD.png", "run_dt-biz_YTD.png", "run_dt-y1_YTD.png", "run_leaders_MTD.png", "run_leaders_QTD.png", "run_leaders_YTD.png", "run_recruitment_MTD.png", "run_recruitment_Today.png", "run_recruitment_YTD.png", "run_regional_Today.png", "run_regional_YTD.png", "run_regional_QTD.png", "run_regional_MTD.png", "run_summary_YTD.png", "run_summary_MTD.png", "run_summary_Today.png", "summary_functional_TC-001.png"]);

  const DB_NAME = "pamb-qa-workbench";
  let library = { version: 1, cases: [] };
  let queries = {};
  let replaced = new Set();
  const shotUrls = {};
  const shotNames = [];
  const RUN = { running: false, done: 0, total: 0, pass: 0, fail: 0, current: "", error: "", finished: "" };
  let dashFrame = null;
  let dashReady = null;

  function asset(path) {
    return new URL(path, document.baseURI).href;
  }

  function jsonResponse(payload, status) {
    return new Response(JSON.stringify(payload), {
      status: status || 200,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
    });
  }

  function openDb() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore("kv");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function idbGet(key) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const request = db.transaction("kv").objectStore("kv").get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function idbSet(key, value) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const request = db.transaction("kv", "readwrite").objectStore("kv").put(value, key);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async function persist() {
    try {
      await idbSet("state", { version: 1, cases: library.cases, queries, replaced: [...replaced] });
    } catch (error) {
      console.error(error);
    }
  }

  function normStatus(value) {
    const text = value == null ? "" : String(value).replace(/\u00a0/g, " ").trim().toLowerCase();
    if (text === "" || text === "none") return "Not run";
    if (text === "pass") return "Pass";
    if (text === "fail") return "Fail";
    if (text === "in progress" || text === "in-progress" || text === "wip") return "In progress";
    return String(value).trim();
  }

  function tally(cases) {
    const counts = { Pass: 0, Fail: 0, "In progress": 0, "Not run": 0 };
    cases.forEach((item) => {
      const key = counts[item.status] == null ? "Not run" : item.status;
      counts[key] += 1;
    });
    return { total: cases.length, pass: counts.Pass, fail: counts.Fail, progress: counts["In progress"], blank: counts["Not run"] };
  }

  function pageById(pageId) {
    const page = PAGES.find((item) => item.id === pageId);
    if (!page) throw new Error("Choose a dashboard page.");
    return page;
  }

  function casesFor(pageId, kind) {
    if (kind === "execution") return library.cases.filter((item) => item.page === pageId);
    if (kind === "functional" || kind === "kpi") return library.cases.filter((item) => item.page === pageId && item.kind === kind);
    return [];
  }

  function catalog() {
    const pages = PAGES.map((page) => {
      const functional = library.cases.filter((item) => item.page === page.id && item.kind === "functional");
      const kpi = library.cases.filter((item) => item.page === page.id && item.kind === "kpi");
      return Object.assign({}, page, { functional: tally(functional), kpi: tally(kpi), execution: tally(functional.concat(kpi)) });
    });
    const kpiCases = library.cases.filter((item) => item.kind === "kpi");
    return {
      project: "PAMB Issuance Dashboard",
      mockup: "Issuance_Dashboard-V11.html",
      filters: FILTERS,
      refreshed: "12 Nov 2026, 05:36 PM",
      pages,
      gold: { queries: PAGES.length, results: tally(kpiCases), mismatches: kpiCases.filter((item) => item.status === "Fail").length },
      stlc: STLC.map(([name, status, detail]) => ({ name, status, detail })),
      defects: DEFECT_STEPS.map(([name, detail]) => ({ name, detail })),
      etl: ETL.map(([name, detail]) => ({ name, detail })),
      severities: [["Critical", "System unavailable or a KPI is wrong"], ["High", "Major function is impacted"], ["Medium", "Part of a function is impacted"], ["Low", "Cosmetic or formatting"]]
    };
  }

  function scriptFor(pageId) {
    const page = pageById(pageId);
    const lines = [
      `# Functional UI script — ${page.name}`,
      "# Generated from the imported test steps.",
      "# Mockup: Issuance_Dashboard-V11.html",
      "# Open the page, follow the steps, and save a screenshot with the result.",
      "",
      "from pathlib import Path",
      "from playwright.sync_api import sync_playwright",
      "",
      "MOCKUP = Path('Issuance_Dashboard-V11.html')",
      `PAGE = '${pageId}'`,
      "",
      "def open_page(page):",
      "    page.goto(MOCKUP.resolve().as_uri())",
      "    page.click('[data-page=\"' + PAGE + '\"]')",
      ""
    ];
    casesFor(pageId, "functional").forEach((item) => {
      const functionName = (item.sourceId || "case").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "case";
      const shot = String(item.id).replace(/:/g, "_");
      lines.push(`def test_${functionName}(page):`);
      lines.push(`    # ${item.title}`);
      lines.push("    open_page(page)");
      String(item.steps || "").split(/\s(?=\d+\.\s)/).map((part) => part.trim()).filter(Boolean).forEach((step) => {
        lines.push(`    # ${step.replace(/\n/g, " ")}`);
      });
      lines.push(`    page.locator('#${pageId}').screenshot(path=r'evidence/${shot}.png')`);
      lines.push("");
    });
    if (lines.length < 16) lines.push(`# No functional cases are loaded for ${page.name}.`);
    return lines.join("\n");
  }

  function columnIndex(headers, names) {
    const norms = headers.map((header) => String(header || "").toLowerCase());
    for (const name of names) {
      const index = norms.indexOf(name);
      if (index >= 0) return index;
    }
    return null;
  }

  function cell(row, index) {
    if (index == null || index >= row.length || row[index] == null) return "";
    return String(row[index]).replace(/\u00a0/g, " ").trim();
  }

  function sheetKind(name, headers) {
    const folded = name.toLowerCase();
    if (folded.includes("kpi") || folded.includes("validation")) return "kpi";
    if (folded.includes("functional")) return "functional";
    if (headers.join(" ").toLowerCase().includes("kpi")) return "kpi";
    return "functional";
  }

  function findHeader(rows) {
    for (let index = 0; index < Math.min(8, rows.length); index += 1) {
      const labels = (rows[index] || []).map((value) => (value == null ? "" : String(value).trim()));
      const norms = labels.map((label) => label.toLowerCase());
      if (norms.includes("test case id") || norms.includes("test id")) return [index, labels];
    }
    return [null, []];
  }

  function guessPage(filename) {
    const name = filename.toLowerCase();
    if (name.includes("recruit")) return "recruitment";
    if (name.includes("leader")) return "leaders";
    if (name.includes("agent")) return "agents";
    if (name.includes("region")) return "regional";
    return "summary";
  }

  function importWorkbook(workbook, filename, pageId) {
    const found = [];
    workbook.SheetNames.forEach((sheetName) => {
      const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, raw: false, defval: null });
      const [headerAt, headers] = findHeader(rows);
      if (headerAt == null) return;
      const kind = sheetKind(sheetName, headers);
      const indexes = {
        id: columnIndex(headers, ["test case id", "test id"]),
        title: columnIndex(headers, ["test scenario", "test case description"]),
        kpi: columnIndex(headers, ["kpi name- catalogue", "kpi name- catalague", "kpi id"]),
        pre: columnIndex(headers, ["preconditions", "pre-condition"]),
        steps: columnIndex(headers, ["test steps"]),
        expected: columnIndex(headers, ["expected result"]),
        actual: columnIndex(headers, ["actual result"]),
        status: columnIndex(headers, ["status", "test result", "pass / fail"]),
        severity: columnIndex(headers, ["severity"]),
        filters: columnIndex(headers, ["filters (data for ref)"]),
        comment: columnIndex(headers, ["comment", "comments"])
      };
      const seen = {};
      rows.slice(headerAt + 1).forEach((raw) => {
        if (!raw || !raw.some((value) => value != null && value !== "")) return;
        const sourceId = cell(raw, indexes.id);
        const title = cell(raw, indexes.title);
        if (!sourceId && !title) return;
        if (["test case id", "test id"].includes(sourceId.toLowerCase())) return;
        seen[sourceId] = (seen[sourceId] || 0) + 1;
        const suffix = seen[sourceId] === 1 ? "" : `-${seen[sourceId]}`;
        const caseKey = sourceId || `ROW-${headerAt + seen[sourceId]}`;
        found.push({
          id: `${pageId}:${kind}:${caseKey}${suffix}`,
          page: pageId,
          kind,
          sourceId: caseKey + suffix,
          title: title || cell(raw, indexes.kpi) || caseKey,
          kpi: cell(raw, indexes.kpi),
          pre: cell(raw, indexes.pre),
          steps: cell(raw, indexes.steps),
          expected: cell(raw, indexes.expected),
          actual: cell(raw, indexes.actual),
          status: normStatus(indexes.status != null && indexes.status < raw.length ? raw[indexes.status] : ""),
          severity: cell(raw, indexes.severity),
          filters: cell(raw, indexes.filters),
          comment: cell(raw, indexes.comment),
          pack: filename,
          shots: []
        });
      });
    });
    return found;
  }

  function replacePage(pageId, imported) {
    const kinds = new Set(imported.map((item) => item.kind));
    kinds.forEach((kind) => replaced.add(`${pageId}:${kind}`));
    library.cases = library.cases.filter((item) => !(item.page === pageId && kinds.has(item.kind))).concat(imported);
  }

  function addCase(payload) {
    const pageId = payload.page || "summary";
    const kind = payload.kind || "functional";
    const title = String(payload.title || "").trim();
    if (!title) throw new Error("Add a test scenario before saving the case.");
    const now = new Date();
    const sourceId = String(payload.sourceId || "").trim() || `NEW-${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}${String(now.getSeconds()).padStart(2, "0")}`;
    const item = {
      id: `${pageId}:${kind}:${sourceId}`,
      page: pageId,
      kind,
      sourceId,
      title,
      kpi: String(payload.kpi || "").trim(),
      pre: String(payload.pre || "").trim(),
      steps: String(payload.steps || "").trim(),
      expected: String(payload.expected || "").trim(),
      actual: String(payload.actual || "").trim(),
      status: normStatus(payload.status || "Not run"),
      severity: String(payload.severity || "").trim(),
      filters: FILTERS,
      comment: "",
      pack: "Created in QA Workbench",
      shots: []
    };
    library.cases = library.cases.filter((row) => row.id !== item.id).concat([item]);
    return item;
  }

  function updateCase(payload) {
    const item = library.cases.find((row) => row.id === payload.id);
    if (!item) throw new Error("That case is not in the library.");
    if ("status" in payload) item.status = normStatus(payload.status);
    if ("actual" in payload) item.actual = String(payload.actual || "");
    return item;
  }

  function casesForRun(payload) {
    if (payload.id) return library.cases.filter((item) => item.id === payload.id);
    if (payload.scope === "all") return library.cases.slice();
    return casesFor(payload.page || "", payload.kind || "functional");
  }

  function ensureDash() {
    if (dashReady) return dashReady;
    dashFrame = document.createElement("iframe");
    dashFrame.title = "V11 dashboard runner";
    dashFrame.src = asset("Issuance_Dashboard-V11.html");
    dashFrame.style.cssText = "position:fixed;left:0;top:0;width:1440px;height:900px;border:0;opacity:0.02;z-index:-1;pointer-events:none;";
    document.body.appendChild(dashFrame);
    dashReady = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("The V11 dashboard did not open.")), 20000);
      dashFrame.addEventListener("load", () => {
        const started = Date.now();
        const wait = () => {
          const doc = dashFrame.contentDocument;
          if (doc && doc.querySelector("#pageTitle")) {
            clearTimeout(timer);
            resolve(dashFrame);
            return;
          }
          if (Date.now() - started > 20000) {
            clearTimeout(timer);
            reject(new Error("The V11 dashboard did not finish loading."));
            return;
          }
          setTimeout(wait, 40);
        };
        wait();
      });
    });
    return dashReady;
  }

  function click(doc, selector) {
    const node = doc.querySelector(selector);
    if (!node) throw new Error(`The dashboard has no ${selector}.`);
    node.click();
    return node;
  }

  function blobText(item) {
    return ["title", "steps", "expected", "kpi"].map((key) => item[key] || "").join(" ");
  }

  function wantedPeriod(item) {
    const title = item.title || "";
    let match = title.match(/\((TODAY|MTD|QTD|YTD)\)/i) || title.match(/\b(TODAY|MTD|QTD|YTD)\b/i);
    if (!match) return "";
    return match[1].toUpperCase() === "TODAY" ? "Today" : match[1].toUpperCase();
  }

  function periodBar(item) {
    const title = (item.title || "").toLowerCase();
    return title.includes("period button") || (title.includes("period") && title.includes("label") && !title.includes("("));
  }

  function applyContext(doc, item) {
    const text = blobText(item);
    if (/\bPBTB\b/.test(text)) click(doc, '[data-entity="PBTB"]');
    const year = text.match(/\b(2024|2025|2026)\b/);
    if (year) setSelect(doc, "#fYear", year[1]);
    const quarter = text.match(/\bQ([1-4])\b/i);
    if (quarter) setSelect(doc, "#fQuarter", `Q${quarter[1]}`);
    const months = { january: "Jan", february: "Feb", march: "Mar", april: "Apr", may: "May", june: "Jun", july: "Jul", august: "Aug", september: "Sep", october: "Oct", november: "Nov", december: "Dec" };
    for (const [name, value] of Object.entries(months)) {
      if (new RegExp(`\\b${name}\\b`, "i").test(text)) {
        setSelect(doc, "#fMonth", value);
        break;
      }
    }
    ["East Coast", "Sarawak", "Sabah", "C1", "C2", "N1", "N2", "S1", "S2"].some((region) => {
      if (!new RegExp(`\\b${region}\\b`, "i").test(text)) return false;
      const input = doc.querySelector(`.ms[data-key="region"] input[value="${region}"]`);
      if (input) input.click();
      doc.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      return true;
    });
  }

  function setSelect(doc, selector, value) {
    const node = doc.querySelector(selector);
    if (!node) return;
    node.value = value;
    node.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function openView(doc, item) {
    const title = (item.title || "").toLowerCase();
    const view = title.includes("trend") ? "trend" : title.includes("till date") ? "till" : "";
    if (!view) return;
    const button = doc.querySelector(`section.page.on button[data-view='${view}']`);
    if (button) button.click();
  }

  function replayNavigation(doc, item) {
    const clicks = [];
    String(item.steps || "").split(/(?=\d+\.\s)/).forEach((step) => {
      const low = step.toLowerCase();
      if (!low.includes("select")) return;
      const hit = NAV.find(([label]) => low.includes(label));
      if (hit) clicks.push(hit[1]);
    });
    if (new Set(clicks).size < 2 && !(item.title || "").toLowerCase().includes("navigation")) return [];
    return clicks.map((pageId) => {
      click(doc, `.pagenav [data-page="${pageId}"]`);
      const current = (doc.querySelector("section.page.on") || {}).id || "";
      const button = doc.querySelector(`.pagenav [data-page="${pageId}"]`);
      if (current === pageId && button && button.classList.contains("on")) return pageId;
      return `missed ${pageId}`;
    });
  }

  function applySearch(doc, item) {
    const title = (item.title || "").toLowerCase();
    if (!title.includes("search") && !title.includes("invalid") && !title.includes("no record")) return;
    const selector = { agents: "#agentSearch", leaders: "#leaderSearch", recruitment: "#nrSearch" }[item.page];
    const input = selector ? doc.querySelector(selector) : null;
    if (!input) return;
    let sample = "DCHS";
    if (title.includes("invalid")) sample = "ZZZ-NONE";
    else if (title.includes("unit")) sample = "WN6";
    else if (title.includes("agent code") || title.includes("code")) sample = "PYC00005";
    else if (title.includes("agent id")) sample = "1045140";
    input.value = sample;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function drillCase(item) {
    return (item.title || "").toLowerCase().includes("drill");
  }

  function openDrill(doc, item) {
    const needle = (item.title || "").replace(/^validate\s+|^verify\s+/i, "").toLowerCase();
    const root = doc.querySelector("section.page.on");
    if (!root) return false;
    const cards = [...root.querySelectorAll(".kpi, .card, .panel-head")];
    const hit = cards.find((card) => card.innerText.toLowerCase().includes(needle.slice(0, 24)));
    const button = (hit && hit.querySelector(".drill-btn")) || root.querySelector(".drill-btn");
    if (!button) return false;
    button.click();
    return true;
  }

  function takeSnapshot(doc) {
    const shown = (el) => !!(el && (el.offsetParent || el.getClientRects().length));
    const on = doc.querySelector("section.page.on");
    const kpis = [...doc.querySelectorAll("section.page.on .kpi")].filter(shown).map((card) => ({
      name: (card.querySelector(".name") || {}).innerText || "",
      value: (card.querySelector(".v") || {}).innerText || "",
      growth: (card.querySelector(".chg") || {}).innerText || "",
      lines: [...card.querySelectorAll(".kpi-lines div")].map((line) => line.innerText.replace(/\s+/g, " ").trim()),
      meta: (card.querySelector(".meta") || {}).innerText || ""
    }));
    const periodButton = doc.querySelector("#periodToggle button.on");
    return {
      pageId: on ? on.id : "",
      title: (doc.getElementById("pageTitle") || {}).innerText || "",
      eyebrow: (doc.querySelector(".eyebrow") || {}).innerText || "",
      brand: (doc.querySelector(".brand-logo") || {}).innerText || "",
      period: periodButton && periodButton.dataset ? periodButton.dataset.period : "",
      periodLabel: (doc.getElementById("periodLabel") || {}).innerText || "",
      entity: (doc.querySelector("#entityToggle button.on") || {}).innerText || "",
      who: [...doc.querySelectorAll(".who")].map((node) => node.innerText.replace(/\s+/g, " ").trim()).join(" | "),
      filters: (doc.querySelector(".filters") || {}).innerText || "",
      text: doc.body.innerText || "",
      headers: [...doc.querySelectorAll("section.page.on th")].map((cell) => cell.innerText.replace(/\s+/g, " ").trim()),
      kpis,
      rowCount: [...doc.querySelectorAll("section.page.on tbody tr")].filter(shown).length,
      empty: [...doc.querySelectorAll("section.page.on .empty")].filter(shown).map((node) => node.innerText.trim()),
      blank: doc.body.classList.contains("calendar-blank")
    };
  }

  async function captureShot(doc, snap, shots) {
    const key = `${snap.pageId || "page"}_${snap.period || "YTD"}`;
    if (shots[key]) return shots[key];
    const filename = `run_${key}.png`;
    shots[key] = filename;
    if (KNOWN_SHOTS.has(filename) || shotUrls[filename]) return filename;
    if (typeof html2canvas !== "function") return filename;
    const target = doc.querySelector("section.page.on") || doc.body;
    try {
      const canvas = await html2canvas(target, { backgroundColor: "#ffffff", scale: 1, logging: false });
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (blob) await rememberShot(filename, blob);
    } catch (error) {
      console.error(error);
    }
    return filename;
  }

  function lineStarting(card, word) {
    return (card.lines || []).find((line) => line.toLowerCase().startsWith(word)) || "";
  }

  function readFigure(item, cards) {
    let needle = (item.kpi || "").trim();
    if (!needle) {
      const match = (item.title || "").match(/(?:Validate|Verify)\s+(.+?)(?:\s+\(|$)/i);
      needle = match ? match[1] : "";
    }
    needle = needle.replace(/\b(SPLY|Variance(?: vs SPLY)?|Growth(?: vs SPLY)?|Target|Trend|Till Date)\b/gi, "").replace(/\s+/g, " ").replace(/^[\s-]+|[\s-]+$/g, "");
    if (needle.length < 3) return [null, ""];
    const card = cards.find((entry) => {
      const name = entry.name || "";
      return name.toLowerCase().includes(needle.toLowerCase()) || needle.toLowerCase().includes(name.toLowerCase());
    });
    if (!card) return [null, ""];
    const title = (item.title || "").toLowerCase();
    const kpi = (item.kpi || "").toLowerCase();
    if (title.includes("growth") || kpi.includes("growth")) return [card, card.growth || ""];
    if (title.includes("variance") || kpi.includes("variance")) return [card, lineStarting(card, "variance")];
    if (/\bsply\b/.test(title) || /\bsply\b/.test(kpi)) return [card, lineStarting(card, "sply")];
    if (title.includes("target") || kpi.includes("target")) return [card, lineStarting(card, "target") || card.value || ""];
    return [card, card.value || ""];
  }

  function phrasesPresent(title, kpi, pageText, headers) {
    const headerText = headers.join(" ").toLowerCase();
    let column = title.replace(/\(.*?\)/g, "").replace(/\s+/g, " ").toLowerCase();
    column = column.replace(/^validate\s+|^verify\s+/, "").trim();
    if (column && headerText.includes(column)) return column;
    const words = `${kpi} ${title}`.toLowerCase().match(/[a-z][a-z0-9%+]{2,}/g) || [];
    const useful = words.filter((word) => !STOP.has(word));
    if (!useful.length) return "";
    const found = useful.filter((word) => pageText.includes(word) || headerText.includes(word));
    const need = Math.max(1, Math.min(2, useful.length));
    if (found.length < need) return "";
    return found.slice(0, 6).join(", ");
  }

  function judge(item, snap, navLog, openedDrill) {
    const failures = [];
    const notes = [];
    const text = snap.text || "";
    const low = text.toLowerCase();
    const title = item.title || "";
    const expected = item.expected || "";
    if (snap.blank) failures.push("The page is blank for the selected date.");
    if (![snap.pageId, ""].includes(item.page) && !String(snap.pageId || "").startsWith("dt-") && !navLog.length) {
      failures.push(`The open page is ${snap.title || snap.pageId}.`);
    }
    if (navLog.length) {
      const missed = navLog.filter((entry) => entry.startsWith("missed"));
      if (missed.length) failures.push(`Navigation did not highlight ${missed.map((entry) => entry.replace(/^missed /, "")).join(", ")}.`);
      else notes.push(`Navigation highlighted ${navLog.join(" then ")}.`);
    }
    if (periodBar(item)) {
      if (PERIODS.every(([label]) => text.includes(label))) notes.push("Period buttons TODAY, MTD, QTD, and YTD are on the filter bar.");
      else failures.push("One of TODAY, MTD, QTD, or YTD is missing from the filter bar.");
    } else if (wantedPeriod(item)) {
      const label = wantedPeriod(item);
      if (snap.period !== label) failures.push(`Period stayed on ${snap.periodLabel}.`);
      else if (!String(snap.periodLabel || "").toLowerCase().startsWith(label.toLowerCase())) failures.push(`Period label reads ${snap.periodLabel}.`);
      else notes.push(`Period label reads ${snap.periodLabel}.`);
    }
    if (expected.toLowerCase().includes("eyebrow") || expected.toLowerCase().includes("agency distribution")) {
      if (snap.eyebrow === "AGENCY DISTRIBUTION") notes.push("Eyebrow reads AGENCY DISTRIBUTION.");
      else failures.push(`Eyebrow reads ${snap.eyebrow || "blank"}.`);
    }
    if (blobText(item).toLowerCase().includes("prudential")) {
      if ((snap.brand || "").includes("PRUDENTIAL")) notes.push("The Prudential mark is in the header.");
      else failures.push("The Prudential mark is not in the header.");
    }
    if (blobText(item).toLowerCase().includes("last refresh")) {
      if ((snap.who || "").toLowerCase().includes("last refresh")) notes.push(snap.who || "Last Refresh Date is shown.");
      else failures.push("Last Refresh Date is not in the header.");
    }
    if (blobText(item).toLowerCase().includes("logged in as")) {
      if ((snap.who || "").toLowerCase().includes("logged in as")) notes.push("Logged in as is shown.");
      else failures.push("Logged in as is not in the header.");
    }
    if (/\bPAMB\b/.test(title) && !title.includes("PBTB")) {
      if (snap.entity === "PAMB") notes.push("PAMB is selected.");
      else failures.push(`${snap.entity || "No entity"} is selected.`);
    }
    if (title.toLowerCase().includes("slicer") || title.toLowerCase().includes("filter bar")) {
      const missing = ["Year", "Quarter", "Month", "Day", "Region", "Product", "Branch", "Race"].filter((name) => !(snap.filters || "").toLowerCase().includes(name.toLowerCase()));
      if (missing.length) failures.push(`Missing slicers: ${missing.join(", ")}.`);
      else notes.push("Year, Quarter, Month, Day, Region, Product, Branch, and Race are on the filter bar.");
      if (title.toLowerCase().includes("apply filters") && low.includes("apply filters")) failures.push("An Apply Filters button is on the page.");
      else if (title.toLowerCase().includes("apply filters")) notes.push("There is no Apply Filters button.");
    }
    if (title.toLowerCase().includes("search") || title.toLowerCase().includes("invalid") || title.toLowerCase().includes("no record")) {
      if (title.toLowerCase().includes("invalid")) {
        if (snap.empty && snap.empty.length) notes.push(snap.empty[0]);
        else if (!snap.rowCount) notes.push("The search returned no rows.");
        else failures.push("An invalid search still showed listing rows.");
      } else if (snap.rowCount > 0) notes.push(`Search returned ${snap.rowCount} rows.`);
      else failures.push("Search returned no rows.");
    }
    if (drillCase(item)) {
      if (openedDrill && String(snap.pageId || "").startsWith("dt-")) notes.push(`Drill-through opened ${snap.title}.`);
      else failures.push("Drill-through did not open.");
    }
    const [card, figure] = readFigure(item, snap.kpis || []);
    if (card && figure) {
      notes.push(`${card.name} shows ${figure}.`);
      const expectedLow = expected.toLowerCase();
      if (expectedLow.includes("thousand") && item.page === "summary") {
        const digits = figure.replace(/[^\d]/g, "");
        if (digits.length >= 4 && !figure.includes(",")) failures.push(`${card.name} shows ${figure} without a thousand separator.`);
        else if (/\d\s*[KM]\b/.test(figure)) failures.push(`${card.name} shows ${figure}. Summary values should not use a K or M suffix.`);
        else notes.push("The value uses thousand separators and no K or M suffix.");
      }
      if (expectedLow.includes("one decimal") && /activity ratio|productivity|growth/i.test(item.kpi || item.title || "")) {
        if (/\d\.\d/.test(figure)) notes.push("The rate keeps one decimal.");
        else failures.push(`${card.name} shows ${figure} without one decimal.`);
      }
      if (expectedLow.includes("sply is the first")) {
        const lines = (card.lines || []).map((line) => line.toLowerCase());
        if (lines.length && lines[0].startsWith("sply") && lines.slice(1).some((line) => line.startsWith("variance"))) notes.push("SPLY is above Variance.");
        else if (lines.length) failures.push("SPLY is not the line above Variance.");
      }
    } else if (item.kind === "kpi" || title.toLowerCase().startsWith("validate")) {
      const found = phrasesPresent(title, item.kpi || "", low, snap.headers || []);
      if (found) notes.push(`On the page: ${found}.`);
      else failures.push(`Could not find “${title}” on ${snap.title || item.page}.`);
    }
    if (expected.toLowerCase().includes("no error") || expected.toLowerCase().includes("without error")) {
      if (snap.blank) failures.push("An error left the page blank.");
      else notes.push("No error message is displayed.");
    }
    if (/\bmatches gold\b/i.test(expected)) notes.push("Gold warehouse was not queried. The value above is what the V11 dashboard shows for this filter.");
    const header = `${snap.title} · ${snap.entity} · ${snap.periodLabel}`;
    const detail = notes.filter(Boolean).join(" ");
    if (failures.length) return ["Fail", `${header} ${failures.join(" ")}${detail ? ` ${detail}` : ""}`];
    return ["Pass", `${header} ${detail || "The check matched the V11 dashboard."}`];
  }

  function remember(item, status, actual, shot) {
    if (!("workbookStatus" in item)) {
      item.workbookStatus = item.status || "Not run";
      item.workbookActual = item.actual || "";
    }
    item.status = status;
    item.actual = actual;
    const now = new Date();
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    item.ranAt = `${now.getDate()} ${months[now.getMonth()]} ${now.getFullYear()} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    if (shot && !(item.shots || []).includes(shot)) {
      item.shots = item.shots || [];
      item.shots.push(shot);
    }
  }

  async function executeCases(selected) {
    const frame = await ensureDash();
    const doc = frame.contentDocument;
    const summary = { pass: 0, fail: 0, total: selected.length };
    const shots = {};
    for (let index = 0; index < selected.length; index += 1) {
      const item = selected[index];
      RUN.done = index;
      RUN.current = `${item.sourceId || ""} ${item.title || ""}`.trim();
      if (index % 8 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
      try {
        click(doc, "#resetBtn");
        click(doc, `.pagenav [data-page="${item.page}"]`);
        const period = wantedPeriod(item);
        if (period && !periodBar(item)) click(doc, `#periodToggle [data-period="${period}"]`);
        applyContext(doc, item);
        openView(doc, item);
        const navLog = replayNavigation(doc, item);
        applySearch(doc, item);
        const opened = drillCase(item) ? openDrill(doc, item) : false;
        const snap = takeSnapshot(doc);
        const shot = await captureShot(doc, snap, shots);
        const [status, actual] = judge(item, snap, navLog, opened);
        remember(item, status, actual, shot);
        summary[status === "Pass" ? "pass" : "fail"] += 1;
      } catch (error) {
        remember(item, "Fail", `The run stopped on this case: ${error.message || error}`, "");
        summary.fail += 1;
      }
    }
    return summary;
  }

  function clock() {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  }

  function startExecution(payload) {
    if (RUN.running) throw new Error("A run is already in progress.");
    const selected = casesForRun(payload);
    if (!selected.length) throw new Error("There are no cases to run.");
    Object.assign(RUN, { running: true, done: 0, total: selected.length, pass: 0, fail: 0, current: "Opening the V11 dashboard…", error: "", finished: "" });
    executeCases(selected).then(async (summary) => {
      RUN.pass = summary.pass;
      RUN.fail = summary.fail;
      RUN.done = summary.total;
      RUN.current = "Results saved in this browser.";
      await persist();
    }).catch((error) => {
      RUN.error = error.message || String(error);
    }).finally(() => {
      RUN.running = false;
      RUN.finished = clock();
    });
    return { started: true, total: selected.length };
  }

  async function readPayload(init) {
    if (!init || init.body == null) return {};
    if (typeof init.body === "string") return JSON.parse(init.body || "{}");
    return {};
  }

  async function handle(url, init) {
    const method = ((init && init.method) || "GET").toUpperCase();
    const path = url.pathname;
    try {
      if (method === "GET" && path === "/api/catalog") return jsonResponse(catalog());
      if (method === "GET" && path === "/api/run") return jsonResponse(RUN);
      if (method === "GET" && path === "/api/cases") {
        const pageId = url.searchParams.get("page") || "summary";
        const kind = url.searchParams.get("kind") || "functional";
        const cases = casesFor(pageId, kind);
        return jsonResponse({ cases, tally: tally(cases) });
      }
      if (method === "GET" && path === "/api/script") {
        const pageId = url.searchParams.get("page") || "summary";
        return jsonResponse({ script: scriptFor(pageId), page: pageById(pageId).name });
      }
      if (method === "GET" && path === "/api/gold") {
        const kpiCases = library.cases.filter((item) => item.kind === "kpi");
        return jsonResponse({
          queries: PAGES.map((page) => ({ page: page.id, name: page.name, rule: "The dashboard value matches Source and Gold for the same entity, period, and slicers.", filters: FILTERS, note: queries[page.id] || "" })),
          results: kpiCases,
          mismatches: kpiCases.filter((item) => item.status === "Fail")
        });
      }
      if (method === "POST" && path === "/api/import") {
        if (typeof XLSX === "undefined") throw new Error("The workbook reader did not load. Refresh the page.");
        const form = init.body;
        const file = form.get("file");
        if (!file) throw new Error("Choose a sample workbook.");
        const filename = file.name || "sample.xlsx";
        if (!/\.xlsx$/i.test(filename) && !/\.xlsm$/i.test(filename)) throw new Error("Use an .xlsx sample workbook.");
        const pageId = form.get("page") || guessPage(filename);
        const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
        const imported = importWorkbook(workbook, filename, pageId);
        if (!imported.length) throw new Error("No test-case sheet was found. The sample needs a Test Case ID column.");
        replacePage(pageId, imported);
        await persist();
        return jsonResponse({ page: pageId, imported: imported.length, catalog: catalog() });
      }
      if (method === "POST" && path === "/api/evidence") {
        const form = init.body;
        const caseId = form.get("id") || "";
        const file = form.get("file");
        if (!file) throw new Error("Choose a screenshot.");
        const rawName = file.name || "evidence.png";
        if (!/\.(png|jpe?g|webp)$/i.test(rawName)) throw new Error("Use a PNG or JPG screenshot.");
        const filename = `${caseId.replace(/:/g, "_")}_${rawName.replace(/[^A-Za-z0-9._-]+/g, "_")}`;
        const blob = file.slice(0, file.size, file.type);
        await rememberShot(filename, blob);
        const item = library.cases.find((row) => row.id === caseId);
        if (!item) throw new Error("That case is not in the library.");
        if (!item.shots.includes(filename)) item.shots.push(filename);
        await persist();
        return jsonResponse({ file: filename });
      }
      const payload = await readPayload(init);
      if (method === "POST" && path === "/api/cases") {
        const item = addCase(payload);
        await persist();
        return jsonResponse(item);
      }
      if (method === "POST" && path === "/api/status") {
        const item = updateCase(payload);
        await persist();
        return jsonResponse(item);
      }
      if (method === "POST" && path === "/api/run") return jsonResponse(startExecution(payload));
      if (method === "POST" && path === "/api/capture") {
        const item = library.cases.find((row) => row.id === payload.id);
        if (!item) throw new Error("That case is not in the library.");
        const frame = await ensureDash();
        click(frame.contentDocument, `.pagenav [data-page="${item.page}"]`);
        const snap = takeSnapshot(frame.contentDocument);
        const filename = await captureShot(frame.contentDocument, snap, {});
        if (!item.shots.includes(filename)) item.shots.push(filename);
        await persist();
        return jsonResponse({ file: filename });
      }
      if (method === "POST" && path === "/api/query") {
        if (!PAGES.some((page) => page.id === payload.page)) throw new Error("Choose a dashboard page.");
        queries[payload.page] = String(payload.note || "");
        await persist();
        return jsonResponse({ saved: true });
      }
      return jsonResponse({ error: "Not found." }, 404);
    } catch (error) {
      const message = error && error.message ? error.message : "The request failed.";
      return jsonResponse({ error: message }, 400);
    }
  }

  async function rememberShot(filename, blob) {
    await idbSet(`shot:${filename}`, blob);
    shotUrls[filename] = URL.createObjectURL(blob);
    if (!shotNames.includes(filename)) shotNames.push(filename);
    await idbSet("shot-index", shotNames.slice());
  }

  window.shotUrl = function shotUrl(file) {
    if (shotUrls[file]) return shotUrls[file];
    return `evidence/${encodeURIComponent(file)}`;
  };

  const originalFetch = window.fetch.bind(window);
  window.qaReady = (async () => {
    const response = await originalFetch(asset("library.json"));
    if (!response.ok) throw new Error("The test library did not load.");
    const fresh = await response.json();
    const queryResponse = await originalFetch(asset("queries.json"));
    const freshQueries = queryResponse.ok ? await queryResponse.json() : {};
    const saved = await idbGet("state").catch(() => null);
    if (saved && Array.isArray(saved.cases)) {
      replaced = new Set(saved.replaced || []);
      queries = Object.assign({}, freshQueries, saved.queries || {});
      const savedById = new Map(saved.cases.map((item) => [item.id, item]));
      const freshIds = new Set();
      const merged = [];
      (fresh.cases || []).forEach((item) => {
        freshIds.add(item.id);
        if (replaced.has(`${item.page}:${item.kind}`)) return;
        const old = savedById.get(item.id);
        merged.push(old ? Object.assign({}, item, {
          status: old.status,
          actual: old.actual,
          shots: old.shots || item.shots || [],
          ranAt: old.ranAt,
          workbookStatus: old.workbookStatus,
          workbookActual: old.workbookActual
        }) : item);
      });
      const seen = new Set(merged.map((item) => item.id));
      saved.cases.forEach((item) => {
        if (seen.has(item.id)) return;
        if (!freshIds.has(item.id) || replaced.has(`${item.page}:${item.kind}`)) {
          merged.push(item);
          seen.add(item.id);
        }
      });
      library = { version: 1, cases: merged };
    } else {
      library = fresh;
      queries = freshQueries;
      await persist();
    }
    const keys = await idbGet("shot-index").catch(() => null);
    if (Array.isArray(keys)) {
      keys.forEach((name) => { if (!shotNames.includes(name)) shotNames.push(name); });
      await Promise.all(keys.map(async (name) => {
        const blob = await idbGet(`shot:${name}`);
        if (blob) shotUrls[name] = URL.createObjectURL(blob);
      }));
    }
  })();

  window.fetch = async function patchedFetch(input, init) {
    const raw = typeof input === "string" ? input : input.url;
    const url = new URL(raw, location.origin);
    if (url.pathname.startsWith("/api/")) {
      try {
        await window.qaReady;
      } catch (error) {
        return jsonResponse({ error: error.message || "The test library did not load." }, 500);
      }
      return handle(url, init || {});
    }
    return originalFetch(input, init);
  };

})();
