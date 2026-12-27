import { heading } from "./grabTrip";
import { updateParent } from "./db";
import {
  db,
  atomic,
  id,
  make,
  hash,
  editable,
  type Kind,
  type Doc,
  type Row,
  type Fields,
} from "./db";
import { extract } from "./extract";
import { read } from "./read";
const jobs = new Set<string>();
let busy = false;
export const info = (message: string) =>
  window.dispatchEvent(new CustomEvent("job", { detail: message }));
export async function upload(
  cid: string,
  files: File[],
  kind: Kind,
  rid = "",
  parent = "",
  pin?: Doc["pin"],
) {
  const warnings: string[] = [];
  for (const [i, file] of files.entries()) {
    info("Saving " + (i + 1) + " / " + files.length + " · " + file.name);
    try {
      if (!/\.(pdf|jpe?g|png|webp|heic)$/i.test(file.name))
        throw Error("Unsupported file extension");
      if (pin && (!rid || kind !== "Grab"))
        throw Error("Choose a Grab trip first");
      const digest = await hash(file);
      const key = await atomic(async () => {
        const duplicate = await db.docs
          .where("[cid+hash]")
          .equals([cid, digest])
          .first();
        if (duplicate)
          throw Error(
            "Duplicate of " +
              duplicate.name +
              " · review in Upload Documents, record " +
              duplicate.rid.slice(0, 8),
          );
        await editable(cid);
        let r = rid
          ? await db.rows.get(rid)
          : make(cid, kind, kind === "Odometer" ? "" : parent);
        if (r?.parent && !(await db.rows.get(r.parent)))
          throw Error("Journey removed");
        if (!r || r.cid !== cid || (pin && r.type !== "Grab"))
          throw Error("Record unavailable");
        if (!rid) await db.rows.add(r);
        else await db.rows.update(rid, { status: "Needs Review", waiver: "" });
        if (r.parent)
          await db.rows.update(r.parent, { status: "Needs Review" });
        const d: Doc = {
          id: id(),
          name: file.name,
          size: file.size,
          mime: file.type,
          cid,
          hash: digest,
          rid: r.id,
          pin,
          attachmentOrder: pin
            ? 1 +
              (await db.docs.where("rid").equals(r.id).toArray()).reduce(
                (n, d) => Math.max(n, d.attachmentOrder || 0),
                0,
              )
            : undefined,
          status: pin ? "Completed" : "Pending",
          error: "",
          confidence: null,
          text: "",
          stamp: "",
          exif: "",
          auto: !rid && kind === "Other",
          exportName: "",
        };
        await db.files.add(file, d.id);
        await db.docs.add(d);
        return d.id;
      });
      if (!pin) jobs.add(key);
    } catch (e) {
      warnings.push(file.name + ": " + e);
    }
  }
  if (warnings.length) alert(warnings.join("\n"));
  if (!busy) info("");
  void run();
}
export function retry(...ids: string[]) {
  ids.forEach((k) => jobs.add(k));
  void run();
}
export async function applyResult(
  d: Doc,
  data: Pick<Doc, "text" | "stamp" | "exif" | "confidence">,
) {
  await atomic(async () => {
    const latest = await db.docs.get(d.id);
    if (!latest || latest.pin) return;
    const r = (await db.rows.get(latest.rid))!;
    const { type, f } = extract(
      data.text,
      latest.auto &&
        !(
          r.type === "Grab" &&
          (await db.docs.where("rid").equals(r.id).toArray()).some((d) => d.pin)
        )
        ? "Other"
        : r.type,
      d.name,
    );
    const values = { ...r.f };
    const refreshTrip =
      type === "Grab" &&
      r.type === "Grab" &&
      heading.test(data.text) &&
      !!latest.text &&
      latest.rid === d.rid;
    for (const k of Object.keys(f) as (keyof Fields)[])
      if (
        !r.locked.includes(k) &&
        (!values[k] ||
          (refreshTrip &&
            ["from", "to", "time", "arrival", "tripKm", "durationMin"].includes(
              k,
            )))
      )
        values[k] = f[k]!;
    const incompleteTrip =
      type === "Grab" &&
      heading.test(data.text) &&
      (!f.from ||
        !f.to ||
        !f.time ||
        !f.arrival ||
        !f.tripKm ||
        !f.durationMin);
    const review =
      (type === "Maps" && (!f.from || !f.to || !f.reading)) ||
      (type === "Toll" && (!f.date || !f.time || !f.amount)) ||
      !!f.source ||
      data.text.includes("[Digital display candidate") ||
      incompleteTrip ||
      type === "Other" ||
      (data.confidence !== null && data.confidence < 60) ||
      (!Object.keys(f).length && type !== "Maps");
    const failed = !data.text.replace(/\[Page \d+\]/g, "").trim();
    await db.docs.update(d.id, {
      ...data,
      status: failed ? "Failed" : review ? "Needs Review" : "Completed",
      error: failed
        ? "No readable text. Inspect original or retry."
        : data.text.includes("[Digital display candidate")
          ? "Check the suggested odometer reading and capture time against the original image before verification."
          : incompleteTrip
            ? "Check Your Trip against the receipt. Some venues, times or trip details could not be read."
            : review
              ? "Check document type and extracted fields."
              : "",
    });
    await db.rows.update(r.id, { type, f: values, status: "Needs Review" });
    if (r.parent) await updateParent(r, values);
    await db.claims.update(r.cid, { status: "Needs Review" });
  });
}
async function run() {
  if (busy) return;
  busy = true;
  try {
    while (jobs.size) {
      const key = [...jobs][0];
      jobs.delete(key);
      const abort = new AbortController();
      let timer: number | undefined;
      try {
        const d = await db.docs.get(key);
        if (!d || d.pin || !(await db.rows.get(d.rid))) continue;
        await atomic(async () => {
          await editable(d.cid);
          await db.docs.update(key, { status: "Processing", error: "" });
          await db.rows.update(d.rid, { status: "Needs Review" });
        });
        info(d.name + " · Reading");
        const data = await Promise.race([
          read(
            (await db.files.get(key))!,
            /\.pdf$/i.test(d.name),
            (p) => info(d.name + " · " + p),
            abort.signal,
            (await db.rows.get(d.rid))?.type,
          ),
          new Promise<never>((_, reject) => {
            timer = window.setTimeout(() => {
              abort.abort();
              reject(
                Error("Processing timed out. Retry or enter values manually."),
              );
            }, 180000);
          }),
        ]);
        await applyResult(d, data);
      } catch (e) {
        await db.docs.update(key, {
          status: "Failed",
          error:
            String(e) +
            " · Check for corruption, password protection or unsupported format.",
        });
      } finally {
        clearTimeout(timer);
      }
    }
  } finally {
    busy = false;
    info("");
  }
}
export async function remove(d: Doc) {
  if (
    !confirm(
      "Remove " +
        d.name +
        (d.pin
          ? " and its remark permanently?"
          : " permanently? Record fields will remain for review."),
    )
  )
    return;
  await atomic(async () => {
    await editable(d.cid);
    await db.docs.delete(d.id);
    await db.files.delete(d.id);
    await db.rows.update(d.rid, { status: "Needs Review" });
    const r = await db.rows.get(d.rid);
    if (r?.parent) await db.rows.update(r.parent, { status: "Needs Review" });
  });
}
export async function classify(
  d: Doc,
  r: Row,
  type: Kind,
  parent: string,
  target?: Row,
) {
  await atomic(async () => {
    await editable(r.cid);
    const separate = (await db.docs.where("rid").equals(r.id).count()) > 1;
    const current = await db.rows.get(r.id),
      dest = target && (await db.rows.get(target.id));
    if (
      !current ||
      (target && !dest) ||
      (await db.docs.get(d.id))?.rid !== r.id ||
      (parent && !(await db.rows.get(parent)))
    )
      throw Error("Record changed. Check links and retry.");
    if (type === "Odometer" && !target) parent = "";
    const next =
      dest ||
      (separate ? make(r.cid, type, parent) : { ...current, type, parent });
    await db.rows.put({ ...next, status: "Needs Review", waiver: "" });
    await db.docs.update(d.id, { auto: false, rid: next.id });
    if (r.id !== next.id) {
      await db.rows.update(r.id, { status: "Needs Review" });
    }
    for (const p of [r.parent, next.parent])
      if (p) await db.rows.update(p, { status: "Needs Review" });
  });
  if (d.text) await applyResult(d, d);
}
