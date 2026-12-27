import { T } from "./language";
import { useRef } from "react";
import { atomic, db, editable, type Row, type Doc } from "./db";
import { upload, remove } from "./queue";
import { Preview, accept } from "./Documents";
import { Paperclip } from "lucide-react";

async function remark(d: Doc, value: string) {
  await atomic(async () => {
    const current = await db.docs.get(d.id);
    if (!current?.pin || current.rid !== d.rid) return;
    await editable(d.cid);
    await db.docs.update(d.id, { remark: value });
    await db.rows.update(d.rid, { status: "Needs Review" });
  });
}

export function Attachments({ r, files }: { r: Row; files: Doc[] }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <section>
      <div className="actions justify-between">
        <h3>
          <T>Attachments</T>
        </h3>
        <button type="button" onClick={() => input.current?.click()}>
          <Paperclip />
          <T>Add attachment</T>
        </button>
        <input
          ref={input}
          hidden
          aria-label="Attachment files"
          type="file"
          multiple
          accept={accept}
          onChange={(ev) => {
            void upload(
              r.cid,
              Array.from(ev.target.files || []),
              "Grab",
              r.id,
              "",
              "Attachment",
            );
            ev.target.value = "";
          }}
        />
      </div>
      <p>
        <T>Choose one or more images or PDFs. Each file has its own remark.</T>
      </p>
      {files
        .filter((d) => d.pin)
        .map((d, i) => (
          <div key={d.id} className="doc">
            <div className="actions">
              <Preview d={d} />
              <div className="flex-1 min-w-36">
                <strong>
                  <T>Attachment</T> {i + 1}
                </strong>
                <p>{d.name}</p>
              </div>
              <button className="danger" onClick={() => remove(d)}>
                <T>Remove</T>
              </button>
            </div>
            <label>
              <T>Remark for attachment</T> {i + 1}
              <textarea
                className="block w-full my-2 rounded-lg bg-white border border-slate-300 p-3 font-normal"
                rows={2}
                placeholder="Describe this attachment (optional)"
                defaultValue={d.remark || ""}
                onChange={(e) => remark(d, e.currentTarget.value)}
              />
            </label>
          </div>
        ))}
      {r.f.remarks && <p>Previous trip remarks: {r.f.remarks}</p>}
    </section>
  );
}
