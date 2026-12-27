import { T, Chinese, useLabel } from "./language";
import { englishDate } from "./dates";
import { Attachments } from "./LocationNotes";
import { Support, Purpose } from "./Support";
import { Input } from "./Input";
import { useState } from "react";
import {
  add,
  save,

  db,
  atomic,
  editable,
  type Fields,
  type Row,
  type Settings,
  type Claim,
} from "./db";
import { num,odo, source, title, type Entry } from "./calc";
import { Routes } from "./Maps";
import { DocumentCard, Attach, type Context } from "./Documents";
export const cash = (c: Claim, v: number | null) =>
  v === null
    ? "—"
    : (c.currency === "MYR" ? "RM " : c.currency + " ") + v.toFixed(2);
export function dateLabel(date: string, p: Settings) {
  return englishDate(date);
}
export function when(r: Row, p: Settings) {
  const { date, time } = r.f;
  return (
    (dateLabel(date, p) || "—") +
    " " +
    (time && p.time === "12h"
      ? new Date("2000-01-01T" + time).toLocaleTimeString("en-US", {
          hour: "numeric",
          minute: "2-digit",
        })
      : time)
  );
}
export function Badge({ value }: { value: string }) {
  return (
    <span className={"badge " + value}>
      <T>{value}</T>
    </span>
  );
}
export function Table({
  entries,
  showNotes = false,
  open,
  p,
  c,
}: {
  entries: Entry[];
  showNotes?: boolean;
  open: Context["open"];
  p: Settings;
  c: Claim;
}) {
  if (!entries.length)
    return (
      <div className="empty">
        <T>
          {"No records yet. Add a journey or upload a receipt to get started."}
        </T>
      </div>
    );
  return (
    <div className="overflow-auto">
      <table>
        <thead>
          <tr>
            {[
              "Date & time",
              "Category",
              "Details",
              "Amount / KM",
              ...(showNotes ? ["Remarks", "Attachments"] : []),
              "Status",
              "",
            ].map((k) => (
              <th key={k}>
                <T>{k}</T>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {entries.map(({ r, drive, distance, amount, missing, files, children }) => (
            <tr key={r.id}>
              <td>{when(r, p)}</td>
              <td>
                <T>
                  {r.type === "Return"
                    ? "Arrival"
                    : r.type === "Drive"
                      ? "Journey"
                      : r.type}
                </T>
                {drive&&!children.length&&<p><T>Unassigned</T></p>}{!drive && r.type !== "Grab" && (
                  <p>
                    <T>{r.parent ? "Linked" : "Unassigned"}</T>
                  </p>
                )}
              </td>
              <td>
                {drive
                  ? [r.legs[0]?.from, ...r.legs.map((l) => l.to)].join(" → ")
                  : [r.f.from, r.f.to].filter(Boolean).join(" → ") ||
                    files[0]?.name ||
                    r.id.slice(0, 8)}
                {r.type === "Grab" && (
                  <p>
                    {[
                      r.f.arrival && "Arrival " + r.f.arrival,
                      r.f.tripKm && r.f.tripKm + " KM",
                      r.f.durationMin && r.f.durationMin + " min",
                    ]
                      .filter(Boolean)
                      .join(" \u00b7 ")}
                  </p>
                )}
              </td>
              <td>
                {drive
                  ? (distance ?? "—") + " KM"
                  : odo(r) || r.type === "Maps"
                    ? (r.f.reading || "—") + " KM"
                    : cash(c, amount)}
              </td>
              {showNotes && (
                <>
                  <td className="whitespace-pre-wrap min-w-40">
                    {[
                      r.f.remarks,
                      ...files
                        .filter((d) => d.pin)
                        .map((d, i) => i + 1 + ". " + (d.remark || d.name)),
                    ]
                      .filter(Boolean)
                      .join("\n") || "-"}
                  </td>
                  <td>
                    <button onClick={() => open(r.id)}>
                      {files.filter((d) => d.pin).length || "Add files"}
                    </button>
                  </td>
                </>
              )}
              <td>
                <Badge
                  value={
                    files.find((d) =>
                      [
                        "Processing",
                        "Pending",
                        "Failed",
                        "Needs Review",
                      ].includes(d.status),
                    )?.status ||
                    (missing.some((m) => m.label !== "Linked journey")
                      ? "Missing"
                      : missing.length
                        ? "Ready to link"
                        : "Complete")
                  }
                />
              </td>
              <td>
                <button onClick={() => open(r.id)}>
                  <T>{"Edit"}</T>
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export type PageContext = Context & { p: Settings; c: Claim };
export function Records({ page, ...ctx }: PageContext & { page: number }) {
  if (page === 4) return <SelfDrive {...ctx} />;
  const entries = page === 5 ? ctx.data.grabs : ctx.data.records;
  const sorted = entries.filter((x) => x.r.f.date && x.r.f.time),
    unsorted = entries.filter((x) => !sorted.includes(x));
  return (
    <article>
      <div className="actions">
        {page !== 5 && (
          <button
            className="primary"
            onClick={() => add(ctx.cid, "Drive").then(ctx.open)}
          >
            <T>{"+ New journey"}</T>
          </button>
        )}
        {page !== 4 && (
          <button onClick={() => add(ctx.cid, "Grab").then(ctx.open)}>
            <T>+ Grab trip</T>
          </button>
        )}
        <Attach
          cid={ctx.cid}
          type={page === 5 ? "Grab" : "Other"}
          label="Upload documents"
        />
      </div>
      {(sorted.length > 0 || !entries.length) && (
        page===3?<TripTable {...ctx} entries={sorted}/>:<Table {...ctx} entries={sorted} showNotes/>
      )}
      {!!unsorted.length && (
        <>
          <h3>
            <T>{"Unsorted · missing date or time"}</T>
          </h3>
          {page===3?<TripTable {...ctx} entries={unsorted}/>:<Table {...ctx} entries={unsorted} showNotes/>}
        </>
      )}
    </article>
  );
}
export function Missing(ctx: PageContext) {
  return (
    <article>
      <h3>
        {ctx.c.name} · {ctx.data.issues.length} outstanding
      </h3>
      {ctx.data.issues.map(({ r, label, kind }, i) => (
        <div key={i} className="doc">
          <div className="actions">
            <div className="flex-1 min-w-44">
              <strong>
                Missing{" "}
                {label.replace(
                  "Return odometer photograph",
                  "arrival odometer photograph",
                )}
              </strong>
              <p>
                {title(r)} · {(r.parent || r.id).slice(0, 8)} · {r.f.remarks}
              </p>
            </div>
            {kind && (
              <Attach
                type={kind}
                cid={ctx.cid}
                {...(r.type === "Drive" ? { parent: r.id } : { rid: r.id })}
              />
            )}
            <button onClick={() => ctx.open(r.id)}>
              <T>{"Review"}</T>
            </button>
          </div>
        </div>
      ))}
    </article>
  );
}
const labels: Record<keyof Fields, string> = {
  date: "Date",
  time: "Time",
  arrival: "Arrival time",
  tripKm: "Trip distance (KM)",
  durationMin: "Duration (minutes)",
  from: "From",
  to: "To",
  reading: "Odometer (KM)",
  fare: "Trip fare",
  toll: "Itemised toll",
  other: "Other charges",
  discount: "Discount",
  amount: "Actual total paid",
  method: "Payment method",
  ref: "Receipt reference",
  purpose: "Purpose",
  reason: "Manual adjustment reason",
  url: "Saved Google Maps URL",
  remarks: "Remarks",
  unit: "Reading unit",
  source: "Source",
};
export function Editor({
  e,
  close,
  ...ctx
}: PageContext & { e: Entry; close: () => void }) {
  const labelText = useLabel();
  const { r, drive, grab, toll, files } = e;
  const [show, set] = useState(false);
  const fields: (keyof Fields)[] = ["date", "time"];
  if (drive) fields.push("purpose");
  if (grab)
    fields.push(
      "from",
      "to",
      "arrival",
      "tripKm",
      "durationMin",
      "fare",
      "toll",
      "other",
      "discount",
      "amount",
      "method",
      "ref",
    );
  if (toll) fields.push("amount");
  if (r.type === "Maps") fields.push("from", "to", "reading");
  if (odo(r)) fields.push("reading", "unit");
  if (!grab && (!toll || !files.length || r.f.remarks)) fields.push("remarks");
  const children = ctx.data.entries.filter((x) => x.r.parent === r.id);
  const parent = ctx.data.drives.find((x) => x.r.id === r.parent);

  async function discard() {
    if (!confirm("Permanently remove this empty record?")) return;
    await atomic(async () => {
      await editable(r.cid);
      if (
        (await db.docs.where("rid").equals(r.id).count()) ||
        (await db.rows.where("parent").equals(r.id).count())
      )
        throw Error("Detach files and child records first.");
      await db.rows.delete(r.id);
      if (r.parent) await db.rows.update(r.parent, { status: "Needs Review" });
    });
    close();
  }
  return (
    <div className="overlay">
      <article className="panel">
        <div className="actions sticky top-0 bg-white z-10 py-2">
          <h2 className="flex-1">
            <T>
              {r.type === "Drive"
                ? "Self-drive journey"
                : r.type === "Return"
                  ? "Arrival photo"
                  : r.type}
            </T>
          </h2>
          
          <button onClick={close}>
            <T>{"Done"}</T>
          </button>
        </div>
        <p>
          Record {r.id} · <T>Changes last only in this session</T>
        </p>
        {parent && (
          <button onClick={() => ctx.open(r.parent)}>
            ← {title(parent.r)}
          </button>
        )}
        {e.missing.length > 0 && (
          <p className="warn">
            <T>Missing</T> ·{" "}
            {e.missing
              .map((m) =>
                labelText(
                  m.label.replace(
                    "Return odometer photograph",
                    "arrival odometer photograph",
                  ),
                ),
              )
              .join(", ")}
          </p>
        )}
        {e.warnings.map((w) => (
          <p key={w} className="warn">
            <T>{w}</T>
          </p>
        ))}
        {grab && (
          <h3>
            <T>Your Trip</T>
          </h3>
        )}
        <div className="grid sm:grid-cols-2 gap-3 my-4">
          {fields.map((k) => {
            if (k === "purpose") return <Purpose key={k} r={r} />;
            const numeric = [
              "tripKm",
              "durationMin",
              "fare",
              "toll",
              "other",
              "discount",
              "reading",
              "amount",
            ].includes(k);
            return (
              <label key={k}>
                <T>
                  {grab && k === "time"
                    ? "Pickup time"
                    : grab && k === "from"
                      ? "Pickup venue"
                      : grab && k === "to"
                        ? "Arrival venue"
                        : r.type === "Maps" && k === "from"
                          ? "Origin"
                          : r.type === "Maps" && k === "to"
                            ? "Destination"
                            : r.type === "Maps" && k === "reading"
                              ? "Google Maps distance (KM)"
                              : toll && k === "from"
                                ? "Toll location"
                                : toll && k === "amount"
                                  ? "Toll amount"
                                  : labels[k]}
                </T>
                <Input
                  type={
                    numeric
                      ? "number"
                      : k === "date" || k === "time"
                        ? k
                        : k === "arrival"
                          ? "time"
                          : "text"
                  }
                  min={numeric ? 0 : undefined}
                  step={numeric ? ".01" : undefined}
                  value={r.f[k] ?? ""}
                  onChange={(ev) => {
                    const v = ev.target.value;
                    void save(r, {}, { [k]: v });
                  }}
                />
              </label>
            );
          })}
        </div>
        {drive && (
          <>
            <Support r={r} ctx={ctx} />
            <Routes r={r} evidence={e.children} />
            {ctx.c.basis==="Google Maps"&&<label className="actions">
              <input
                type="checkbox"
                checked={r.oneWay}
                onChange={(ev) => save(r, { oneWay: ev.target.checked })}
              />
              <T>{"One way · arrival photo optional"}</T>
            </label>}
            <section>
              <h3>
                <T>{"Distance check"}</T>
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <div data-testid="odo-distance">
                  <T>Car odometer</T>
                  <strong className="block text-xl">
                    {e.delta ?? "\u2014"} KM
                  </strong>
                  <p>
                    {e.end ?? "\u2014"} - {e.start ?? "\u2014"}
                  </p>
                </div>
                <div data-testid="maps-distance">
                  Google Maps
                  <strong className="block text-xl">
                    {e.km ?? "\u2014"} KM
                  </strong>
                  <p>
                    
                  </p>
                </div>
              </div>
              <p>
                <T>{ctx.c.basis}</T> ({e.distance??"-"} KM) <T>Mileage</T> {cash(ctx.c, e.amount)} at {ctx.c.rate}/KM
                including fuel
              </p>
              <p>
                <T>Variance</T> {e.gap ?? "—"} KM
              </p>
              <p>
                <T>Tolls</T>{" "}
                {cash(ctx.c, e.tollTotal)} ·
                <T>Journey total</T>{" "}
                {cash(ctx.c, e.claimAmount)}
              </p>
            </section>
            {!!children.length && (
              <details>
                <summary>Linked records ({children.length})</summary>
                <Table entries={children} {...ctx} />
              </details>
            )}
          </>
        )}
        {(drive || r.type === "Maps") && (
          <label>
            Optional route evidence waiver · enter policy explanation only when
            permitted
            <Input
              value={r.waiver}
              onChange={(ev) => save(r, { waiver: ev.target.value })}
            />
          </label>
        )}
        {odo(r) && (
          <p>
            <T>Timestamp source</T> · <T>{source(r)}</T>.{" "}
            <T>Verify the visible watermark independently of EXIF.</T>
          </p>
        )}
        {grab && (
          <p>
            <T>
              Only actual total paid is reimbursable. Itemised charges are
              included once.
            </T>
          </p>
        )}
        {grab && <Attachments r={r} files={files} />}
        {!drive && (
          <>
            {grab && (
              <h3>
                <T>Grab receipt</T>
              </h3>
            )}
            {toll && files.length ? (
              <Attach
                cid={r.cid}
                type="Toll"
                parent={r.parent}
                label="+ More toll receipts"
              />
            ) : (
              <Attach
                cid={r.cid}
                type={r.type}
                rid={r.id}
                label={
                  grab
                    ? files.some((d) => !d.pin)
                      ? "Attach receipt page"
                      : "Upload missing receipt"
                    : files.length
                      ? "Attach additional evidence"
                      : "Upload missing document"
                }
              />
            )}
            {files
              .filter((d) => !d.pin)
              .map((d) => (
                <DocumentCard {...ctx} r={r} key={d.id} d={d} />
              ))}
          </>
        )}
        <div className="actions">
          {!files.length && !children.length && (
            <button className="danger" onClick={discard}>
              <T>{"Delete record"}</T>
            </button>
          )}
        </div>
        <button onClick={() => set(!show)}>
          Change history ({r.history.length})
        </button>
        {show && <pre>{r.history.join("\n")}</pre>}
      </article>
    </div>
  );
}
function SelfDrive(ctx: PageContext) {
  const docs = ctx.data.entries.filter((e) => !e.grab && !e.drive);
  const sorted = docs.filter((e) => e.r.f.date && e.r.f.time),
    rest = docs.filter((e) => !e.r.f.date || !e.r.f.time);
  return (
    <>
      <article>
        <h3>
          <T>{"Supporting documents"}</T>
        </h3>
        <p>
          <T>
            {
              "Upload photos in any order. Check dates, times and readings before linking them to a journey."
            }
          </T>
        </p>
        <div className="actions">
          <Attach cid={ctx.cid} type="Odometer" label="+ Odometer photos" />
          <Attach cid={ctx.cid} type="Toll" label="+ Toll receipts" />
          <Attach cid={ctx.cid} type="Maps" label="+ Maps screenshots" />
        </div>
        {!!sorted.length && <Table entries={sorted} {...ctx} />}
        {!!rest.length && (
          <>
            <h3>
              <T>{"Unsorted · missing date or time"}</T>
            </h3>
            <Table entries={rest} {...ctx} />
          </>
        )}
      </article>
      <article>
        <div className="actions justify-between">
          <h3>
            <T>{"Journeys"}</T>
          </h3>
          <button
            className="primary"
            onClick={() => add(ctx.cid, "Drive").then(ctx.open)}
          >
            <T>{"+ New journey"}</T>
          </button>
        </div>
        <Table entries={ctx.data.drives} {...ctx} />
      </article>
    </>
  );
}

function TripTable({entries,c,p,open}:PageContext&{entries:Entry[]}){
if(!entries.length)return <p><T>No trips yet. Link documents to a self-drive journey or add a Grab trip.</T></p>
return <div className="overflow-auto"><table><thead><tr>{["Departure","Arrival","Category","Car odometer","Google Maps","Variance","Claim distance","Tolls","Total",""].map(h=><th key={h}><T>{h}</T></th>)}</tr></thead><tbody>
{entries.map(e=>{
const {r,drive}=e
const arrival=drive?e.arrival:r
return <tr key={r.id}>
<td><strong>{drive?r.legs[0].from||"—":r.f.from||"—"}</strong><p>{when(r,p)}</p>{drive&&e.start!==null&&<small>{e.start} KM</small>}</td>
<td><strong>{drive?r.legs.at(-1)?.to||"—":r.f.to||"—"}</strong><p>{drive?(arrival?when(arrival,p):"—"):r.f.arrival||"—"}</p>{drive&&e.end!==null&&<small>{e.end} KM</small>}</td>
<td><T>{drive?"Self-drive":"Grab"}</T>{drive&&<p><T>{r.f.purpose}</T></p>}</td>
{[e.delta,e.km,e.gap,e.distance].map((n,i)=><td key={i}>{n===null?"—":n+" KM"}{drive&&i===3&&<p><T>{c.basis}</T></p>}</td>)}
<td>{drive?cash(c,e.tollTotal):cash(c,num(r.f.toll))}</td><td><strong>{cash(c,e.claimAmount)}</strong>{e.amount===null&&<p><T>Incomplete</T></p>}</td>
<td><button onClick={()=>open(r.id)}><T>Edit</T></button></td></tr>})}
</tbody></table></div>}