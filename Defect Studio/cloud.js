/* Browser engine for Vercel and any host that is not the local Defect Studio server.
   The local server (ports 8765–8774) keeps using Python and Playwright. */
(function () {
  const LOCAL_PORTS = new Set(["8765", "8766", "8767", "8768", "8769", "8770", "8771", "8772", "8773", "8774"]);
  window.DEFECT_CLOUD = !LOCAL_PORTS.has(location.port);
  if (!window.DEFECT_CLOUD) return;

  const CORE = ["new", "progress", "deferred", "closed"];
  const OPEN_KEYS = new Set(["new", "progress", "assigned", "active", "reopened"]);
  const BUCKET_ORDER = ["new", "progress", "assigned", "active", "reopened", "retest", "deferred", "rejected", "verified", "closed", "not_set"];
  const LABELS = { new: "New", progress: "In progress", assigned: "Assigned", active: "Active", reopened: "Reopened", retest: "Ready for retest", deferred: "Deferred", rejected: "Rejected", verified: "Verified", closed: "Closed", not_set: "Not set" };
  const COLORS = { new: "#ef6c00", progress: "#1565c0", assigned: "#1d4ed8", active: "#0369a1", reopened: "#c2410c", retest: "#0d9488", deferred: "#6d4aff", rejected: "#64748b", verified: "#3f6212", closed: "#128a45", not_set: "#94a3b8" };
  const EXTRA_COLORS = ["#b45309", "#7c3aed", "#0e7490", "#be123c", "#4d7c0f", "#0369a1"];
  const FOLD = { new: "new", "in progress": "progress", "in-progress": "progress", inprogress: "progress", wip: "progress", assigned: "assigned", active: "active", reopened: "reopened", "re-opened": "reopened", deferred: "deferred", deffered: "deferred", defferred: "deferred", differed: "deferred", "on hold": "deferred", closed: "closed", close: "closed", verified: "verified", "ready for retest": "retest", "ready for re-test": "retest", fixed: "retest", rejected: "rejected", "not a defect": "rejected" };
  const SYNONYMS = {
    id: ["bug id", "defect id", "issue id", "bugid"],
    date: ["date raised", "raised date", "date logged", "logged date", "created date", "date"],
    page: ["page", "module", "screen", "area"],
    summary: ["issue summary", "summary", "title", "short description", "defect summary"],
    status: ["status", "bug status", "defect status"],
    assignee: ["assigned to", "assignee", "owner", "assign to", "developer"],
    severity: ["severity", "sev"],
    priority: ["priority", "pri"]
  };
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const SEED = { last: "PAMB Issuance Dashboard", projects: { "PAMB Issuance Dashboard": { project: "PAMB Issuance Dashboard", environment: "UAT", title: "SIT DEFECT SUMMARY", preparedBy: "Tanusha Allam", role: "QA" } } };
  const MAX_UPLOAD = 40 * 1024 * 1024;
  const uploads = new Map();
  let profiles = { last: "", projects: {} };

  function jsonResponse(payload, status) {
    return new Response(JSON.stringify(payload), { status: status || 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
  }

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }

  function normText(value) {
    return String(value == null ? "" : value).replace(/[–—]/g, "-").replace(/\s+/g, " ").trim().toLowerCase();
  }

  function ymd(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  function parseDate(value) {
    if (value == null || value === "") return null;
    if (value instanceof Date && !Number.isNaN(value.getTime())) return new Date(value.getFullYear(), value.getMonth(), value.getDate());
    if (typeof value === "number" && Number.isFinite(value)) {
      const utc = new Date(Date.UTC(1899, 11, 30) + Math.round(value * 86400000));
      return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
    }
    const text = String(value).trim();
    if (!text) return null;
    let match = text.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    match = text.match(/^(\d{2})-(\d{2})-(\d{4})$/);
    if (match) return new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
    match = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (match) {
      const day = Number(match[1]);
      const month = Number(match[2]);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) return new Date(Number(match[3]), month - 1, day);
    }
    match = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (match) {
      const month = Number(match[1]);
      const day = Number(match[2]);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) return new Date(Number(match[3]), month - 1, day);
    }
    match = text.match(/^(\d{1,2})[ -]([A-Za-z]{3})[ -](\d{4})$/);
    if (match) {
      const month = MONTHS.findIndex((name) => name.toLowerCase() === match[2].toLowerCase());
      if (month >= 0) return new Date(Number(match[3]), month, Number(match[1]));
    }
    return null;
  }

  function cellText(value) {
    if (value == null) return "";
    if (value instanceof Date) return ymd(value);
    if (typeof value === "number" && Number.isFinite(value) && Math.abs(value - Math.round(value)) < 1e-9) return String(Math.round(value));
    return String(value).trim();
  }

  function statusBucket(value) {
    const text = cellText(value);
    const key = normText(text).replace(/\.+$/, "");
    if (!key) return ["not_set", LABELS.not_set];
    const folded = FOLD[key];
    if (folded) return [folded, LABELS[folded]];
    const slug = `x:${key.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
    return [slug, text.trim() || "Other"];
  }

  function bucketColor(key) {
    if (COLORS[key]) return COLORS[key];
    const digest = [...key].reduce((sum, char) => sum + char.charCodeAt(0), 0);
    return EXTRA_COLORS[digest % EXTRA_COLORS.length];
  }

  function severityName(value) {
    const key = normText(value);
    if (key === "high" || key === "critical") return "High";
    if (key === "medium" || key === "med") return "Medium";
    if (key === "low") return "Low";
    if (!key) return "Not set";
    return cellText(value) || "Not set";
  }

  function isP1(value) {
    const key = normText(value).replace(/ /g, "");
    return ["p1", "1", "critical", "highest"].includes(key);
  }

  function fmtDay(date) {
    return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
  }

  function fmtRange(start, end) {
    if (!start || !end) return "Dates not in the sheet";
    if (ymd(start) === ymd(end)) return fmtDay(start);
    if (start.getFullYear() === end.getFullYear()) return `${start.getDate()} ${MONTHS[start.getMonth()]} – ${fmtDay(end)}`;
    return `${fmtDay(start)} – ${fmtDay(end)}`;
  }

  function initialsFor(name) {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "QA";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function joinAnd(parts) {
    if (!parts.length) return "";
    if (parts.length === 1) return parts[0];
    if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
    return `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
  }

  function idSpan(ids) {
    const cleaned = ids.filter(Boolean);
    if (!cleaned.length) return "";
    if (cleaned.length === 1) return cleaned[0];
    const clip = (items) => (items.length <= 8 ? items.join(", ") : `${items.slice(0, 8).join(", ")} and ${items.length - 8} more`);
    let prefix = null;
    let width = null;
    const parsed = [];
    for (const raw of cleaned) {
      const match = raw.trim().match(/^([A-Za-z]+-?)(\d+)$/);
      if (!match) return clip(cleaned);
      if (prefix == null) {
        prefix = match[1];
        width = match[2].length;
      } else if (prefix !== match[1] || match[2].length !== width) return clip(cleaned);
      parsed.push(Number(match[2]));
    }
    const ordered = [...new Set(parsed)].sort((a, b) => a - b);
    if (ordered.length !== parsed.length) return clip(cleaned);
    if (ordered[ordered.length - 1] - ordered[0] + 1 !== ordered.length) return clip(cleaned);
    const pad = (value) => String(value).padStart(width, "0");
    return `${prefix}${pad(ordered[0])} to ${prefix}${pad(ordered[ordered.length - 1])}`;
  }

  function suggestColumns(headers) {
    const norms = headers.map(normText);
    const used = new Set();
    const found = {};
    Object.entries(SYNONYMS).forEach(([key, names]) => {
      for (const name of names) {
        const index = norms.indexOf(name);
        if (index >= 0 && !used.has(index)) {
          found[key] = index;
          used.add(index);
          break;
        }
      }
    });
    return found;
  }

  function cellValue(cell) {
    if (!cell || cell.v == null || cell.v === "") return null;
    if (cell.t === "d" || cell.v instanceof Date) return cell.v;
    if (cell.t === "n" && cell.z && typeof XLSX !== "undefined" && XLSX.SSF.is_date(cell.z)) {
      const parsed = XLSX.SSF.parse_date_code(cell.v);
      if (parsed) return new Date(parsed.y, parsed.m - 1, parsed.d, parsed.H || 0, parsed.M || 0, Math.floor(parsed.S || 0));
    }
    return cell.v;
  }

  function sheetMatrix(workbook, sheetName) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet || !sheet["!ref"]) return [];
    const range = XLSX.utils.decode_range(sheet["!ref"]);
    const rows = [];
    for (let r = 0; r <= range.e.r; r += 1) {
      const row = [];
      for (let c = 0; c <= range.e.c; c += 1) row.push(cellValue(sheet[XLSX.utils.encode_cell({ r, c })]));
      rows.push(row);
    }
    return rows;
  }

  function trimHeaders(row) {
    const headers = (row || []).map((value) => (value == null ? "" : cellText(value)));
    while (headers.length && !headers[headers.length - 1]) headers.pop();
    return headers;
  }

  function inspectWorkbook(workbook) {
    const found = [];
    const fallback = [];
    workbook.SheetNames.forEach((name) => {
      const rows = sheetMatrix(workbook, name).slice(0, 30);
      let headerRow = null;
      let headers = [];
      rows.some((row, index) => {
        const candidate = trimHeaders(row);
        const norms = candidate.map(normText);
        if ((norms.includes("status") || norms.includes("bug status") || norms.includes("defect status")) && ["bug id", "defect id", "page", "issue summary", "summary", "assigned to"].some((item) => norms.includes(item))) {
          headerRow = index;
          headers = candidate;
          return true;
        }
        return false;
      });
      if (headerRow == null) {
        const first = trimHeaders(rows[0] || []);
        if (first.some(Boolean)) fallback.push({ name, headerRow: 0, headers: first, columns: suggestColumns(first) });
        return;
      }
      found.push({ name, headerRow, headers, columns: suggestColumns(headers) });
    });
    return found.length ? found : fallback;
  }

  function columnIndex(columns, key) {
    if (!columns || columns[key] == null || columns[key] === "") return null;
    return Number(columns[key]);
  }

  function readRows(workbook, sheetName, columns, sheets) {
    if (!workbook.SheetNames.includes(sheetName)) throw new Error(`Sheet '${sheetName}' is not in this workbook.`);
    const info = sheets.find((item) => item.name === sheetName);
    const headerRow = info ? info.headerRow : 0;
    const chosen = columns && columns.status != null && columns.status !== "" ? columns : (info ? info.columns : {});
    const statusAt = columnIndex(chosen, "status");
    if (statusAt == null || Number.isNaN(statusAt)) throw new Error("Choose the Status column. This sheet does not have one named Status.");
    const indexes = {};
    Object.keys(SYNONYMS).forEach((key) => { indexes[key] = columnIndex(chosen, key); });
    const rows = [];
    sheetMatrix(workbook, sheetName).slice(headerRow + 1).forEach((raw) => {
      if (!raw || raw.every((value) => value == null || String(value).trim() === "")) return;
      const take = (key) => {
        const index = indexes[key];
        if (index == null || Number.isNaN(index) || index >= raw.length) return null;
        return raw[index];
      };
      const bugId = cellText(take("id"));
      if (["bug id", "defect id", "id"].includes(normText(bugId))) return;
      const statusValue = take("status");
      const page = cellText(take("page")) || "Unspecified";
      const summary = cellText(take("summary"));
      const assignee = cellText(take("assignee")) || "Unassigned";
      if (!bugId && !cellText(statusValue) && page === "Unspecified" && !summary) return;
      const [bucket, label] = statusBucket(statusValue);
      rows.push({ id: bugId, date: parseDate(take("date")), page, summary, bucket, label, assignee, severity: severityName(take("severity")), p1: isP1(take("priority")) });
    });
    return [rows, chosen];
  }

  function countOf(counter, key) {
    return counter[key] || 0;
  }

  function orderedBuckets(rows) {
    const present = {};
    rows.forEach((row) => { present[row.bucket] = row.label; });
    const ordered = [];
    BUCKET_ORDER.forEach((key) => {
      if (present[key] != null || CORE.includes(key)) {
        ordered.push([key, LABELS[key]]);
        delete present[key];
      }
    });
    Object.entries(present).sort((a, b) => a[1].toLowerCase().localeCompare(b[1].toLowerCase())).forEach(([key, label]) => ordered.push([key, label]));
    return ordered;
  }

  function buildModel(rows, meta, filename, sheet) {
    const counts = {};
    rows.forEach((row) => { counts[row.bucket] = countOf(counts, row.bucket) + 1; });
    const labels = {};
    orderedBuckets(rows).forEach(([key, label]) => { labels[key] = label; });
    CORE.forEach((key) => {
      if (!labels[key]) labels[key] = LABELS[key];
      if (counts[key] == null) counts[key] = 0;
    });
    const dates = rows.map((row) => row.date).filter(Boolean).sort((a, b) => a - b);
    const dateMin = dates[0] || null;
    const dateMax = dates[dates.length - 1] || null;
    const snapshotText = String(meta.snapshot || "").trim();
    let snapshot = snapshotText ? parseDate(snapshotText) : null;
    if (!snapshot) snapshot = dateMax || new Date();
    const pages = new Map();
    const pageHigh = {};
    const assignees = new Map();
    const openSeverity = {};
    rows.forEach((row) => {
      if (!pages.has(row.page)) pages.set(row.page, {});
      const pageCounts = pages.get(row.page);
      pageCounts[row.bucket] = countOf(pageCounts, row.bucket) + 1;
      if (OPEN_KEYS.has(row.bucket)) {
        if (row.severity === "High") pageHigh[row.page] = countOf(pageHigh, row.page) + 1;
        openSeverity[row.severity] = countOf(openSeverity, row.severity) + 1;
        if (!assignees.has(row.assignee)) assignees.set(row.assignee, {});
        const assigneeCounts = assignees.get(row.assignee);
        assigneeCounts[row.bucket] = countOf(assigneeCounts, row.bucket) + 1;
      }
    });
    const preferred = { regional: 0, summary: 1, "agent listing": 2, "leader listing": 3, recruitment: 4 };
    const pageRows = [...pages.entries()].map(([name, bucketCounts]) => ({
      name,
      counts: bucketCounts,
      total: Object.values(bucketCounts).reduce((sum, value) => sum + value, 0),
      open: [...OPEN_KEYS].reduce((sum, key) => sum + countOf(bucketCounts, key), 0),
      high: countOf(pageHigh, name)
    }));
    pageRows.sort((a, b) => {
      const rank = (item) => {
        const known = preferred[item.name.trim().toLowerCase()];
        return known == null ? [1, -item.total, item.name.toLowerCase()] : [0, known, item.name.toLowerCase()];
      };
      const left = rank(a);
      const right = rank(b);
      for (let index = 0; index < left.length; index += 1) {
        if (left[index] < right[index]) return -1;
        if (left[index] > right[index]) return 1;
      }
      return 0;
    });
    const assigneeRows = [...assignees.entries()].map(([name, bucketCounts]) => ({
      name,
      counts: bucketCounts,
      total: Object.values(bucketCounts).reduce((sum, value) => sum + value, 0)
    })).filter((item) => item.total).sort((a, b) => b.total - a.total || a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
    const snapshotKey = ymd(snapshot);
    const logged = rows.filter((row) => row.date && ymd(row.date) === snapshotKey).sort((a, b) => String(a.id).localeCompare(String(b.id)));
    const missing = rows.filter((row) => row.bucket === "not_set");
    const openP1 = rows.filter((row) => row.p1 && OPEN_KEYS.has(row.bucket)).sort((a, b) => String(a.id).localeCompare(String(b.id)));
    const project = String(meta.project || "").trim() || "Project";
    const prepared = String(meta.preparedBy || "").trim() || "QA";
    return {
      title: String(meta.title || "").trim() || "DEFECT SUMMARY",
      project,
      environment: String(meta.environment || "").trim() || "Not set",
      preparedBy: prepared,
      role: String(meta.role || "").trim() || "QA",
      initials: initialsFor(prepared),
      snapshot,
      dateMin,
      dateMax,
      filename,
      sheet,
      total: rows.length,
      counts,
      labels,
      pages: pageRows,
      assignees: assigneeRows.slice(0, 15),
      assigneeExtra: Math.max(0, assigneeRows.length - 15),
      openSeverity,
      logged,
      missing,
      openP1,
      open: [...OPEN_KEYS].reduce((sum, key) => sum + countOf(counts, key), 0),
      closed: countOf(counts, "closed"),
      deferred: countOf(counts, "deferred"),
      high: countOf(openSeverity, "High")
    };
  }

  function legendKeys(model) {
    const keys = CORE.slice();
    Object.keys(model.labels).forEach((key) => {
      if (!keys.includes(key) && countOf(model.counts, key)) keys.push(key);
    });
    const rank = Object.fromEntries(BUCKET_ORDER.map((key, index) => [key, index]));
    keys.sort((a, b) => (rank[a] ?? 100) - (rank[b] ?? 100) || model.labels[a].toLowerCase().localeCompare(model.labels[b].toLowerCase()));
    return keys.filter((key) => CORE.includes(key) || countOf(model.counts, key));
  }

  function noteHtml(model) {
    const chunks = [];
    const snapshot = fmtDay(model.snapshot);
    if (model.logged.length) {
      const noun = model.logged.length === 1 ? "defect was" : "defects were";
      const span = idSpan(model.logged.map((row) => row.id));
      chunks.push(`<b>${model.logged.length} ${noun} logged on ${snapshot}</b>${span ? ` (${esc(span)})` : ""}.`);
      if (model.logged.length <= 3) {
        chunks.push(`${model.logged.map((row) => `${esc(row.id || "No ID")} (${esc(row.page)}): ${esc(row.summary || "No summary")}`).join(" ")}.`);
      } else {
        const pages = {};
        model.logged.forEach((row) => { pages[row.page] = countOf(pages, row.page) + 1; });
        const pageBit = Object.entries(pages).sort((a, b) => b[1] - a[1]).map(([name, count]) => `${name} ${count}`).join(", ");
        chunks.push(`${esc(pageBit)}.`);
      }
    } else chunks.push(`No defects were logged on ${snapshot}.`);
    if (countOf(model.counts, "retest")) {
      const count = countOf(model.counts, "retest");
      chunks.push(`${count} ${count === 1 ? "defect is" : "defects are"} Ready for retest and still outside the open count.`);
    }
    if (model.openP1.length) {
      const ids = model.openP1.slice(0, 12).map((row) => esc(row.id || "No ID")).join(", ");
      chunks.push(`<b>${model.openP1.length} open P1 ${model.openP1.length === 1 ? "defect remains" : "defects remain"}</b>: ${ids}.`);
    }
    if (model.missing.length) {
      const shown = model.missing.slice(0, 5).map((row) => `${esc(row.id || "One row")} (${esc(row.page)})`);
      const extra = model.missing.length > 5 ? ` and ${model.missing.length - 5} more` : "";
      const verb = model.missing.length === 1 ? "has" : "have";
      const pronoun = model.missing.length === 1 ? "is" : "are";
      chunks.push(`${shown.join(", ")}${extra} ${verb} no status and ${pronoun} not counted as open.`);
    }
    const extraOpen = ["assigned", "active", "reopened"].filter((key) => countOf(model.counts, key)).map((key) => LABELS[key]);
    chunks.push(extraOpen.length ? `<br>Open = New + In progress + ${extraOpen.join(" + ")}.` : "<br>Open = New + In progress.");
    return chunks.join(" ");
  }

  function barSpans(counts, denom, keys) {
    if (denom <= 0) return "";
    return keys.map((key) => {
      const count = countOf(counts, key);
      if (!count) return "";
      return `<i style="width:${(100 * count / denom).toFixed(2)}%;background:${bucketColor(key)}"></i>`;
    }).join("");
  }

  function numCell(value, kind) {
    const parts = ["num"];
    if (kind) parts.push(kind);
    if (!value) parts.push("z");
    return `<td class="${parts.join(" ")}">${value}</td>`;
  }

  function renderReport(model) {
    const keys = legendKeys(model);
    const visible = keys.filter((key) => countOf(model.counts, key) || CORE.includes(key));
    const donutKeys = visible.filter((key) => countOf(model.counts, key));
    let cursor = 0;
    const stops = donutKeys.map((key, index) => {
      const end = index === donutKeys.length - 1 ? 100 : cursor + (100 * model.counts[key] / model.total);
      const stop = `${bucketColor(key)} ${cursor.toFixed(2)}% ${end.toFixed(2)}%`;
      cursor = end;
      return stop;
    });
    const donutBg = stops.length ? `conic-gradient(${stops.join(", ")})` : "#e7edf4";
    const legend = visible.filter((key) => CORE.includes(key) || countOf(model.counts, key)).map((key) => `<li><i class="dot" style="background:${bucketColor(key)}"></i>${countOf(model.counts, key)} ${esc(model.labels[key])}</li>`).join("");
    const donutLabel = donutKeys.map((key) => `${countOf(model.counts, key)} ${model.labels[key]}`).join(", ") || "no defects";
    const openParts = keys.filter((key) => OPEN_KEYS.has(key) && countOf(model.counts, key)).map((key) => `${model.counts[key]} ${model.labels[key]}`);
    const openSentence = joinAnd(openParts) || "No open defects";
    const closedPct = model.total ? (100 * model.closed / model.total) : 0;
    const deferredPages = model.pages.map((page) => [page.name, countOf(page.counts, "deferred")]).filter(([, count]) => count).sort((a, b) => b[1] - a[1] || a[0].toLowerCase().localeCompare(b[0].toLowerCase()));
    let deferredSentence = joinAnd(deferredPages.slice(0, 4).map(([name, count]) => `${count} on ${name}`)) || "None deferred";
    deferredSentence += ".";
    const maxPage = model.pages.reduce((max, page) => Math.max(max, page.total), 0);
    const pageKeys = keys.filter((key) => model.pages.some((page) => countOf(page.counts, key)) || CORE.includes(key));
    const pageBars = model.pages.map((page) => `<div class="prow"><div class="pname">${esc(page.name)}</div><div class="track">${barSpans(page.counts, maxPage, pageKeys)}</div><div class="ptot">${page.total}</div></div>`).join("");
    const keyHtml = pageKeys.filter((key) => CORE.includes(key) || model.pages.some((page) => countOf(page.counts, key))).map((key) => `<span><i style="background:${bucketColor(key)}"></i>${esc(model.labels[key])}</span>`).join("");
    const maxAssignee = model.assignees.reduce((max, row) => Math.max(max, row.total), 0);
    const openKeyList = keys.filter((key) => OPEN_KEYS.has(key));
    const assigneeBars = model.assignees.map((row) => `<div class="arow"><div class="aname">${esc(row.name)}</div><div class="abar">${barSpans(row.counts, maxAssignee, openKeyList)}</div><div class="atot">${row.total}</div></div>`).join("");
    const extraAssignees = model.assigneeExtra ? `<p class="sub">${model.assigneeExtra} more assignees are in the workbook.</p>` : "";
    const assigneeKey = openKeyList.filter((key) => model.assignees.some((row) => countOf(row.counts, key))).map((key) => `<span><i style="background:${bucketColor(key)}"></i>${esc(model.labels[key])}</span>`).join("");
    const severityOrder = ["High", "Medium", "Low"];
    Object.keys(model.openSeverity).forEach((name) => { if (!severityOrder.includes(name)) severityOrder.push(name); });
    const severityColors = { High: "#d61f33", Medium: "#ef6c00", Low: "#1565c0", "Not set": "#94a3b8" };
    const peak = severityOrder.reduce((max, name) => Math.max(max, countOf(model.openSeverity, name)), 0);
    const mini = severityOrder.map((name) => {
      const count = countOf(model.openSeverity, name);
      if (!count && !["High", "Medium", "Low"].includes(name)) return "";
      const height = !peak || !count ? 8 : Math.max(8, Math.round(58 * count / peak));
      const short = name === "Medium" ? "Med" : name;
      return `<div class="mini"><span style="height:${height}px;background:${severityColors[name] || "#64748b"}"></span><em>${esc(short)} ${count}</em></div>`;
    }).join("");
    const head = ["Page"];
    const headKeys = [];
    let openInserted = false;
    visible.forEach((key) => {
      const counted = countOf(model.counts, key);
      if (!CORE.includes(key) && !counted) return;
      if (OPEN_KEYS.has(key)) {
        head.push(model.labels[key]);
        headKeys.push(key);
        return;
      }
      if (!openInserted) {
        head.push("Open");
        headKeys.push("open");
        openInserted = true;
      }
      if (counted || key === "deferred" || key === "closed") {
        head.push(model.labels[key]);
        headKeys.push(key);
      }
    });
    if (!openInserted) {
      head.push("Open");
      headKeys.push("open");
    }
    head.push("Total", "Open High");
    const headHtml = head.map((label, index) => `<th class="${index ? "num" : ""}">${esc(label)}</th>`).join("");
    const kinds = { new: "n", progress: "p", deferred: "d", closed: "c", retest: "p" };
    const rowHtml = (page, totalRow) => {
      const cells = [`<td class="page">${esc(page.name)}</td>`];
      headKeys.forEach((key) => {
        cells.push(key === "open" ? numCell(page.open) : numCell(countOf(page.counts, key), kinds[key] || ""));
      });
      cells.push(numCell(page.total), numCell(page.high, "h"));
      return `<tr${totalRow ? ' class="total"' : ""}>${cells.join("")}</tr>`;
    };
    const totalCounts = {};
    model.pages.forEach((page) => Object.entries(page.counts).forEach(([key, value]) => { totalCounts[key] = countOf(totalCounts, key) + value; }));
    const bodyRows = model.pages.map((page) => rowHtml(page, false)).concat([rowHtml({ name: "Total", counts: totalCounts, open: model.open, total: model.total, high: model.high }, true)]);
    const openBarKeys = openKeyList.filter((key) => countOf(model.counts, key));
    const openDenom = model.open || 1;
    const openCounts = {};
    openBarKeys.forEach((key) => { openCounts[key] = countOf(model.counts, key); });
    const highColor = model.high ? "#d61f33" : "#128a45";
    const deferredPct = model.total ? (100 * model.deferred / model.total) : 0;
    const prepared = `${esc(model.preparedBy)}<span class="role">${esc(model.role)} &nbsp;·&nbsp; Prepared ${fmtDay(model.snapshot)}</span>`;
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${esc(model.title)} — ${fmtDay(model.snapshot)}</title>
<style>
  :root { --bg: #e8edf3; --ink: #141820; --track: #e7edf4; }
  * { box-sizing: border-box; }
  html, body { margin: 0; background: var(--bg); }
  body { font-family: "Segoe UI", Calibri, Arial, sans-serif; color: var(--ink); width: 1360px; -webkit-font-smoothing: antialiased; }
  .page { padding: 26px 30px 28px; }
  header { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; }
  h1 { margin: 0; font-size: 28px; letter-spacing: -0.035em; font-weight: 750; }
  .meta { margin: 7px 0 0; color: #6b7482; font-size: 13.5px; line-height: 1.4; }
  .who { display: flex; align-items: center; gap: 10px; padding-top: 4px; flex: 0 0 auto; }
  .avatar { width: 36px; height: 36px; border-radius: 50%; background: #3d4ed7; color: #fff; display: grid; place-items: center; font-size: 12px; font-weight: 700; }
  .name { font-weight: 650; font-size: 14.5px; }
  .role { display: block; color: #8b93a0; font-size: 12px; font-weight: 500; margin-top: 1px; }
  .kpis { display: grid; grid-template-columns: 1.15fr 1fr 0.92fr 0.92fr 1.05fr; gap: 14px; margin-top: 18px; }
  .card { background: #fff; border-radius: 16px; padding: 16px 18px 15px; box-shadow: 0 1px 2px rgba(16, 24, 40, 0.05), 0 10px 24px rgba(16, 24, 40, 0.05); }
  .card h2 { margin: 0; font-size: 13.5px; font-weight: 650; color: #3a4250; }
  .big { font-size: 42px; line-height: 1; font-weight: 760; letter-spacing: -0.045em; margin: 10px 0 0; }
  .sub { margin: 8px 0 0; color: #7b8492; font-size: 12.5px; line-height: 1.35; }
  .split { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
  .legend { list-style: none; margin: 12px 0 0; padding: 0; display: grid; gap: 5px; font-size: 13px; color: #3e4654; }
  .legend li { display: flex; align-items: center; gap: 8px; }
  .dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; }
  .donut { width: 112px; height: 112px; border-radius: 50%; display: grid; place-items: center; position: relative; flex: 0 0 auto; background: ${donutBg}; }
  .donut::after { content: ""; position: absolute; width: 72px; height: 72px; border-radius: 50%; background: #fff; }
  .donut b { position: relative; z-index: 1; font-size: 18px; letter-spacing: -0.03em; }
  .stack { display: flex; height: 12px; border-radius: 999px; overflow: hidden; background: var(--track); margin-top: 14px; }
  .stack i, .track i, .abar i { display: block; height: 100%; }
  .mini-bars { display: flex; align-items: flex-end; gap: 14px; height: 72px; margin-top: 12px; }
  .mini { display: flex; flex-direction: column; align-items: center; justify-content: flex-end; height: 100%; gap: 6px; }
  .mini span { width: 22px; border-radius: 5px 5px 2px 2px; display: block; }
  .mini em { font-style: normal; font-size: 11px; color: #7b8492; white-space: nowrap; }
  .grid2 { display: grid; grid-template-columns: 1.35fr 0.9fr; gap: 14px; margin-top: 14px; }
  .section-label { margin: 0 0 12px; font-size: 13.5px; font-weight: 700; color: #2c3442; }
  .hint { color: #8b93a0; font-weight: 500; font-size: 12px; margin-left: 6px; }
  .key { display: flex; flex-wrap: wrap; gap: 12px; font-size: 12px; color: #5c6778; margin: -4px 0 12px; }
  .key i { width: 8px; height: 8px; border-radius: 50%; display: inline-block; margin-right: 5px; }
  .prow { display: grid; grid-template-columns: 140px 1fr 42px; align-items: center; gap: 10px; margin-top: 11px; }
  .prow .pname { font-size: 13.5px; font-weight: 600; color: #242b36; line-height: 1.25; }
  .track, .abar { height: 16px; background: var(--track); border-radius: 999px; overflow: hidden; display: flex; }
  .abar { height: 14px; background: #eef2f7; }
  .ptot, .atot { text-align: right; font-size: 13px; font-weight: 700; font-variant-numeric: tabular-nums; }
  .arow { display: grid; grid-template-columns: 148px 1fr 32px; align-items: center; gap: 10px; margin-top: 9px; }
  .arow .aname { font-size: 13.5px; color: #242b36; font-weight: 600; line-height: 1.25; }
  .table-card { margin-top: 14px; padding: 8px 8px 6px; overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 12px; color: #8b93a0; font-weight: 650; padding: 10px 12px; }
  td { padding: 11px 12px; border-top: 1px solid #eef1f5; font-size: 14.5px; }
  td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
  td.page { font-weight: 650; }
  .n { color: #ef6c00; font-weight: 750; }
  .p { color: #1565c0; font-weight: 750; }
  .d { color: #6d4aff; font-weight: 750; }
  .c { color: #128a45; font-weight: 750; }
  .h { color: #d61f33; font-weight: 750; }
  .z { color: #b0b7c2; font-weight: 650; }
  tr.total td { border-top: 2px solid #dfe5ec; font-weight: 750; background: #f8fafc; }
  .note { margin-top: 14px; background: #fff; border-radius: 14px; padding: 14px 16px 14px 18px; box-shadow: 0 1px 2px rgba(16, 24, 40, 0.05), 0 8px 18px rgba(16, 24, 40, 0.04); border-left: 4px solid #d61f33; color: #3c4553; font-size: 13px; line-height: 1.5; }
  .note b { color: #141820; }
  .src { margin: 10px 2px 0; color: #8b93a0; font-size: 11.5px; }
</style>
</head>
<body>
<div class="page">
  <header>
    <div>
      <h1>${esc(model.title)}</h1>
      <p class="meta">Project: ${esc(model.project)} &nbsp;|&nbsp; Environment: ${esc(model.environment)} &nbsp;|&nbsp; ${esc(model.sheet)}, ${esc(fmtRange(model.dateMin, model.dateMax))} &nbsp;|&nbsp; Snapshot: ${fmtDay(model.snapshot)}</p>
    </div>
    <div class="who"><span class="avatar">${esc(model.initials)}</span><span class="name">${prepared}</span></div>
  </header>
  <div class="kpis">
    <section class="card"><h2>Defects logged</h2><div class="split"><ul class="legend">${legend}</ul><div class="donut" role="img" aria-label="${esc(`${model.total} defects: ${donutLabel}`)}"><b>${model.total}</b></div></div></section>
    <section class="card"><h2>Open</h2><p class="big">${model.open}</p><div class="stack" aria-hidden="true">${barSpans(openCounts, openDenom, openBarKeys)}</div><p class="sub">${esc(openSentence)}. Deferred is not included.</p></section>
    <section class="card"><h2>Closed</h2><p class="big" style="color:#128a45">${model.closed}</p><div class="stack" aria-hidden="true"><i style="width:${closedPct.toFixed(2)}%;background:#128a45"></i></div><p class="sub">${closedPct.toFixed(1)}% of ${model.total} defects are closed.</p></section>
    <section class="card"><h2>Deferred</h2><p class="big" style="color:#6d4aff">${model.deferred}</p><div class="stack" aria-hidden="true"><i style="width:${deferredPct.toFixed(2)}%;background:#6d4aff"></i></div><p class="sub">${esc(deferredSentence)}</p></section>
    <section class="card"><h2>Open · High</h2><p class="big" style="color:${highColor}">${model.high}</p><div class="mini-bars" aria-hidden="true">${mini}</div></section>
  </div>
  <div class="grid2">
    <section class="card"><p class="section-label">Defects by page <span class="hint">bar length is the page total</span></p><div class="key">${keyHtml}</div>${pageBars || '<p class="sub">No pages in this sheet.</p>'}</section>
    <section class="card"><p class="section-label">Open defects by assignee <span class="hint">${model.open}</span></p><div class="key">${assigneeKey}</div>${assigneeBars || '<p class="sub">No open defects.</p>'}${extraAssignees}</section>
  </div>
  <section class="card table-card"><table><thead><tr>${headHtml}</tr></thead><tbody>${bodyRows.join("")}</tbody></table></section>
  <div class="note">${noteHtml(model)}</div>
  <p class="src">Source: ${esc(model.filename)} · sheet ${esc(model.sheet)} · ${model.total} defects · Open = New + In progress.</p>
</div>
</body>
</html>`;
  }

  function safeFilename(project, snapshot) {
    const stem = project.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_|_$/g, "") || "Defect_Summary";
    return `${stem}_Defect_Summary_${String(snapshot.getDate()).padStart(2, "0")}${MONTHS[snapshot.getMonth()]}${snapshot.getFullYear()}`;
  }

  function saveProfiles(next) {
    profiles = next;
    localStorage.setItem("pamb-defect-profiles", JSON.stringify(profiles));
    return profiles;
  }

  async function screenshotHtml(html) {
    if (typeof html2canvas !== "function") throw new Error("The image tool did not load. Download the HTML instead.");
    const frame = document.createElement("iframe");
    frame.setAttribute("title", "Defect summary capture");
    frame.style.cssText = "position:fixed;left:0;top:0;width:1360px;height:1600px;border:0;opacity:0.02;z-index:-1;background:#e8edf3;";
    document.body.appendChild(frame);
    try {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("The summary preview did not open.")), 8000);
        frame.onload = () => { clearTimeout(timer); resolve(); };
        frame.srcdoc = html;
      });
      const canvas = await html2canvas(frame.contentDocument.body, { scale: 2, backgroundColor: "#e8edf3", logging: false, width: 1360, windowWidth: 1360 });
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("The image could not be created. Download the HTML instead.");
      return blob;
    } finally {
      frame.remove();
    }
  }

  async function handle(url, init) {
    const method = ((init && init.method) || "GET").toUpperCase();
    const path = url.pathname;
    try {
      if (method === "GET" && path === "/api/profiles") return jsonResponse(profiles);
      if (method === "POST" && path === "/api/upload") {
        if (typeof XLSX === "undefined") throw new Error("The workbook reader did not load. Refresh the page.");
        const file = init.body && init.body.get ? init.body.get("file") : null;
        if (!file) throw new Error("Choose an Excel workbook.");
        const filename = file.name || "tracker.xlsx";
        if (!/\.xlsx$/i.test(filename) && !/\.xlsm$/i.test(filename)) throw new Error("Use an .xlsx or .xlsm workbook.");
        const data = await file.arrayBuffer();
        if (!data.byteLength) throw new Error("That workbook is empty.");
        if (data.byteLength > MAX_UPLOAD) throw new Error("That file is too large. Use a workbook under 40 MB.");
        const workbook = XLSX.read(data, { type: "array", cellDates: true });
        const sheets = inspectWorkbook(workbook);
        if (!sheets.length) throw new Error("No sheets with a header row were found.");
        const token = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
        uploads.set(token, { filename, workbook, sheets, html: "", download: "Defect_Summary" });
        return jsonResponse({ token, filename, sheets });
      }
      const payload = init && typeof init.body === "string" ? JSON.parse(init.body || "{}") : {};
      if (method === "POST" && path === "/api/build") {
        const stored = uploads.get(payload.token || "");
        if (!stored) throw new Error("That workbook is no longer loaded. Drop the file again.");
        const sheetName = String(payload.sheet || "").trim() || (stored.sheets.find((item) => item.name.toLowerCase() === "all bugs") || stored.sheets[0] || {}).name || "";
        const match = stored.sheets.find((item) => item.name === sheetName);
        if (!match) throw new Error("Choose a sheet from this workbook.");
        const [rows, used] = readRows(stored.workbook, sheetName, payload.columns || match.columns, stored.sheets);
        const model = buildModel(rows, payload, stored.filename, sheetName);
        const html = renderReport(model);
        const download = safeFilename(model.project, model.snapshot);
        stored.html = html;
        stored.download = download;
        const columns = {};
        Object.entries(used).forEach(([key, value]) => { if (value != null) columns[key] = value; });
        return jsonResponse({
          html,
          headline: { total: model.total, open: model.open, closed: model.closed, deferred: model.deferred, high: model.high },
          snapshot: ymd(model.snapshot),
          downloadName: download,
          sheet: sheetName,
          columns
        });
      }
      if (method === "POST" && path === "/api/png") {
        const stored = uploads.get(payload.token || "");
        const html = stored && stored.html;
        if (!html) throw new Error("Build the summary before downloading the image.");
        try {
          const png = await screenshotHtml(html);
          return new Response(png, { status: 200, headers: { "Content-Type": "image/png", "Cache-Control": "no-store" } });
        } catch (error) {
          throw new Error(`The image could not be created. Download the HTML instead. ${error.message || error}`);
        }
      }
      if (method === "POST" && path === "/api/profiles") {
        const project = String(payload.project || "").trim();
        if (!project) throw new Error("Add a project name before saving.");
        const next = { last: project, projects: Object.assign({}, profiles.projects) };
        next.projects[project] = {
          project,
          environment: String(payload.environment || "").trim(),
          title: String(payload.title || "").trim() || "DEFECT SUMMARY",
          preparedBy: String(payload.preparedBy || "").trim(),
          role: String(payload.role || "").trim() || "QA"
        };
        return jsonResponse(saveProfiles(next));
      }
      return jsonResponse({ error: "Not found." }, 404);
    } catch (error) {
      return jsonResponse({ error: error.message || "Could not build the summary." }, 400);
    }
  }

  const originalFetch = window.fetch.bind(window);
  window.defectReady = (async () => {
    let seeded = SEED;
    try {
      const response = await originalFetch(new URL("profiles.json", document.baseURI).href);
      if (response.ok) seeded = await response.json();
    } catch (error) {
      seeded = SEED;
    }
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem("pamb-defect-profiles") || "null"); } catch (error) { saved = null; }
    profiles = saved && saved.projects ? saved : seeded;
    profiles.projects = profiles.projects || {};
  })();

  window.fetch = function patchedFetch(input, init) {
    const raw = typeof input === "string" ? input : input.url;
    const url = new URL(raw, location.origin);
    if (!url.pathname.startsWith("/api/")) return originalFetch(input, init);
    return window.defectReady.then(() => handle(url, init || {})).catch((error) => jsonResponse({ error: error.message || "Project info could not be loaded." }, 500));
  };
})();
