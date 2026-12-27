import JSZip from "jszip";
import { db, type Row } from "./db";
import { download } from "./backup";
import { filename } from "./names";

export async function tripZip(trip: Row) {
  const { r, docs, files, currency } = await db.transaction(
    "r",
    [db.claims, db.rows, db.docs, db.files],
    async () => {
      const r = await db.rows.get(trip.id);
      if (!r || r.type !== "Grab") throw Error("Trip unavailable");
      const docs = await db.docs.where("rid").equals(r.id).toArray();
      const files = await db.files.bulkGet(docs.map((d) => d.id));
      return {
        r,
        docs,
        files,
        currency: (await db.claims.get(r.cid))!.currency,
      };
    },
  );
  const zip = new JSZip();
  const { date, time, from, to, ref, remarks } = r.f;
  const notes = [
    "Grab trip " + (ref || r.id),
    [date, time].join(" "),
    "Pickup: " + from,
    "Destination: " + to,
    "",
    "Remarks",
    remarks,
    "",
    "Files",
  ];
  docs.forEach((d, i) => {
    const file = files[i];
    if (!file || file.size !== d.size)
      throw Error("Original unavailable: " + d.name);
    const path =
      (d.pin ? "Location_Evidence/" + d.pin : "Receipt") +
      "/" +
      filename(r, d, i, currency);
    zip.file(path, file);
    notes.push(path + " (" + d.name + ")");
  });
  zip.file("Trip_details.txt", notes.join("\r\n"));
  download(
    await zip.generateAsync({ type: "blob" }),
    [
      "Grab",
      date.replaceAll("-", "") || "DATE_UNKNOWN",
      time.replace(":", "") || "TIME_UNKNOWN",
      r.id.slice(0, 8),
    ].join("_") + ".zip",
  );
}
