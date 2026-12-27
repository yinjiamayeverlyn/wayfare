import JSZip from "jszip";
import { z } from "zod";
import {
  db,
  claim,
  row,
  doc,
  atomic,
  id,
  hash,
  selectClaim,
  snapshot,
} from "./db";
export function download(b: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(b);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export function bundle(cid: string) {
  return atomic(async () => {
    const data = await snapshot(cid);
    return {
      ...data,
      c: (await db.claims.get(cid))!,
      files: await db.files.bulkGet(data.docs.map((d) => d.id)),
    };
  });
}
export async function backup(cid: string) {
  const { files, ...data } = await bundle(cid);
  const zip = new JSZip();
  zip.file("claim.json", JSON.stringify({ ...data, version: 1 }));
  data.docs.forEach((d, i) => {
    if (!files[i]) throw Error("Missing original: " + d.name);
    zip.file(d.id, files[i]!);
  });
  download(await zip.generateAsync({ type: "blob" }), "Claim_" + cid + ".zip");
}
export async function restore(file: File) {
  const zip = await JSZip.loadAsync(file, { checkCRC32: true });
  const { c, rows, docs } = z
    .object({
      version: z.literal(1),
      c: claim,
      rows: z.array(row),
      docs: z.array(doc),
    })
    .parse(JSON.parse(await zip.file("claim.json")!.async("string")));
  const map = new Map(rows.map((r) => [r.id, id()]));
  if (
    !/^[A-Z]{3}$/.test(c.currency) ||
    map.size !== rows.length ||
    new Set(docs.map((d) => d.id)).size !== docs.length ||
    new Set(docs.map((d) => d.hash)).size !== docs.length ||
    rows.some(
      (r) =>
        r.cid !== c.id ||
        (r.parent &&
          !rows.some(
            (p) =>
              p.id === r.parent &&
              p.type === "Drive" &&
              ["Departure", "Return", "Maps", "Toll"].includes(r.type),
          )) ||
        (r.type === "Drive" && !r.legs.length),
    ) ||
    docs.some(
      (d) =>
        d.cid !== c.id ||
        !map.has(d.rid) ||
        (d.pin && !rows.some((r) => r.id === d.rid && r.type === "Grab")) ||
        !/\.(pdf|jpe?g|png|webp|heic)$/i.test(d.name) ||
        rows.some((r) => r.id === d.rid && r.type === "Drive"),
    )
  )
    throw Error("Invalid backup relationships");
  const files: Blob[] = [];
  for (const d of docs) {
    const b = new Blob([await zip.file(d.id)!.async("arraybuffer")], {
      type: d.mime,
    });
    if (b.size !== d.size || (await hash(b)) !== d.hash)
      throw Error("Damaged original: " + d.name);
    files.push(b);
  }
  const cid = id();
  await atomic(async () => {
    await db.claims.add({
      ...c,
      id: cid,
      name: c.name + " (restored)",
      archived: false,
    });
    await db.rows.bulkAdd(
      rows.map((r) => ({
        ...r,
        cid,
        id: map.get(r.id)!,
        parent: map.get(r.parent) || "",
      })),
    );
    for (const [i, d] of docs.entries()) {
      const key = id();
      await db.files.add(files[i], key);
      await db.docs.add({ ...d, cid, id: key, rid: map.get(d.rid)! });
    }
    await selectClaim(cid);
  });
}
