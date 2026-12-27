import { englishDate } from "./dates";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import Dexie, { type Table } from "dexie";
import { z } from "zod";
export const id = () => crypto.randomUUID() as string;
const s = z.string(),
  n = z.number().nonnegative().max(1e10),
  uid = s.uuid();
export const categories = [
  "Other",
  "Odometer",
  "Departure",
  "Return",
  "Maps",
  "Toll",
  "Grab",
] as const;
export const kind = z.enum([...categories, "Drive"]);
export type Kind = z.infer<typeof kind>;
export const states = [
  "Needs Review",
  "Verified",
  "Approved",
  "Rejected",
] as const;
export const fields = z.object({
  date: s,
  time: s,
  arrival: s.default(""),
  tripKm: s.default(""),
  durationMin: s.default(""),
  from: s,
  to: s,
  purpose: s,
  reading: s,
  amount: s,
  fare: s,
  toll: s,
  other: s,
  discount: s,
  method: s,
  ref: s,
  remarks: s,
  reason: s,
  url: s,
  source: s,
  unit: s,
});
export type Fields = z.infer<typeof fields>;
export const empty = () =>
  Object.fromEntries(Object.keys(fields.shape).map((k) => [k, ""])) as Fields;
export const leg = z.object({
  from: s,
  to: s,
  km: s,
  seconds: s,
  line: s,
  retrieved: s,
});
export type Leg = z.infer<typeof leg>;
export const blank = (): Leg => ({
  from: "",
  to: "",
  km: "",
  seconds: "",
  line: "",
  retrieved: "",
});
export const row = z.object({
  id: uid,
  cid: uid,
  parent: s,
  type: kind,
  status: z.enum(states),
  f: fields,
  locked: z.array(fields.keyof()),
  legs: z.array(leg),
  oneWay: z.boolean(),
  waiver: s,
  history: z.array(s),
});
export type Row = z.infer<typeof row>;
export function make(cid: string, type: Kind, parent = ""): Row {
  return {
    cid,
    type,
    parent,
    id: id(),
    status: "Needs Review",
    f: empty(),
    locked: [],
    legs: type === "Drive" ? [blank()] : [],
    oneWay: false,
    waiver: "",
    history: [],
  };
}
export const basis=z.enum(['Google Maps','Car odometer']);export type Basis=z.infer<typeof basis>;
export const claim = z.object({
  id: uid,
  name: s,
  person: s,
  start: s,
  end: s,
  rate: n,
basis:basis.default('Google Maps'), archived: z.boolean(),
  status: z.enum(["Pending", ...states]),
  created: s,
  currency: s,
});
export type Claim = z.infer<typeof claim>;
export const doc = z.object({
  id: uid,
  cid: uid,
  rid: uid,
  name: s,
  size: n,
  mime: s,
  hash: s.regex(/^[a-f0-9]{64}$/),
  status: z.enum([
    "Pending",
    "Processing",
    "Completed",
    "Failed",
    "Needs Review",
  ]),
  error: s,
  text: s,
  confidence: z.number().nullable(),
  exif: s,
  stamp: s,
  exportName: s,
  auto: z.boolean(),
  pin: z.enum(["Pickup", "Destination", "Attachment"]).optional(),
  remark: z.string().optional(),
  attachmentOrder: z.number().int().nonnegative().optional(),
});
export type Doc = z.infer<typeof doc>;
export const defaults = {
basis:'Google Maps' as Basis,rate: 0.7,
  currency: "MYR",
  timezone: "Asia/Kuala_Lumpur",
  threshold: 10,
  date: "DD Month YYYY",
  time: "24h",
  name: "Travel claim · {date}",
  unit: "KM",
  active: "",
};
export type Settings = typeof defaults;
class Store extends Dexie {
  claims!: Table<Claim, string>;
  rows!: Table<Row, string>;
  docs!: Table<Doc, string>;
  files!: Table<Blob, string>;
  settings!: Table<Settings, string>;
  constructor() {
    // A private in-memory factory, never the browser-backed IndexedDB.
    super("session-" + id(), { indexedDB: new IDBFactory(), IDBKeyRange });
    this.version(1).stores({
      claims: "id",
      rows: "id,cid,parent",
      docs: "id,cid,rid,&[cid+hash]",
      files: "",
      settings: "",
    });
  }
}
export const db = new Store();
export const prefs = async () => (await db.settings.get("prefs")) || defaults;
export const today = (tz: string) =>
  new Date().toLocaleDateString("sv-SE", { timeZone: tz });
export function atomic<T>(fn: () => Promise<T>) {
  return db.transaction("rw", db.tables, fn);
}
export const selectClaim = (active: string) =>
  db.settings.update("prefs", { active });
export async function create(first = false) {
  await atomic(async () => {
    const p = await prefs();
    if (first && (await db.claims.count())) return;
    const c: Claim = {
      id: id(),
      name: p.name.replace("{date}", englishDate(today(p.timezone))),
      person: "",
      start: "",
      end: "",
      rate: p.rate,basis:p.basis,
      currency: p.currency,
      archived: false,
      status: "Pending",
      created: new Date().toISOString(),
    };
    await db.claims.add(c);
    await db.settings.put({ ...p, active: c.id }, "prefs");
  });
}
export async function clear(c: Claim, remove = false) {
  if (
    !confirm(
      remove
        ? "Permanently delete this archived claim and all files?"
        : "Permanently clear all records and files in " + c.name + "?",
    )
  )
    return;
  await atomic(async () => {
    await db.files.bulkDelete(
      await db.docs.where("cid").equals(c.id).primaryKeys(),
    );
    for (const t of [db.docs, db.rows])
      await t.where("cid").equals(c.id).delete();
    if (remove) {
      await db.claims.delete(c.id);
      if ((await prefs()).active === c.id)
        await selectClaim((await db.claims.toCollection().first())?.id || "");
    } else await db.claims.update(c.id, { status: "Pending" });
  });
  await create(true);
}
export async function editable(cid: string) {
  const c = await db.claims.get(cid);
  if (!c || c.archived) throw Error("Reopen this claim first.");
  await db.claims.update(cid, { status: "Needs Review" });
}
export async function save(
  r: Row,
  patch: Partial<Row>,
  values: Partial<Fields> = {},
) {
  await atomic(async () => {
    await editable(r.cid);
    const old = await db.rows.get(r.id);
    if (!old) throw Error("Record removed");
    const locked = [
      ...new Set([...old.locked, ...(Object.keys(values) as (keyof Fields)[])]),
    ];
    const history = [
      ...old.history,
      JSON.stringify({ at: new Date(), patch, values }),
    ];
    await db.rows.put({
      ...old,
      status: "Needs Review",
      ...patch,
      locked,
      history,
      f: { ...old.f, ...values },
    });
    if (old.parent) await updateParent(old, { ...old.f, ...values });
  });
}
export async function add(cid: string, type: Kind, parent = "") {
  const r = make(cid, type, parent);
  await atomic(async () => {
    await editable(cid);
    await db.rows.add(r);
    if (parent) await db.rows.update(parent, { status: "Needs Review" });
  });
  return r.id;
}
export async function hash(b: Blob) {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", await b.arrayBuffer()),
    ),
    (v) => v.toString(16).padStart(2, "0"),
  ).join("");
}
export async function snapshot(cid: string) {
  return {
    rows: await db.rows.where("cid").equals(cid).toArray(),
    docs: await db.docs.where("cid").equals(cid).toArray(),
  };
}

export async function updateParent(child: Row, fields: Fields) {
  const parent = await db.rows.get(child.parent);
  if (!parent) return;
  const f = { ...parent.f };
  if (child.type === "Departure") {
    for (const k of ["date", "time"] as const)
      if (!parent.locked.includes(k) && (!f[k] || f[k] === child.f[k]))
        f[k] = fields[k];
  }
  await db.rows.update(parent.id, { status: "Needs Review", f });
}

export function setBasis(cid:string,basis:Basis){return atomic(async()=>{await editable(cid);await db.claims.update(cid,{basis});await db.settings.update("prefs",{basis})})}