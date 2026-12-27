import { T, Chinese, useLabel } from "./language";
import { createRoot } from "react-dom/client";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  FolderOpen,
  UploadCloud,
  Rows3,
  CarFront,
  Ticket,
  FileWarning,
  Download,
  History,
  Settings2,
  Menu,
  Route,
  ShieldCheck,
} from "lucide-react";
import {
  db,
  create,
  clear,
  selectClaim,
  setBasis,type Basis,
  prefs,
  snapshot,
  type Settings,
  type Claim,
} from "./db";
import { backup, restore } from "./backup";
import { calculate } from "./calc";
import { Home } from "./Home";
import { Editor, Records, Missing, Badge } from "./Records";
import { Documents } from "./Documents";
import { browserKey } from "./Maps";
import "./styles.css";
const pages = [
  "Dashboard",
  "Manage claim",
  "Upload documents",
  "All records",
  "Self-drive claims",
  "Grab claims",
  "Missing documents",
  "Export & download",
  "Claim history",
  "Settings",
];
const icons = [
  LayoutDashboard,
  FolderOpen,
  UploadCloud,
  Rows3,
  CarFront,
  Ticket,
  FileWarning,
  Download,
  History,
  Settings2,
];
const fail = (e: unknown) =>
  alert(
    "Action failed. Check available memory and entered data. " +
      String(e).slice(0, 350),
  );
window.addEventListener("unhandledrejection", (e) => fail(e.reason));
function Preferences({ p,c }: { p: Settings;c:Claim }) {
  const [api, set] = useState(false);
  useEffect(() => {
    fetch(new URL("api/routes", document.baseURI))
      .then((r) => r.json())
      .then((o) => set(o.enabled))
      .catch(() => set(false));
  }, []);
  const change = (patch: Partial<Settings>) =>
    db.settings.update("prefs", patch);
  return (
    <article>
      <h3><T>Reimbursement distance</T></h3><p><T>Choose one source for this claim and new claims. Other claims keep their settings.</T></p><fieldset disabled={c.archived} className="actions">{(["Google Maps","Car odometer"] as Basis[]).map(v=><label key={v} className="btn"><input type="radio" name="distanceBasis" checked={c.basis===v} onChange={()=>setBasis(c.id,v)}/><T>{v}</T></label>)}</fieldset><p><T>Missing distances are excluded. No automatic fallback.</T></p><h3>Workspace preferences</h3>
      <p>
        Rate and currency changes apply to new claims only. No currency
        conversion is performed.
      </p>
      <div className="grid sm:grid-cols-2 gap-4 my-5">
        {(["rate", "threshold", "currency", "timezone", "name"] as const).map(
          (k) => (
            <label key={k}>
              {
                {
                  rate: "Rate per KM",
                  threshold: "Variance warning (KM)",
                  currency: "Currency code",
                  timezone: "Time zone",
                  name: "Default claim name · use {date}",
                }[k]
              }
              <input
                defaultValue={p[k]}
                type={typeof p[k] === "number" ? "number" : "text"}
                step=".01"
                min="0"
                onBlur={(ev) => {
                  const el = ev.target,
                    v = el.value.trim();
                  try {
                    if (
                      !v ||
                      !el.validity.valid ||
                      (k === "currency" && !/^[A-Z]{3}$/.test(v))
                    )
                      throw Error();
                    if (k === "timezone")
                      new Intl.DateTimeFormat("en", { timeZone: v });
                    void change({ [k]: typeof p[k] === "number" ? +v : v });
                  } catch {
                    el.value = String(p[k]);
                    alert("Enter a valid setting.");
                  }
                }}
              />
            </label>
          ),
        )}
        {(["date", "time", "unit"] as const).map((k) => (
          <label key={k}>
            {k} format
            <select
              value={p[k]}
              onChange={(e) => change({ [k]: e.target.value })}
            >
              {{
                date: ["DD Month YYYY"],
                time: ["24h", "12h"],
                unit: ["KM"],
              }[k].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <h3>Google Maps</h3>
      <p>
        Routes API · {api ? "Configured" : "Manual entry"} · Map & Places ·{" "}
        {browserKey ? "Configured" : "Disabled"}
      </p>
      <p>
        Only route requests and configured Maps services use Google. Uploaded
        documents stay in this browser.
      </p>
    </article>
  );
}
function App() {
  const [chinese, switchLanguage] = useState(() =>
    navigator.language.startsWith("zh"),
  );
  const [page, setPage] = useState(0),
    [menu, toggle] = useState(false),
    [rid, open] = useState(""),
    [job, progress] = useState(""),
    [saving, stage] = useState(""),
    [warning, warn] = useState("");
  const state = useLiveQuery(async () =>
    db.transaction(
      "r",
      [db.settings, db.claims, db.rows, db.docs],
      async () => {
        const p = await prefs(),
          claims = (await db.claims.toArray()).sort((a, b) =>
            b.created.localeCompare(a.created),
          ),
          c = claims.find((x) => x.id === p.active) || claims[0];
        if (!c) return;
        return { p, c, claims, ...(await snapshot(c.id)) };
      },
    ),
  );
  useEffect(() => {
    const update = (e: Event) => progress((e as CustomEvent).detail);
    window.addEventListener("job", update);
    create(true).catch(() =>
      warn("Unable to start a temporary session. Try a current browser."),
    );
    return () => window.removeEventListener("job", update);
  }, []);

  if (!state) return <p>{warning || "Opening workspace…"}</p>;
  const { p, c, claims, rows, docs } = state;
  const data = calculate(c, rows, docs, p.threshold),
    entry = data.entries.find((x) => x.r.id === rid);
  function go(i: number) {
    toggle(false);
    open("");
    setPage(i);
    window.scrollTo(0, 0);
  }
  const ctx = { p, c, cid: c.id, data, open };
  const edit = (patch: Partial<Claim>) => db.claims.update(c.id, patch);
  async function action(fn: () => Promise<unknown>) {
    try {
      stage("Preparing…");
      await fn();
    } catch (e) {
      fail(e);
    } finally {
      stage("");
    }
  }
  const backups = (
    <article>
      <h3>Claim backup</h3>
      <p>
        This session ends when you refresh, leave or close the page. Export a
        private backup with all originals. Import creates a separate claim.
      </p>
      <div className="actions">
        <button onClick={() => action(() => backup(c.id))}>
          Export claim backup
        </button>
        <label className="btn">
          Import backup
          <input
            hidden
            type="file"
            accept=".zip"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f)
                void action(async () => {
                  await restore(f);
                  go(0);
                });
              e.target.value = "";
            }}
          />
        </label>
      </div>
    </article>
  );
  return (
    <Chinese.Provider value={chinese}>
      <aside className={menu ? "visibleNav" : ""}>
        <div className="brand">
          <Route /> Wayfare
        </div>
        <small>WORKSPACE</small>
        {pages.map((label, i) => {
          const Icon = icons[i];
          return (
            <div key={label}>
              {i === 7 && <small>TOOLS</small>}
              <button
                className={i === page ? "selected" : ""}
                onClick={() => go(i)}
              >
                <Icon />
                <T>{label}</T>
                {i === 6 && !!data.issues.length && (
                  <b className="ml-auto">{data.issues.length}</b>
                )}
              </button>
            </div>
          );
        })}
        <div className="mt-auto pt-8">
          <ShieldCheck /> Temporary session
        </div>
      </aside>
      {menu && (
        <div
          className="fixed inset-0 bg-black/30 z-20"
          onClick={() => toggle(false)}
        />
      )}
      <main>
        <header>
          <button className="mobile" onClick={() => toggle(true)}>
            <Menu />
          </button>
          <h1>
            <T>{pages[page]}</T>
          </h1>
          <button
            aria-label="Language"
            onClick={() => switchLanguage(!chinese)}
          >
            {chinese ? "English" : "\u4e2d\u6587"}
          </button>
          <select
            aria-label="Active claim"
            className="ml-auto"
            value={c.id}
            onChange={(e) => {
              void selectClaim(e.target.value);
              open("");
            }}
          >
            {claims.map((a) => (
              <option key={a.id} value={a.id}>
                {a.archived ? "Archived · " : ""}
                {a.name} · {a.id.slice(0, 5)}
              </option>
            ))}
          </select>
        </header>
        <div className="content" key={c.id}>
          <div className="actions justify-between warn">
            <span>
              <strong>
                <T>{"Temporary session."}</T>
              </strong>{" "}
              <T>
                Export before you refresh, leave or close this page. All claims
                and files in this tab will be cleared.
              </T>
            </span>
            <button
              onClick={() => {
                if (
                  confirm(
                    "End this session and clear all claims, files and settings in this tab?",
                  )
                )
                  location.reload();
              }}
            >
              <T>{"End session"}</T>
            </button>
          </div>
          {warning && <p className="warn">{warning}</p>}
          {c.archived && (
            <article>
              Archived claim{" "}
              <button onClick={() => edit({ archived: false })}>
                Reopen claim
              </button>
            </article>
          )}
          {c.archived && [2, 3, 4, 5, 6].includes(page) ? null : page === 0 ? (
            <Home {...ctx} go={go} />
          ) : page === 1 ? (
            <>
              <article>
                <div className="actions">
                  <button
                    className="primary"
                    onClick={() => {
                      if (
                        confirm(
                          "Create a new claim? Your current claim stays in history.",
                        )
                      )
                        void create();
                    }}
                  >
                    + New claim
                  </button>
                  <button onClick={() => go(8)}>Continue existing claim</button>
                  <button onClick={() => go(7)}>Export claim</button>
                </div>
                <fieldset
                  disabled={c.archived}
                  className="grid sm:grid-cols-2 gap-4 my-5"
                >
                  {(["name", "person", "start", "end"] as const).map((k) => (
                    <label key={k}>
                      {
                        {
                          name: "Claim name",
                          person: "Claimant",
                          start: "Period start",
                          end: "Period end",
                        }[k]
                      }
                      <input
                        type={["start", "end"].includes(k) ? "date" : "text"}
                        defaultValue={c[k]}
                        onChange={(e) => edit({ [k]: e.target.value })}
                      />
                    </label>
                  ))}

                  <p>
                    Reference · {c.id}
                    <br />
                    {c.currency} {c.rate} / KM
                  </p>
                </fieldset>
                {!c.archived && (
                  <div className="actions">
                    <button onClick={() => edit({ archived: true })}>
                      Archive claim
                    </button>
                    <button className="danger" onClick={() => clear(c)}>
                      Clear claim
                    </button>
                  </div>
                )}
              </article>
              {backups}
            </>
          ) : page === 2 ? (
            <Documents {...ctx} />
          ) : page <= 5 ? (
            <Records page={page} {...ctx} />
          ) : page === 6 ? (
            <Missing {...ctx} />
          ) : page === 7 ? (
            <>
              <article>
                <h3>
                  <T>{"Download current claim"}</T>
                </h3>
                <p>
                  Totals use {c.basis} for mileage, linked tolls and actual Grab payments. ZIP includes the workbook, file
                  index and originals.
                </p>
                <div className="actions">
                  {["Excel", "CSV", "ZIP"].map((v) => (
                    <button
                      key={v}
                      className="primary"
                      disabled={!!saving}
                      onClick={() =>
                        action(async () => {
                          await (
                            await import("./export")
                          ).report(c.id, p, v, stage);
                        })
                      }
                    >
                      <Download />
                      {v}
                    </button>
                  ))}
                </div>
              </article>
              {backups}
            </>
          ) : page === 8 ? (
            <article>
              {claims.map((a) => (
                <div key={a.id} className="actions doc">
                  <div className="flex-1 min-w-40">
                    <strong>{a.name}</strong>
                    <p>
                      {a.person} · {a.id}
                    </p>
                  </div>
                  <Badge value={a.archived ? "Archived" : a.basis} />
                  <button
                    onClick={async () => {
                      await selectClaim(a.id);
                      go(0);
                    }}
                  >
                    Continue
                  </button>
                  {a.archived && (
                    <button className="danger" onClick={() => clear(a, true)}>
                      Delete archived claim
                    </button>
                  )}
                </div>
              ))}
            </article>
          ) : (
            <>
              <Preferences p={p} c={c} />
              {backups}
            </>
          )}
          <footer>
            Only files you choose to download remain available after this
            session.
          </footer>
        </div>
      </main>
      {entry && !c.archived && (
        <Editor {...ctx} key={rid} e={entry} close={() => open("")} />
      )}
      {(job || saving) && <div className="toast">{saving || job}</div>}
    </Chinese.Provider>
  );
}
// Do not restore a previous workspace from the browser back/forward cache.
window.addEventListener("pagehide", () => {
  document.documentElement.style.visibility = "hidden";
  db.close();
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});
createRoot(document.getElementById("root")!).render(<App />);
