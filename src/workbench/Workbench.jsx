import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons.jsx";

const RAIL = [
  ["library", "Library", "library"],
  ["gold", "Gold", "gold"],
  ["process", "STLC", "process"],
  ["map", "Pages", "map"],
];

const PAGE_SIZE = 8;

function pillTone(status) {
  if (status === "Pass") return "pass";
  if (status === "Fail") return "fail";
  if (status === "In progress") return "progress";
  return "blank";
}

function Pill({ status }) {
  return <span className={`pill ${pillTone(status)}`}>{status}</span>;
}

function countText(tally) {
  if (!tally || !tally.total) return "";
  if (tally.fail) return `${tally.fail} fail`;
  if (tally.progress) return `${tally.progress} active`;
  if (tally.blank === tally.total) return `${tally.total}`;
  if (tally.pass === tally.total) return `${tally.total} pass`;
  return String(tally.total);
}

function jobText(job) {
  if (job && job.running) return `Running ${job.done} of ${job.total}. ${job.current}`;
  if (job && job.error) return job.error;
  if (job && job.finished) return `Saved at ${job.finished}. ${job.pass} passed and ${job.fail} failed. The result is stored on each case.`;
  return "Run all test cases opens the V11 dashboard, executes every case, and saves Pass or Fail.";
}

function filteredCases(cases, query) {
  const q = query.trim().toLowerCase();
  if (!q) return cases;
  return cases.filter((item) => `${item.sourceId} ${item.title} ${item.kpi} ${item.status}`.toLowerCase().includes(q));
}

function QueryCard({ item }) {
  const note = useRef(null);
  const [label, setLabel] = useState("Save query note");
  return (
    <article className="card" data-page={item.page}>
      <h3>{item.name}</h3>
      <p>{item.rule}</p>
      <p className="meta">{item.filters}</p>
      <textarea className="field" data-note defaultValue={item.note} ref={note} />
      <div className="toolbar">
        <button className="btn" type="button" data-save onClick={async () => {
          await fetch("/api/query", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ page: item.page, note: note.current.value }),
          });
          setLabel("Saved");
        }}
        >{label}</button>
      </div>
    </article>
  );
}

export function Workbench() {
  const [model, setModel] = useState({
    view: "library",
    node: "summary:functional",
    open: { summary: true },
    catalog: null,
    cases: [],
    tally: null,
    pageNo: 0,
    query: "",
    script: "",
    gold: null,
    error: "",
    job: null,
    subtitle: "PAMB Issuance Dashboard",
    mockupChip: "V11 mockup",
    loadError: "",
  });
  const modelRef = useRef(model);
  const openSeq = useRef(0);
  const watching = useRef(false);
  const api = useRef({});
  const [showFolders, setShowFolders] = useState(false);
  const narrow = () => window.matchMedia("(max-width: 800px)").matches;

  function patch(partial) {
    const next = { ...modelRef.current, ...partial };
    modelRef.current = next;
    setModel(next);
    return next;
  }

  async function openNode() {
    const seq = ++openSeq.current;
    const current = modelRef.current;
    patch({ error: "", pageNo: 0 });
    const { view, node } = current;
    if (view === "library" && node.includes(":")) {
      const [page, kind] = node.split(":");
      if (kind === "scripts") {
        const response = await fetch(`/api/script?page=${encodeURIComponent(page)}`);
        const data = await response.json();
        if (seq !== openSeq.current) return;
        patch({ script: data.script || "" });
        return;
      }
      const response = await fetch(`/api/cases?page=${encodeURIComponent(page)}&kind=${encodeURIComponent(kind)}`);
      const data = await response.json();
      if (seq !== openSeq.current) return;
      patch({ cases: data.cases || [], tally: data.tally });
      return;
    }
    if (view === "gold" && node !== "queries") {
      const response = await fetch("/api/gold");
      const gold = await response.json();
      if (seq !== openSeq.current) return;
      patch({ gold, cases: node === "mismatches" ? gold.mismatches : gold.results, tally: null });
      return;
    }
    if (view === "gold" && node === "queries") {
      const response = await fetch("/api/gold");
      const gold = await response.json();
      if (seq !== openSeq.current) return;
      patch({ gold });
      return;
    }
    if (seq !== openSeq.current) return;
    patch({ cases: [], tally: null });
  }

  async function loadCatalog() {
    const response = await fetch("/api/catalog");
    const catalog = await response.json();
    patch({
      catalog,
      subtitle: "Issuance Dashboard · UAT",
      mockupChip: "V11 approved mockup",
      loadError: "",
    });
    await openNode();
    const job = await fetch("/api/run").then((result) => result.json());
    patch({ job });
    if (job.running) watchRun();
  }

  async function watchRun() {
    if (watching.current) return;
    watching.current = true;
    try {
      while (true) {
        const response = await fetch("/api/run");
        const job = await response.json();
        patch({ job });
        if (!job || !job.running) break;
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      if (modelRef.current.job && modelRef.current.job.finished) await loadCatalog();
    } finally {
      watching.current = false;
    }
  }

  function startJob(body) {
    patch({ error: "" });
    fetch("/api/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then(async (response) => {
      const data = await response.json();
      if (!response.ok) {
        patch({ error: data.error || "The run did not start." });
        return;
      }
      patch({
        job: {
          running: true,
          done: 0,
          total: data.total,
          current: "Opening the V11 dashboard…",
          pass: 0,
          fail: 0,
          finished: "",
          error: "",
        },
      });
      watchRun();
    });
  }

  api.current.loadCatalog = loadCatalog;
  useEffect(() => {
    api.current.loadCatalog().catch(() => {
      patch({ loadError: "The workbench library did not load." });
    });
  }, []);

  function chooseView(view) {
    const node = view === "library" ? "summary:functional"
      : view === "gold" ? "queries"
        : view === "process" ? "stlc"
          : "landing";
    patch({ view, node });
    openNode();
    if (narrow()) setShowFolders(true);
  }

  function chooseNode(node) {
    patch({ node });
    openNode();
    if (narrow()) setShowFolders(false);
  }

  const { catalog } = model;
  const list = filteredCases(model.cases, model.query);
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const pageNo = Math.min(model.pageNo, pages - 1);
  const slice = list.slice(pageNo * PAGE_SIZE, pageNo * PAGE_SIZE + PAGE_SIZE);
  const showCases = catalog && model.view !== "process" && !(model.view === "map" || (model.node === "landing" && model.view !== "gold")) && !(model.view === "gold" && model.node === "queries") && !(model.view === "library" && model.node.endsWith(":scripts"));

  return (
    <>
      <header className="top">
        <div className="brand">
          <span className="mark">QA</span>
          <div>
            <strong>QA Workbench</strong>
            <span id="subtitle">{model.subtitle}</span>
          </div>
        </div>
        <div className="top-meta">
          <a className="chip" id="homeLink" href="/">← Home</a>
          <span className="chip" id="mockupChip">{model.mockupChip}</span>
          <button className="btn" id="runAll" type="button" disabled={!!(model.job && model.job.running)} onClick={() => startJob({ scope: "all" })}>Run all test cases</button>
          <button className="btn ghost folders" type="button" onClick={() => setShowFolders((open) => !open)}>{showFolders ? "Hide folders" : "Choose a folder"}</button>
        </div>
      </header>
      <div className={`shell${showFolders ? " open" : ""}`}>
        <nav className="rail" id="rail" aria-label="Modules">
          {catalog && RAIL.map(([id, label, icon]) => (
            <button key={id} type="button" data-view={id} className={model.view === id ? "on" : ""} onClick={() => chooseView(id)}>
              <Icon name={icon} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <aside className="tree" id="tree">
          {catalog && model.view === "library" && (
            <>
              <h2>Issuance Dashboard V11</h2>
              <TreeButton id="landing" label="Landing and navigation" icon="map" count="" depth={0} on={model.node === "landing"} onPick={chooseNode} />
              {catalog.pages.map((page) => {
                const open = !!model.open[page.id];
                return (
                  <div key={page.id}>
                    <button type="button" className={`node ${model.node.startsWith(`${page.id}:`) ? "on" : ""}`} data-toggle={page.id} onClick={() => patch({ open: { ...modelRef.current.open, [page.id]: !modelRef.current.open[page.id] } })}>
                      <Icon name="folder" />
                      <span className="label">{open ? "▾" : "▸"} {page.name}</span>
                      <span className="count">{page.execution.total}</span>
                    </button>
                    {open && (
                      <>
                        <TreeButton id={`${page.id}:functional`} label="Functional UI" icon="check" count={countText(page.functional)} depth={2} on={model.node === `${page.id}:functional`} onPick={chooseNode} />
                        <TreeButton id={`${page.id}:kpi`} label="KPI test cases" icon="chart" count={countText(page.kpi)} depth={2} on={model.node === `${page.id}:kpi`} onPick={chooseNode} />
                        <TreeButton id={`${page.id}:scripts`} label="Scripts" icon="code" count="" depth={2} on={model.node === `${page.id}:scripts`} onPick={chooseNode} />
                        <TreeButton id={`${page.id}:execution`} label="Execution" icon="play" count={countText(page.execution)} depth={2} on={model.node === `${page.id}:execution`} onPick={chooseNode} />
                      </>
                    )}
                  </div>
                );
              })}
            </>
          )}
          {catalog && model.view === "gold" && (
            <>
              <h2>Gold to Source</h2>
              <TreeButton id="queries" label="Queries" icon="query" count={String(catalog.gold.queries)} depth={0} on={model.node === "queries"} onPick={chooseNode} />
              <TreeButton id="results" label="Execution results" icon="rows" count={countText(catalog.gold.results)} depth={0} on={model.node === "results"} onPick={chooseNode} />
              <TreeButton id="mismatches" label="Mismatches" icon="alert" count={String(catalog.gold.mismatches)} depth={0} on={model.node === "mismatches"} onPick={chooseNode} />
            </>
          )}
          {catalog && model.view === "process" && (
            <>
              <h2>QA process</h2>
              <TreeButton id="stlc" label="STLC" icon="flow" count="10 steps" depth={0} on={model.node === "stlc"} onPick={chooseNode} />
              <TreeButton id="defects" label="Defect lifecycle" icon="bug" count="6 steps" depth={0} on={model.node === "defects"} onPick={chooseNode} />
              <TreeButton id="etl" label="ETL cycle" icon="gold" count="8 stages" depth={0} on={model.node === "etl"} onPick={chooseNode} />
            </>
          )}
          {catalog && model.view === "map" && (
            <>
              <h2>Dashboard map</h2>
              <TreeButton id="landing" label="Landing and navigation" icon="map" count="" depth={0} on={model.node === "landing"} onPick={chooseNode} />
              {catalog.pages.map((page) => (
                <TreeButton key={page.id} id={page.id} label={page.name} icon="folder" count={String(page.sections.length + page.drills.length)} depth={0} on={model.node === page.id} onPick={chooseNode} />
              ))}
            </>
          )}
        </aside>
        <main id="main">
          {model.loadError && <p className="alert">{model.loadError}</p>}
          {catalog && model.view === "process" && model.node === "defects" && <DefectView catalog={catalog} />}
          {catalog && model.view === "process" && model.node === "etl" && <EtlView catalog={catalog} />}
          {catalog && model.view === "process" && model.node !== "defects" && model.node !== "etl" && <StlcView catalog={catalog} />}
          {catalog && (model.view === "map" || (model.node === "landing" && model.view !== "gold")) && model.node === "landing" && <LandingView catalog={catalog} />}
          {catalog && (model.view === "map" || (model.node === "landing" && model.view !== "gold")) && model.node !== "landing" && <MapView catalog={catalog} id={model.node} />}
          {catalog && model.view === "gold" && model.node === "queries" && model.gold && (
            <>
              <p className="crumb">Gold to Source / Queries</p>
              <h1>Reconciliation queries</h1>
              <p className="lede">Each page is checked against Source and Gold with the same entity, period, and slicers. Paste the working query in the note.</p>
              <div className="cards">
                {model.gold.queries.map((item) => <QueryCard key={item.page} item={item} />)}
              </div>
            </>
          )}
          {catalog && model.view === "library" && model.node.endsWith(":scripts") && (
            <ScriptView page={catalog.pages.find((page) => page.id === model.node.split(":")[0])} script={model.script} />
          )}
          {showCases && (
            <CaseList
              model={model}
              slice={slice}
              pageNo={pageNo}
              pages={pages}
              onQuery={(query) => patch({ query, pageNo: 0 })}
              onPrev={() => patch({ pageNo: Math.max(0, pageNo - 1) })}
              onNext={() => patch({ pageNo: Math.min(pages - 1, pageNo + 1) })}
              onRun={(id) => startJob({ id })}
              onRunFolder={() => {
                const [page, kind] = model.node.split(":");
                startJob({ page, kind });
              }}
              onImported={async (data) => {
                patch({ catalog: data.catalog });
                await openNode();
              }}
              onImportError={(error) => patch({ error })}
              onAdded={loadCatalog}
              onAddError={(error) => patch({ error })}
            />
          )}
        </main>
      </div>
    </>
  );
}

function TreeButton({ id, label, icon, count, depth, on, onPick }) {
  const cls = ["node", depth === 1 ? "child" : "", depth === 2 ? "deep" : "", on ? "on" : ""].filter(Boolean).join(" ");
  return (
    <button type="button" className={cls} data-node={id} onClick={() => onPick(id)}>
      <Icon name={icon} />
      <span className="label">{label}</span>
      <span className="count">{count || ""}</span>
    </button>
  );
}

function StlcView({ catalog }) {
  return (
    <>
      <p className="crumb">Process / STLC</p>
      <h1>Software testing life cycle</h1>
      <p className="lede">The cycle from QA Test Plan V3. Status reflects the Issuance packs loaded in this workbench.</p>
      <div className="panel">
        <div className="steps">
          {catalog.stlc.map((step, index) => {
            const tone = step.status === "Complete" ? "done" : step.status === "In progress" ? "wait" : "idle";
            return (
              <div className={`step ${tone}`} key={step.name}>
                <span className="n">{index + 1}</span>
                <div><strong>{step.name}</strong><div className="meta">{step.status} · {step.detail}</div></div>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

function DefectView({ catalog }) {
  return (
    <>
      <p className="crumb">Process / Defect lifecycle</p>
      <h1>Defect lifecycle</h1>
      <p className="lede">Identify, assign, open, retest, verify, and close. Retest can end as Rejected or Deferred. The SIT tracker uses New, In progress, Ready for retest, Deferred, and Closed.</p>
      <div className="panel">
        <div className="steps">
          {catalog.defects.map((step, index) => (
            <div className="step wait" key={step.name}>
              <span className="n">{index + 1}</span>
              <div><strong>{step.name}</strong><div className="meta">{step.detail}</div></div>
            </div>
          ))}
        </div>
      </div>
      <h2 className="severity">Severity</h2>
      <table>
        <thead><tr><th>Level</th><th>Meaning</th></tr></thead>
        <tbody>
          {catalog.severities.map(([name, detail]) => (
            <tr key={name}><td>{name}</td><td>{detail}</td></tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function EtlView({ catalog }) {
  return (
    <>
      <p className="crumb">Process / ETL</p>
      <h1>End-to-end data cycle</h1>
      <p className="lede">Validation follows the path in the test plan, from the Excel baseline to the Power BI page.</p>
      <div className="flow">
        {catalog.etl.map((stage, index) => (
          <article className="card" key={stage.name}>
            <div className="idx">{index + 1}</div>
            <h3>{stage.name}</h3>
            <p>{stage.detail}</p>
          </article>
        ))}
      </div>
    </>
  );
}

function LandingView({ catalog }) {
  return (
    <>
      <p className="crumb">Issuance Dashboard V11 / Landing</p>
      <h1>Landing and navigation</h1>
      <p className="lede">Approved mockup {catalog.mockup}. Last refresh {catalog.refreshed}. {catalog.filters}.</p>
      <div className="cards">
        <article className="card"><h3>Header</h3><p>Agency Distribution. Entity toggle PAMB and PBTB. Logged-in user. Last refresh.</p></article>
        <article className="card"><h3>Periods</h3><p>TODAY, MTD, QTD, and YTD. Year, quarter, month, and day sit beside the period.</p></article>
        <article className="card"><h3>Slicers</h3><p>Region, Branch, Race, and both segments are multi-select. Product is single-select.</p></article>
        <article className="card"><h3>Pages</h3><p>Summary, Regional, Recruitment, Leader Listing, Agent Listing, and Reset.</p></article>
      </div>
    </>
  );
}

function MapView({ catalog, id }) {
  const page = catalog.pages.find((item) => item.id === id) || catalog.pages[0];
  return (
    <>
      <p className="crumb">Dashboard map / {page.name}</p>
      <h1>{page.landing}</h1>
      <p className="lede">Internal sections, drill-through, and the KPI set used by the functional and KPI folders.</p>
      <div className="cards">
        <article className="card"><h3>Visuals</h3><ul>{page.sections.map((item) => <li key={item}>{item}</li>)}</ul></article>
        <article className="card">
          <h3>Drill-through</h3>
          {page.drills.length ? <ul>{page.drills.map((item) => <li key={item.name}>{item.name}</li>)}</ul> : <p>This page keeps its detail on the landing visual.</p>}
        </article>
        <article className="card"><h3>KPIs</h3><ul>{page.kpis.map((item) => <li key={item}>{item}</li>)}</ul></article>
      </div>
      {page.sample.length > 0 && (
        <table>
          <thead><tr><th>KPI</th><th>YTD sample</th><th>Growth</th></tr></thead>
          <tbody>
            {page.sample.map((row) => (
              <tr key={row[0]}><td>{row[0]}</td><td>{row[1]}</td><td>{row[2]}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function ScriptView({ page, script }) {
  if (!page) return null;
  return (
    <>
      <p className="crumb">Library / {page.name} / Scripts</p>
      <h1>{page.name} scripts</h1>
      <p className="lede">These are the steps for this page. Run all test cases executes them on the V11 dashboard and saves Pass or Fail.</p>
      <pre>{script}</pre>
    </>
  );
}

function headingFor(catalog, view, node) {
  if (view === "gold") {
    if (node === "mismatches") return { crumb: "Gold to Source / Mismatches", title: "Mismatches", lede: "KPI cases whose result is Fail. A Fail means the dashboard value did not match Source or Gold for the same filters." };
    return { crumb: "Gold to Source / Execution results", title: "Gold and Source results", lede: "Every KPI case in the current packs. Pass means the dashboard matched the catalogue for that period and filter set." };
  }
  const [pageId, kind] = node.split(":");
  const page = catalog.pages.find((item) => item.id === pageId);
  const names = { functional: "Functional UI", kpi: "KPI test cases", execution: "Execution" };
  return {
    crumb: `Library / ${page.name} / ${names[kind]}`,
    title: `${page.name} · ${names[kind]}`,
    lede: kind === "execution"
      ? "Saved results from the last run. Each row is Pass or Fail, with the value the dashboard showed."
      : kind === "kpi"
        ? "Run this folder to open the dashboard, set the period, read the KPI, and save the result."
        : "Run this folder to open the dashboard, follow the steps, and save Pass or Fail.",
  };
}

function CaseList({ model, slice, pageNo, pages, onQuery, onPrev, onNext, onRun, onRunFolder, onImported, onImportError, onAdded, onAddError }) {
  const heading = headingFor(model.catalog, model.view, model.node);
  const showFolder = model.view === "library" && model.node.includes(":") && !model.node.endsWith(":scripts");
  const showForm = model.view === "library" && (model.node.endsWith(":functional") || model.node.endsWith(":kpi"));
  const [page, kind] = model.node.split(":");
  return (
    <>
      <p className="crumb">{heading.crumb}</p>
      <h1>{heading.title}</h1>
      <p className="lede">{heading.lede}</p>
      <div className="runbar" id="job">{jobText(model.job)}</div>
      {model.tally && (
        <div className="toolbar">
          <div className="pills">
            <Pill status="Pass" /> {model.tally.pass} <Pill status="Fail" /> {model.tally.fail} <Pill status="In progress" /> {model.tally.progress} <Pill status="Not run" /> {model.tally.blank}
          </div>
        </div>
      )}
      <div className="toolbar">
        {showFolder && <button className="btn" type="button" id="runFolder" onClick={onRunFolder}>Run this folder</button>}
        <input className="search" id="search" placeholder="Search cases" value={model.query} onChange={(event) => onQuery(event.target.value)} />
        {model.view === "library" && (
          <label className="btn ghost">
            Import sample
            <input id="importFile" type="file" accept=".xlsx,.xlsm" className="hidden" onChange={async (event) => {
              const file = event.target.files[0];
              event.target.value = "";
              if (!file) return;
              const body = new FormData();
              body.append("file", file);
              const response = await fetch("/api/import", { method: "POST", body });
              const data = await response.json();
              if (!response.ok) {
                onImportError(data.error || "Import failed.");
                return;
              }
              await onImported(data);
            }}
            />
          </label>
        )}
      </div>
      <p className={`alert ${model.error ? "" : "hidden"}`} id="error">{model.error}</p>
      <table>
        <thead><tr><th>ID</th><th>Scenario</th><th>Status</th><th></th></tr></thead>
        <tbody>
          {slice.length === 0 && <tr><td colSpan="4">No cases in this folder.</td></tr>}
          {slice.map((item) => (
            <tr key={item.id}>
              <td className="id">{item.sourceId}</td>
              <td>{item.title}</td>
              <td><Pill status={item.status} /></td>
              <td><button className="btn" type="button" data-run={item.id} onClick={() => onRun(item.id)}>Run</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="pager">
        <button className="btn ghost" type="button" id="prevPage" disabled={pageNo === 0} onClick={onPrev}>Previous</button>
        <span>Page {pageNo + 1} of {pages}</span>
        <button className="btn ghost" type="button" id="nextPage" disabled={pageNo >= pages - 1} onClick={onNext}>Next</button>
      </div>
      {showForm && (
        <details className="panel" style={{ marginTop: 12 }}>
          <summary>New {kind === "kpi" ? "KPI" : "functional"} case</summary>
          <form className="form" id="newCase" onSubmit={async (event) => {
            event.preventDefault();
            const payload = Object.fromEntries(new FormData(event.currentTarget).entries());
            const response = await fetch("/api/cases", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            });
            const data = await response.json();
            if (!response.ok) {
              onAddError(data.error || "The case was not added.");
              return;
            }
            await onAdded();
          }}
          >
            <input type="hidden" name="page" value={page} />
            <input type="hidden" name="kind" value={kind} />
            <label>ID <input className="field" name="sourceId" placeholder="TC-101" /></label>
            <label>Scenario <input className="field" name="title" required /></label>
            <label>Steps <textarea className="field" name="steps" /></label>
            <label>Expected result <textarea className="field" name="expected" /></label>
            <button className="btn" type="submit">Add to this folder</button>
          </form>
        </details>
      )}
    </>
  );
}
