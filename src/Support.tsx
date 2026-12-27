import { T, Chinese, useLabel } from "./language";
import { add, atomic, db, editable, save, type Row } from "./db";
import { odo, type Entry } from "./calc";
import { Attach } from "./Documents";
import { Input } from "./Input";
import { when, cash, type PageContext } from "./Records";

type Role = "Departure" | "Return" | "Toll" | "Maps";
const purposes = [
  "Home to workplace",
  "Workplace to home",
  "Work-related travel",
];
export function Purpose({ r }: { r: Row }) {
  const labelText = useLabel();
  return (
    <label>
      <T>{"Purpose"}</T>
      <select
        aria-label={labelText("Purpose")}
        value={r.f.purpose}
        onChange={(e) => save(r, {}, { purpose: e.target.value })}
      >
        <option value="">
          <T>{"Choose purpose"}</T>
        </option>
        {r.f.purpose && !purposes.includes(r.f.purpose) && (
          <option>{r.f.purpose}</option>
        )}
        {purposes.map((v) => (
          <option key={v} value={v}>
            <T>{v}</T>
          </option>
        ))}
      </select>
    </label>
  );
}

async function link(drive: Row, role: Role, previous: string, next: string) {
  const single = role === "Departure" || role === "Return";
  await atomic(async () => {
    await editable(drive.cid);
    const journey = await db.rows.get(drive.id);
    if (!journey || journey.type !== "Drive" || journey.cid !== drive.cid)
      throw Error("Journey unavailable");
    const existing = (
      await db.rows.where("parent").equals(journey.id).toArray()
    ).filter((r) => r.type === role);
    const old = existing.find((x) => x.id === previous);
    if (
      (previous && !old) ||
      (single && next && existing.some((x) => x.id !== previous))
    )
      throw Error("Evidence changed. Check the current selection.");
    const item = next ? await db.rows.get(next) : undefined;
    if (
      next &&
      (!item ||
        item.parent ||
        item.cid !== journey.cid ||
        !(single ? odo(item) : item.type === role) ||
        !(await db.docs.where("rid").equals(next).count()))
    )
      throw Error("Document unavailable or already linked.");
    const change = JSON.stringify({
      at: new Date(),
      journey: journey.id,
      role,
      previous,
      next,
    });
    if (old)
      await db.rows.update(old.id, {
        parent: "",
        status: "Needs Review",
        history: [...old.history, change],
      });
    if (item) {
      await db.rows.update(item.id, {
        parent: journey.id,
        type: role,
        status: "Needs Review",
        history: [...item.history, change],
      });
      await db.docs.where("rid").equals(item.id).modify({ auto: false });
    }
    const f = { ...journey.f };
    if (role === "Departure") {
      for (const k of ["date", "time"] as const)
        if (!journey.locked.includes(k)) {
          if (item?.f[k]) f[k] = item.f[k];
          else if (old && f[k] === old.f[k]) f[k] = "";
        }
    }
    await db.rows.update(journey.id, {
      f,
      status: "Needs Review",
      history: [...journey.history, change],
    });
  });
}

export function Support({ r, ctx }: { r: Row; ctx: PageContext }) {
  const labelText = useLabel();
  const entries = ctx.data.entries;
  const linked = entries.filter((x) => x.r.parent === r.id);
  const free = entries.filter(
    (x) =>
      !x.r.parent &&
      x.files.length &&
      !x.files.some((d) => ["Pending", "Processing"].includes(d.status)),
  );
  const photos = free.filter(
    (x) => odo(x.r) && x.files.length === 1 && !/\.pdf$/i.test(x.files[0].name),
  );
  const describe = (e: Entry) =>
    [
      when(e.r, ctx.p),
      e.toll ? cash(ctx.c, e.amount) : e.r.f.reading && e.r.f.reading + " KM",
      e.files[0]?.name || "Missing file",
      e.r.id.slice(0, 5),
    ]
      .filter(Boolean)
      .join(" · ");
  function picker(role: Role, label: string, items: Entry[]) {
    const single = role === "Departure" || role === "Return";
    const current = linked.filter((x) => x.r.type === role);
    const selected = single && current.length === 1 ? current[0] : undefined;
    return (
      <div className="min-w-0">
        <label>
          <T>{label}</T>
          <select
            className="w-full"
            aria-label={labelText(label)}
            value={selected?.r.id || ""}
            disabled={single && current.length > 1}
            onChange={(ev) =>
              link(r, role, selected?.r.id || "", ev.target.value)
            }
          >
            <option value="">
              <T>
                {selected
                  ? "Unlink photo"
                  : items.length
                    ? "Choose an uploaded document"
                    : "No available uploads"}
              </T>
            </option>
            {selected && (
              <option value={selected.r.id}>{describe(selected)}</option>
            )}
            {items.map((x) => (
              <option key={x.r.id} value={x.r.id}>
                {describe(x)}
              </option>
            ))}
          </select>
        </label>
        {role === "Toll" && current.length > 0 && (
          <p>
            <T>Check each receipt and correct any errors below.</T>
          </p>
        )}
        {current.map((x) => (
          <div key={x.r.id} className="actions text-sm">
            {x.toll ? (
              <fieldset className="w-full grid gap-2 grid-cols-2 rounded-lg p-3 border border-slate-200">
                <legend>{x.files[0]?.name || "Toll receipt"}</legend>
                {(["date", "time", "amount"] as const).map((k) => (
                  <label key={k} className={k === "amount" ? "col-span-2" : ""}>
                    <T>
                      {k === "date"
                        ? "Receipt date"
                        : k === "time"
                          ? "Receipt time"
                          : "Receipt total"}
                    </T>
                    {k === "amount" ? " (" + ctx.c.currency + ")" : ""}
                    <Input
                      type={k === "amount" ? "number" : k}
                      min={k === "amount" ? 0 : undefined}
                      step={k === "amount" ? ".01" : undefined}
                      value={x.r.f[k]}
                      onChange={(ev) => save(x.r, {}, { [k]: ev.target.value })}
                    />
                  </label>
                ))}
              </fieldset>
            ) : (
              <span>{describe(x)}</span>
            )}
            <button onClick={() => ctx.open(x.r.id)}>
              <T>{"Review"}</T>
            </button>
            <button onClick={() => link(r, role, x.r.id, "")}>
              <T>{"Unlink"}</T>
            </button>
          </div>
        ))}
        {(!single || !current.length) && (
          <Attach
            cid={r.cid}
            parent={r.id}
            type={role}
            label={
              {
                Departure: "+ Departure photo",
                Return: "+ Arrival photo",
                Maps: "+ Maps screenshot",
                Toll: "+ Toll receipt",
              }[role]
            }
          />
        )}
      </div>
    );
  }
  const start = linked.find((x) => x.r.type === "Departure")?.r;
  const end = linked.find((x) => x.r.type === "Return")?.r;
  return (
    <>
      <h3>
        <T>{"Odometer photos"}</T>
      </h3>
      <p>
        <T>
          {
            "Choose the starting photo to fill the journey date and time. Manually edited values stay in place."
          }
        </T>
      </p>
      <div className="grid sm:grid-cols-2 gap-4">
        {picker("Departure", "Departure photo", photos)}
        {picker("Return", "Arrival photo", photos)}
      </div>
      {start?.f.date &&
        start.f.time &&
        (r.f.date !== start.f.date || r.f.time !== start.f.time) && (
          <button
            onClick={() =>
              save(r, {}, { date: start.f.date, time: start.f.time })
            }
          >
            Use departure date and time · {when(start, ctx.p)}
          </button>
        )}
      {start?.f.date &&
        start.f.time &&
        end?.f.date &&
        end.f.time &&
        end.f.date + end.f.time < start.f.date + start.f.time && (
          <p className="warn">
            <T>{"Arrival precedes departure. Check the selected photos."}</T>
          </p>
        )}
      <div className="grid sm:grid-cols-2 gap-4 mt-4">
        <div>
          {picker(
            "Toll",
            "Add toll receipt (optional)",
            free.filter((x) => x.toll),
          )}
          <button onClick={() => add(r.cid, "Toll", r.id).then(ctx.open)}>
            <T>{"Log missing toll"}</T>
          </button>
        </div>
        <div>
          {picker(
            "Maps",
            "Google Maps evidence",
            free.filter((x) => x.r.type === "Maps"),
          )}
          <label>
            <T>{"Saved Google Maps URL"}</T>
            <Input
              type="url"
              placeholder="https://maps.app.goo.gl/…"
              value={r.f.url}
              onChange={(e) => save(r, {}, { url: e.target.value })}
            />
          </label>
        </div>
      </div>
    </>
  );
}
