export function Home() {
  return (
    <div className="page">
      <header className="hero">
        <div className="hero-inner">
          <div className="brand">
            <span className="mark">QA</span>
            <span>PAMB QA Tools</span>
          </div>
          <p className="eyebrow">Issuance Dashboard</p>
          <h1>Check the dashboard. Share the defect summary.</h1>
          <p className="lede">
            This project is the QA workspace for the PAMB Issuance Dashboard.
            One tool runs the test cases. The other turns the bug tracker into a single page you can download.
          </p>
        </div>
      </header>

      <main className="wrap">
        <section className="steps" aria-label="How the project works">
          <h2>How it works</h2>
          <ol>
            <li>
              <span className="n">1</span>
              <div>
                <strong>The library is already loaded</strong>
                <p>Summary, Regional, Recruitment, Leader Listing, and Agent Listing are in QA Workbench, with the V11 mockup.</p>
              </div>
            </li>
            <li>
              <span className="n">2</span>
              <div>
                <strong>Run a case and keep the result</strong>
                <p>The workbench opens the dashboard, follows the steps, and saves Pass or Fail in this browser.</p>
              </div>
            </li>
            <li>
              <span className="n">3</span>
              <div>
                <strong>Build the defect summary</strong>
                <p>Drop the SIT tracker. Defect Studio counts open, closed, and high defects, then downloads a PNG or HTML page.</p>
              </div>
            </li>
          </ol>
        </section>

        <section className="doors" aria-label="Open a tool">
          <a className="door main" href="/workbench.html">
            <div>
              <span className="kicker">Working stage</span>
              <h2>Run the test cases</h2>
              <p>Pick a page, run one case or the whole folder, and read Pass or Fail on the row.</p>
              <ul>
                <li>Functional, KPI, and execution folders</li>
                <li>Search, import a sample, or add a case</li>
                <li>Results stay in this browser</li>
              </ul>
            </div>
            <span className="go">Open workbench</span>
          </a>
          <a className="door" href="/defects.html">
            <div>
              <span className="kicker ready">Ready</span>
              <h2>Make the defect summary</h2>
              <p>The PAMB Issuance project, UAT, and the report title are already filled in.</p>
              <ul>
                <li>Drop the Excel tracker</li>
                <li>Check the sheet and the columns</li>
                <li>Download PNG for a slide, or HTML to share</li>
              </ul>
            </div>
            <span className="go">Open defect tool</span>
          </a>
        </section>

        <p className="note">Home, inside either tool, brings you back to this page.</p>
      </main>
    </div>
  );
}
