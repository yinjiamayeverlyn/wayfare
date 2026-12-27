import { T, Chinese, useLabel } from "./language";
import { useEffect, useState } from "react";
import { FileText, UploadCloud } from "lucide-react";
import { db, categories, type Doc, type Kind, type Row } from "./db";
import { upload, retry, remove, classify } from "./queue";
import { title, type Results } from "./calc";
export type Context = {
  cid: string;
  data: Results;
  open: (id: string) => void;
};
export const accept = ".jpeg,.jpg,.png,.webp,.heic,.pdf";
export function Attach({
  cid,
  type,
  rid,
  parent,
  label = "Upload missing document",
}: {
  cid: string;
  type: Kind;
  rid?: string;
  parent?: string;
  label?: string;
}) {
  return (
    <label className="btn">
      <T>{label}</T>
      <input
        hidden
        type="file"
        accept={accept}
        multiple={!rid && (!parent || type === "Toll" || type === "Maps")}
        onChange={(e) => {
          void upload(cid, Array.from(e.target.files || []), type, rid, parent);
          e.target.value = "";
        }}
      />
    </label>
  );
}
export function Preview({ d }: { d: Doc }) {
  const [url, set] = useState(""),
    [show, zoom] = useState(false);
  const pdf = /\.pdf$/i.test(d.name);
  useEffect(() => {
    let link = "",
      gone = false;
    db.files.get(d.id).then((b) => {
      if (b && !gone)
        set(
          (link = URL.createObjectURL(
            b.slice(
              0,
              b.size,
              pdf ? "application/pdf" : "application/octet-stream",
            ),
          )),
        );
    });
    return () => {
      gone = true;
      URL.revokeObjectURL(link);
    };
  }, [d.id]);
  return (
    <>
      <button
        className="thumb"
        onClick={() => zoom(true)}
        title="Preview original"
      >
        {pdf ? <FileText /> : <img src={url || undefined} alt="Preview" />}
      </button>
      {show && (
        <div className="overlay">
          <article className="panel">
            <div className="actions">
              <button onClick={() => zoom(false)}>
                <T>{"Close preview"}</T>
              </button>
              <a href={url} download={d.name}>
                <T>{"Download original"}</T>
              </a>
              {d.name}
            </div>
            {pdf ? (
              <iframe className="w-full h-[70vh]" src={url || undefined} />
            ) : (
              <img
                className="max-h-[72vh] mx-auto"
                src={url || undefined}
                alt={d.name}
              />
            )}
          </article>
        </div>
      )}
    </>
  );
}
export function DocumentCard({
  d,
  r,
  data,
  open,
}: {
  d: Doc;
  r: Row;
  data: Results;
  open: (id: string) => void;
}) {
  if (d.pin)
    return (
      <div className="doc actions">
        <Preview d={d} />
        <div className="flex-1 min-w-36">
          <strong>Grab attachment</strong>
          <p>{d.remark}</p>
          <p>{d.name}</p>
        </div>
        <button onClick={() => open(r.id)}>Review trip</button>
        <button className="danger" onClick={() => remove(d)}>
          <T>{"Remove"}</T>
        </button>
      </div>
    );
  return (
    <div className="doc">
      <div className="actions">
        <Preview d={d} />
        <div className="flex-1 min-w-36">
          <strong>{d.name}</strong>
          <p>
            {(d.size / 1024).toFixed(1)} KB · {d.mime || "Unknown format"} ·{" "}
            {r.id.slice(0, 8)}
          </p>
        </div>
        <span className={"badge " + d.status}>{d.status}</span>
        <button onClick={() => open(r.id)}>
          <T>{"Review"}</T>
        </button>
        <button onClick={() => retry(d.id)}>
          <T>{"Retry OCR"}</T>
        </button>
        <button className="danger" onClick={() => remove(d)}>
          <T>{"Remove"}</T>
        </button>
      </div>
      {d.error && <p className="warn">{d.error}</p>}
      <div className="actions">
        <select
          aria-label="Document type"
          value={r.type}
          onChange={(e) =>
            classify(
              d,
              r,
              e.target.value as Kind,
              e.target.value === "Grab" ? "" : r.parent,
            )
          }
        >
          {categories.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        {r.type !== "Grab" && r.type !== "Odometer" && (
          <select
            aria-label="Journey"
            value={r.parent}
            onChange={(e) => classify(d, r, r.type, e.target.value)}
          >
            <option value="">Unlinked</option>
            {data.drives.map((x) => (
              <option key={x.r.id} value={x.r.id}>
                {title(x.r)} · {x.r.id.slice(0, 8)}
              </option>
            ))}
          </select>
        )}
        <select
          aria-label="Move to record"
          value=""
          onChange={(e) => {
            const target = data.entries.find(
              (x) => x.r.id === e.target.value,
            )?.r;
            if (
              target &&
              confirm(
                "Move this file to " +
                  title(target) +
                  "? Original record fields will remain.",
              )
            )
              void classify(d, r, target.type, target.parent, target);
          }}
        >
          <option value="">Move to record…</option>
          {data.entries
            .filter((x) => !x.drive && x.r.id !== r.id)
            .map((x) => (
              <option key={x.r.id} value={x.r.id}>
                {title(x.r)} · {x.r.id.slice(0, 8)}
              </option>
            ))}
        </select>
      </div>
      <details>
        <summary>
          Extracted text & metadata · confidence{" "}
          {d.confidence === null ? "—" : d.confidence.toFixed(0) + "%"}
        </summary>
        <p>EXIF capture · {d.stamp || "Unavailable"}</p>
        <pre>
          {d.text}
          {"\n"}
          {d.exif}
        </pre>
      </details>
    </div>
  );
}
export function Documents(ctx: Context) {
  const [type, set] = useState<Kind>("Other"),
    [parent, link] = useState("");
  const items = ctx.data.entries.flatMap((x) =>
    x.files.map((d) => ({ d, r: x.r })),
  );
  const pending = items.filter((x) =>
    ["Failed", "Pending", "Processing"].includes(x.d.status),
  );
  const send = (files: FileList | null) =>
    upload(
      ctx.cid,
      Array.from(files || []),
      type,
      "",
      type === "Grab" ? "" : parent,
    );
  return (
    <>
      <article>
        <div className="actions">
          <strong>Batch type</strong>
          <select value={type} onChange={(e) => set(e.target.value as Kind)}>
            {categories.map((k) => (
              <option key={k} value={k}>
                {k === "Other" ? "Auto detect" : k}
              </option>
            ))}
          </select>
          {type !== "Grab" && type !== "Odometer" && (
            <select value={parent} onChange={(e) => link(e.target.value)}>
              <option value="">Assign journey later</option>
              {ctx.data.drives.map((x) => (
                <option key={x.r.id} value={x.r.id}>
                  {title(x.r)}
                </option>
              ))}
            </select>
          )}
        </div>
        <label
          className="drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void send(e.dataTransfer.files);
          }}
        >
          <UploadCloud size={34} />
          <strong>Drop documents here or browse</strong>JPG, PNG, WEBP, HEIC or
          PDF · Multiple files
          <input
            type="file"
            hidden
            multiple
            accept={accept}
            onChange={(e) => {
              void send(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
        <p>
          Each file creates a record. Use Missing Documents to fill an existing
          record. Check classifications before verification.
        </p>
      </article>
      <article>
        <div className="actions">
          <h3>Originals ({items.length})</h3>
          {!!pending.length && (
            <button onClick={() => retry(...pending.map((x) => x.d.id))}>
              Resume unfinished jobs
            </button>
          )}
        </div>
        {items.map((x) => (
          <DocumentCard key={x.d.id} {...x} {...ctx} />
        ))}
      </article>
    </>
  );
}
