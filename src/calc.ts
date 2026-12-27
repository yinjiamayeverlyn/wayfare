import { englishDate } from "./dates";
import type { Row, Doc, Claim, Kind } from "./db";
export const round = (n: number) =>
  Math.round((n + Number.EPSILON) * 100) / 100;
export const sum = (v: (number | null)[]) =>
  round(v.reduce<number>((a, b) => a + (b ?? 0), 0));
export const num = (s: string) =>
  s.trim() !== "" && Number.isFinite(+s) && +s >= 0 ? +s : null;
export const odo = (r: Row) =>
  ["Odometer", "Departure", "Return"].includes(r.type);
export const title = (r: Row) =>
  r.type +
  " · " +
  (englishDate(r.f.date) || "No date") +
  " · " +
  (r.legs[0]?.from || r.f.from || r.id.slice(0, 8));
export const source = (r: Row) =>
  r.locked.includes("date") || r.locked.includes("time")
    ? "User entered"
    : r.f.source ||
      (r.f.date && r.f.time ? "Visible text · check watermark" : "Unverified");
export const directions = (r: Row) =>
  "https://www.google.com/maps/dir/?" +
  new URLSearchParams({
    api: "1",
    travelmode: "driving",
    origin: r.legs[0]?.from || "",
    destination: r.legs.at(-1)?.to || "",
    ...(r.legs.length > 1
      ? {
          waypoints: r.legs
            .slice(1)
            .map((l) => l.from)
            .join("|"),
        }
      : {}),
  });
export const routeUrl = (r: Row) =>
  /^https:\/\//i.test(r.f.url)
    ? r.f.url
    : r.legs[0]?.from && r.legs.at(-1)?.to
      ? directions(r)
      : "https://www.google.com/maps/";
export function calculate(
  c: Claim,
  rows: Row[],
  docs: Doc[],
  threshold: number,
) {
  rows=sharedLocations(rows,docs); const ordered = [...rows].sort((a, b) => {
    const key = (r: Row) =>
      (r.f.date && r.f.time ? "0" : "1") + r.f.date + r.f.time;
    return key(a).localeCompare(key(b));
  });
  const entries = ordered.map((raw) => {
    const r=raw;
    const { type, f } = r,
      children = rows.filter((x) => x.parent === r.id),
      files = docs
        .filter((d) => d.rid === r.id)
        .sort((a, b) => (a.attachmentOrder || 0) - (b.attachmentOrder || 0));
    const child = (k: Kind) => {
      const matches = children.filter((x) => x.type === k);
      return matches.length === 1 ? matches[0] : undefined;
    };
    const drive = type === "Drive",
      grab = type === "Grab",
      toll = type === "Toll";
    const km =
      drive &&
      r.legs.length &&
      r.legs.every((l) => Number(l.km) > 0 && Number.isFinite(+l.km))
        ? Math.round(r.legs.reduce((a, b) => a + Number(b.km), 0) * 1000) / 1000
        : null;
    const start = num(child("Departure")?.f.reading || ""),
      end = num(child("Return")?.f.reading || "");
    const delta = start === null || end === null ? null : round(end - start);
    const gap = delta === null || km === null ? null : round(delta - km);
    const distance= !drive?null:c.basis==="Car odometer"?delta!==null&&delta>=0&& !children.some(x=>odo(x)&&(/mi/i.test(x.f.unit)||docs.filter(d=>d.rid===x.id).length!==1))?delta:null:km; const amount=distance!==null?round(distance*c.rate):grab||toll?num(f.amount):null;
    const missing: { label: string; kind?: Kind }[] = [],
      warnings: string[] = [];
    const need = (label: string, kind?: Kind) => missing.push({ label, kind });
    if (type === "Odometer" && r.parent)
      need("Select departure or arrival role");
    if (type !== "Other" && type !== "Maps") {
      if (
        !/^\d{4}-\d\d-\d\d$/.test(f.date) ||
        isNaN(Date.parse(f.date)) ||
        new Date(f.date).toISOString().slice(0, 10) !== f.date
      )
        need("Date");
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(f.time)) need("Time");
    }
    if (drive) {
      if(distance===null)need(c.basis+" distance");
      if (r.legs.some((l) => !l.from.trim() || !l.to.trim()))
        need("Trip location");
      for (const k of ["Departure", "Return", "Maps"] as const) {
        if (k === "Return" && r.oneWay && c.basis==="Google Maps") continue;
        if (!child(k) && !(k === "Maps" && r.waiver.trim()))
          need(
            k === "Maps" ? "Google Maps evidence" : k + " odometer photograph",
            k,
          );
        if (children.filter((x) => x.type === k).length > 1 && k !== "Maps")
          need("Multiple " + k + " readings. Check links.");
      }
      if (delta !== null && delta < 0)
        warnings.push("Negative odometer difference");
      if (gap !== null && Math.abs(gap) > threshold)
        warnings.push("Odometer variance exceeds " + threshold + " KM");

    } else {
      const primary = files.filter((d) => !d.pin);
      if ((grab || toll) && primary.length > 1)
        warnings.push("Confirm all attachments support one transaction.");
      if (!primary.length && !(type === "Maps" && r.waiver.trim()))
        need(
          type +
            (odo(r)
              ? " odometer photograph"
              : type === "Maps"
                ? " evidence"
                : " receipt"),
          type,
        );
      if (odo(r) && files.length > 1)
        need("Separate odometer photographs into distinct records");
      if (odo(r) && num(f.reading) === null) need("Mileage");
      if (odo(r) && files.some((d) => /\.pdf$/i.test(d.name)))
        need("Image required");
      if (odo(r) && /mi/i.test(f.unit)) need("Convert reading to KM");
      if (grab && (!f.from || !f.to)) need("Trip location");
      if (
        (grab || toll) &&
        (!/^\d+(?:\.\d{1,2})?$/.test(f.amount) || amount === null)
      )
        need("Payment amount");
      if (
        !grab &&
        type !== "Other" &&
        !rows.some((x) => x.id === r.parent && x.type === "Drive")
      )
        need("Linked journey");
      if (
        (grab || toll) &&
        f.ref.trim() &&
        rows.some(
          (x) =>
            x.id !== r.id &&
            x.type === type &&
            x.f.ref.trim().toLowerCase() === f.ref.trim().toLowerCase(),
        )
      )
        need("Duplicate reference");
      if (files.some((d) => ["Processing", "Pending"].includes(d.status)))
        need("Processing unfinished");
      if (files.some((d) => d.status === "Failed"))
        warnings.push("OCR failed · inspect original");
    }
    return {
      r,
      files,
      drive,
      grab,
      toll,
      children,
      missing,
      warnings,
      km,
      amount,
      start,
      end,
      delta,
      gap,
      distance,tollTotal:0,claimAmount:null as number|null, departure:child("Departure"),arrival:child("Return"),
    };
  });
  const drives=entries.filter(e=>e.drive), grabs=entries.filter(e=>e.grab)
  const assigned=drives.filter(e=>e.children.some(x=>docs.some(d=>d.rid===x.id)))
  const tolls=entries.filter(e=>e.toll&&assigned.some(x=>x.r.id===e.r.parent))
  const records=entries.filter(e=>e.grab||assigned.includes(e))
  for(const e of entries){
    if(e.missing.some(m=>m.label==="Duplicate reference"||m.label==="Payment amount")||((e.toll||e.grab)&&!e.files.some(d=>!d.pin)))e.amount=null
    if(e.drive&&!assigned.includes(e))e.amount=null
  }
  const total=(list:typeof entries)=>sum(list.map(e=>e.amount))
  for(const e of entries){
    const linked=tolls.filter(t=>t.r.parent===e.r.id)
    e.tollTotal=total(linked)
    e.claimAmount=e.amount===null&&!linked.some(x=>x.amount!==null)?null:sum([e.amount,e.tollTotal])
  }
  const issues=entries.flatMap(e=>e.missing.map(m=>({...m,r:e.r})))
  const mileage=total(assigned),tollTotal=total(tolls),grabTotal=total(grabs)
  const driveTotal=sum([mileage,tollTotal])
  const missingAmounts=records.filter(e=>e.amount===null).length+tolls.filter(e=>e.amount===null).length
  return {entries,records,assigned,drives,grabs,tolls,issues,total,mileage,tollTotal,grabTotal,driveTotal,overall:sum([driveTotal,grabTotal]),missingAmounts,
    distance:assigned.some(e=>e.distance!==null)?Math.round(assigned.reduce((a,e)=>a+(e.distance??0),0)*1000)/1000:null}
}
export type Results = ReturnType<typeof calculate>;
export type Entry = Results["entries"][number];

// Resolve the screenshot at read time so edits and unlinking cannot leave stale OCR in a journey.
function withMapEvidence(r: Row, rows: Row[], docs: Doc[]): Row {
  if (r.type !== "Drive" || r.legs.length !== 1 || r.legs[0].retrieved)
    return r;
  const maps = rows.filter(
    (x) =>
      x.parent === r.id &&
      x.type === "Maps" &&

      docs.some((d) => d.rid === x.id),
  );
  if (maps.length !== 1) return r;
  const f = maps[0].f,
    l = r.legs[0];

  return {
    ...r,
    legs: [
      { ...l, from:r.locked.includes("from")?l.from:l.from||f.from,to:r.locked.includes("to")?l.to:l.to||f.to, km: l.km || f.reading },
    ],
  };
}

function sharedLocations(rows:Row[],docs:Doc[]){const drives=new Map(rows.filter(r=>r.type==="Drive").map(r=>[r.id,withMapEvidence(r,rows,docs)]));return rows.map(r=>{if(r.type==="Drive")return drives.get(r.id)!;const parent=drives.get(r.parent);if(!parent||r.type!=="Maps")return r;return {...r,f:{...r.f,from:parent.legs[0].from,to:parent.legs.at(-1)!.to}}})}