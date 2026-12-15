import { useEffect, useRef, useState } from "react";

const FIELDS = ["project", "environment", "title", "preparedBy", "role"];
const COLUMN_LABELS = [
  ["id", "Bug ID"],
  ["date", "Date raised"],
  ["page", "Page"],
  ["summary", "Summary"],
  ["status", "Status"],
  ["assignee", "Assigned to"],
  ["severity", "Severity"],
  ["priority", "Priority"],
];

const EMPTY_FORM = { project: "", environment: "", title: "", preparedBy: "", role: "", snapshot: "" };

function columnValuesFrom(suggested) {
  const columns = {};
  for (const [key] of COLUMN_LABELS) {
    columns[key] = suggested?.[key] === undefined || suggested?.[key] === null ? "" : String(suggested[key]);
  }
  return columns;
}

export function DefectStudio() {
  const [profiles, setProfiles] = useState({ last: "", projects: {} });
  const [profileName, setProfileName] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [sheets, setSheets] = useState([]);
  const [sheetName, setSheetName] = useState("");
  const [headers, setHeaders] = useState([]);
  const [columns, setColumns] = useState(columnValuesFrom(null));
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [dropMode, setDropMode] = useState("idle");
  const [dropName, setDropName] = useState("");
  const [hot, setHot] = useState(false);
  const [error, setError] = useState("");
  const [stats, setStats] = useState(null);
  const [html, setHtml] = useState("");
  const [downloadName, setDownloadName] = useState("Defect_Summary");
  const [pngLabel, setPngLabel] = useState("Download PNG");
  const [pngBusy, setPngBusy] = useState(false);

  const formRef = useRef(form);
  const profilesRef = useRef(profiles);
  const columnsRef = useRef(columns);
  const sheetRef = useRef("");
  const sheetsRef = useRef([]);
  const tokenRef = useRef("");
  const htmlRef = useRef("");
  const downloadRef = useRef("Defect_Summary");
  const snapshotTouched = useRef(false);
  const buildGen = useRef(0);
  const buildTimer = useRef(0);
  const buildRef = useRef(async () => {});
  const frameRef = useRef(null);
  const stageRef = useRef(null);
  const fileRef = useRef(null);

  formRef.current = form;
  profilesRef.current = profiles;
  columnsRef.current = columns;
  sheetRef.current = sheetName;
  sheetsRef.current = sheets;
  htmlRef.current = html;
  downloadRef.current = downloadName;

  function showError(message) {
    setError(message || "");
  }

  function applyProject(info) {
    setForm((current) => {
      const next = { ...current };
      for (const key of FIELDS) next[key] = info?.[key] || "";
      formRef.current = next;
      return next;
    });
  }

  function formPayload() {
    const mapped = {};
    for (const [key] of COLUMN_LABELS) {
      const value = columnsRef.current[key];
      mapped[key] = value !== "" && value != null ? Number(value) : null;
    }
    const current = formRef.current;
    return {
      token: tokenRef.current,
      sheet: sheetRef.current,
      columns: mapped,
      project: current.project.trim(),
      environment: current.environment.trim(),
      title: current.title.trim(),
      preparedBy: current.preparedBy.trim(),
      role: current.role.trim(),
      snapshot: snapshotTouched.current ? current.snapshot : "",
    };
  }

  function fitPreview() {
    const frame = frameRef.current;
    const stage = stageRef.current;
    if (!frame || !stage) return;
    const fullHeight = frame.contentDocument?.documentElement?.scrollHeight || 900;
    const available = stage.clientWidth || 1360;
    const scale = Math.min(1, available / 1360);
    frame.style.height = `${fullHeight}px`;
    frame.style.transform = `scale(${scale})`;
    stage.style.height = `${Math.ceil(fullHeight * scale)}px`;
  }

  async function build() {
    if (!tokenRef.current) return;
    if (!formRef.current.project.trim()) {
      showError("Add a project name.");
      return;
    }
    const gen = ++buildGen.current;
    showError("");
    const response = await fetch("/api/build", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(formPayload()),
    });
    const data = await response.json();
    if (gen !== buildGen.current) return;
    if (!response.ok) {
      showError(data.error || "The summary could not be built.");
      return;
    }
    if (!snapshotTouched.current && data.snapshot) {
      setForm((current) => {
        const next = { ...current, snapshot: data.snapshot };
        formRef.current = next;
        return next;
      });
    }
    setHtml(data.html);
    setDownloadName(data.downloadName || "Defect_Summary");
    setStats(data.headline);
    htmlRef.current = data.html;
    downloadRef.current = data.downloadName || "Defect_Summary";
  }

  buildRef.current = build;

  function scheduleBuild() {
    clearTimeout(buildTimer.current);
    buildTimer.current = setTimeout(() => { buildRef.current(); }, 200);
  }

  function useSheet(sheet, suggested) {
    const nextHeaders = sheet?.headers || [];
    const nextColumns = columnValuesFrom(suggested || sheet?.columns || {});
    sheetsRef.current = sheetsRef.current;
    setHeaders(nextHeaders);
    columnsRef.current = nextColumns;
    setColumns(nextColumns);
    if (sheet?.name) {
      sheetRef.current = sheet.name;
      setSheetName(sheet.name);
    }
  }

  async function takeFile(file) {
    if (!file) return;
    showError("");
    setDropMode("reading");
    setDropName(file.name);
    const body = new FormData();
    body.append("file", file);
    try {
      const response = await fetch("/api/upload", { method: "POST", body });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Upload failed.");
      tokenRef.current = data.token;
      sheetsRef.current = data.sheets;
      setSheets(data.sheets);
      snapshotTouched.current = false;
      const preferred = data.sheets.find((item) => item.name.toLowerCase() === "all bugs") || data.sheets[0];
      sheetRef.current = preferred.name;
      setSheetName(preferred.name);
      useSheet(preferred, preferred.columns || {});
      const statusMissing = preferred.columns?.status === undefined;
      setColumnsOpen(statusMissing);
      setDropMode("ready");
      setDropName(data.filename);
      await build();
    } catch (uploadError) {
      showError(uploadError.message);
      setDropMode("error");
    }
  }

  function onField(key, value) {
    setForm((current) => {
      const next = { ...current, [key]: value };
      formRef.current = next;
      return next;
    });
    scheduleBuild();
  }

  useEffect(() => {
    const onResize = () => {
      if (htmlRef.current) fitPreview();
    };
    window.addEventListener("resize", onResize);
    fetch("/api/profiles")
      .then((response) => response.json())
      .then((data) => {
        setProfiles(data);
        profilesRef.current = data;
        const last = data.last && data.projects[data.last] ? data.last : "";
        setProfileName(last);
        if (last) applyProject(data.projects[last]);
        else applyProject({ title: "SIT DEFECT SUMMARY", role: "QA" });
      })
      .catch(() => showError("Project info could not be loaded."));
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const names = Object.keys(profiles.projects || {}).sort((a, b) => a.localeCompare(b));

  return (
    <>
      <aside>
        <a className="home" id="homeLink" href="/">← Home</a>
        <h1>Defect Studio</h1>
        <p className="lede">Start with the tracker. The project name is already filled in.</p>

        <label>1. Bug tracker</label>
        <div
          className={`drop${hot ? " hot" : ""}`}
          id="drop"
          onClick={() => fileRef.current?.click()}
          onDragOver={(event) => { event.preventDefault(); setHot(true); }}
          onDragLeave={() => setHot(false)}
          onDrop={(event) => {
            event.preventDefault();
            setHot(false);
            takeFile(event.dataTransfer.files[0]);
          }}
        >
          {dropMode === "reading" && <><b>{dropName}</b><br />Reading the workbook…</>}
          {dropMode === "ready" && <><b>{dropName}</b><br />Drop another file to replace it</>}
          {dropMode === "error" && <>Drop the Excel file here, or <b>browse</b></>}
          {dropMode === "idle" && <>Drop the Excel tracker here<br /><b>or browse for the file</b></>}
        </div>
        <input id="file" ref={fileRef} type="file" accept=".xlsx,.xlsm" className="hidden" onChange={() => takeFile(fileRef.current?.files?.[0])} />

        <div className="group">
          <h2>2. Project on the summary</h2>
          <label htmlFor="profile">Saved project</label>
          <select id="profile" value={profileName} onChange={(event) => {
            const name = event.target.value;
            setProfileName(name);
            const info = profilesRef.current.projects[name];
            if (info) applyProject(info);
            else applyProject({ title: "SIT DEFECT SUMMARY", role: "QA" });
            scheduleBuild();
          }}
          >
            <option value="">New project</option>
            {names.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>

          <label htmlFor="project">Project</label>
          <input id="project" autoComplete="off" value={form.project} onChange={(event) => onField("project", event.target.value)} />

          <div className="row">
            <div>
              <label htmlFor="environment">Environment</label>
              <input id="environment" autoComplete="off" value={form.environment} onChange={(event) => onField("environment", event.target.value)} />
            </div>
            <div>
              <label htmlFor="role">Role</label>
              <input id="role" autoComplete="off" value={form.role} onChange={(event) => onField("role", event.target.value)} />
            </div>
          </div>

          <label htmlFor="title">Report title</label>
          <input id="title" autoComplete="off" value={form.title} onChange={(event) => onField("title", event.target.value)} />

          <label htmlFor="preparedBy">Prepared by</label>
          <input id="preparedBy" autoComplete="off" value={form.preparedBy} onChange={(event) => onField("preparedBy", event.target.value)} />

          <label htmlFor="snapshot">Snapshot date</label>
          <input id="snapshot" type="date" value={form.snapshot} onChange={(event) => {
            snapshotTouched.current = true;
            onField("snapshot", event.target.value);
          }}
          />

          <label htmlFor="sheet">Sheet</label>
          <select id="sheet" value={sheetName} disabled={sheets.length === 0} onChange={(event) => {
            const name = event.target.value;
            sheetRef.current = name;
            setSheetName(name);
            const current = sheetsRef.current.find((item) => item.name === name);
            if (current) useSheet(current, current.columns || {});
            scheduleBuild();
          }}
          >
            {sheets.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
          </select>
        </div>

        <details id="columns" open={columnsOpen} onToggle={(event) => setColumnsOpen(event.currentTarget.open)}>
          <summary>Columns</summary>
          <div className="map" id="map">
            {COLUMN_LABELS.map(([key, label]) => (
              <label key={key}>
                {label}
                <select id={`col-${key}`} value={columns[key] || ""} onChange={(event) => {
                  const next = { ...columnsRef.current, [key]: event.target.value };
                  columnsRef.current = next;
                  setColumns(next);
                  scheduleBuild();
                }}
                >
                  <option value="">—</option>
                  {headers.map((header, index) => (
                    <option key={`${key}-${index}`} value={String(index)}>{header || `Column ${index + 1}`}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </details>

        <details>
          <summary>Paste project info</summary>
          <label htmlFor="paste">One field per line, such as Project: PAMB Issuance Dashboard</label>
          <textarea id="paste" placeholder={"Project:\nEnvironment:\nPrepared by:\nRole:\nTitle:"} onBlur={(event) => {
            const map = {
              project: "project",
              environment: "environment",
              title: "title",
              "prepared by": "preparedBy",
              "report title": "title",
              role: "role",
            };
            const next = { ...formRef.current };
            for (const line of event.target.value.split(/\r?\n/)) {
              const match = line.match(/^\s*([^:]+):\s*(.+)\s*$/);
              if (!match) continue;
              const field = map[match[1].trim().toLowerCase()];
              if (field) next[field] = match[2].trim();
            }
            formRef.current = next;
            setForm(next);
            scheduleBuild();
          }}
          />
        </details>

        {stats && (
          <div className="stats" id="stats">
            {[["Defects", stats.total], ["Open", stats.open], ["Closed", stats.closed], ["Open high", stats.high]].map(([label, value]) => (
              <div className="stat" key={label}><b>{value}</b><span>{label}</span></div>
            ))}
          </div>
        )}
        <p className={`alert${error ? "" : " hidden"}`} id="alert">{error}</p>
        <div className="actions">
          <button className="primary" id="pngBtn" type="button" disabled={!html || pngBusy} onClick={async () => {
            setPngBusy(true);
            setPngLabel("Preparing PNG…");
            showError("");
            try {
              const response = await fetch("/api/png", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token: tokenRef.current }),
              });
              if (!response.ok) {
                const data = await response.json();
                throw new Error(data.error || "The image could not be created.");
              }
              const blob = await response.blob();
              const link = document.createElement("a");
              link.href = URL.createObjectURL(blob);
              link.download = `${downloadRef.current}.png`;
              link.click();
              URL.revokeObjectURL(link.href);
            } catch (pngError) {
              showError(pngError.message);
            } finally {
              setPngBusy(false);
              setPngLabel("Download PNG");
            }
          }}
          >{pngLabel}</button>
          <button className="secondary" id="htmlBtn" type="button" disabled={!html} onClick={() => {
            const blob = new Blob([htmlRef.current], { type: "text/html" });
            const link = document.createElement("a");
            link.href = URL.createObjectURL(blob);
            link.download = `${downloadRef.current}.html`;
            link.click();
            URL.revokeObjectURL(link.href);
          }}
          >Download HTML</button>
        </div>
        <button className="texty" id="saveBtn" type="button" onClick={async () => {
          showError("");
          const response = await fetch("/api/profiles", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(formPayload()),
          });
          const data = await response.json();
          if (!response.ok) {
            showError(data.error || "The project could not be saved.");
            return;
          }
          profilesRef.current = data;
          setProfiles(data);
          setProfileName(data.last || "");
        }}
        >Save project info</button>
      </aside>
      <main>
        <div className={`empty${html ? " hidden" : ""}`} id="empty">
          <strong>Drop a tracker to see the summary.</strong>
          The project name is already PAMB Issuance Dashboard.
          <ol>
            <li>Drop the Excel file in the tracker box.</li>
            <li>Check the sheet if more than one is listed.</li>
            <li>Download PNG for the slide, or HTML to share.</li>
          </ol>
        </div>
        <div id="stage" ref={stageRef} className={html ? "" : "hidden"}>
          <iframe id="frame" title="Defect summary preview" ref={frameRef} srcDoc={html} onLoad={() => requestAnimationFrame(fitPreview)} />
        </div>
      </main>
    </>
  );
}
