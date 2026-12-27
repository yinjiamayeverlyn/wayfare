import { englishReport } from "./englishReport";
import { englishDate } from "./dates";
import Excel from "exceljs";
import JSZip from "jszip";
import { bundle, download } from "./backup";
import { db, today, type Settings } from "./db";
import { filename, folders } from "./names";
import { calculate, odo, num, routeUrl, source, sum, type Entry } from "./calc";
type Cell = string | number | null;
type Grid = Cell[][];
function csv(grid: Grid) {
  return (
    "\ufeff" +
    grid
      .map((row) =>
        row
          .map(
            (v) =>
              '"' +
              (typeof v === "string" && /^\s*[=+@-]/.test(v) ? "'" : "") +
              String(v ?? "").replaceAll('"', '""') +
              '"',
          )
          .join(","),
      )
      .join("\r\n")
  );
}
export async function report(
  cid: string,
  p: Settings,
  format: string,
  progress: (s: string) => void,
) {
  progress("Reading saved claim");
  const { c, docs, rows, files } = await bundle(cid);
  englishReport(c, rows, docs);
  const data = calculate(c, rows, docs, p.threshold);
  const { entries, grabs, drives, tolls, issues, total } = data;
  const stamp = today(p.timezone).replaceAll("-", "");
  let i = 0;
  for (const e of entries)
    for (const d of e.files) d.exportName = filename(e.r, d, i++, c.currency);
  await db.transaction("rw", db.docs, async () => {
    for (const d of docs)
      await db.docs.update(d.id, { exportName: d.exportName });
  });
  const names = (e: Entry) => e.files.map((d) => d.exportName).join("\n");
  const status = (e: Entry) =>
    e.missing.length ? "Missing · " + e.r.status : e.r.status;
  const approved = (list: Entry[]) =>
    sum(list.map((e) => e.r.status === "Approved" ? e.amount : null));
  const verified = (list: Entry[]) =>
    sum(list.map((e) =>
      ["Approved", "Verified"].includes(e.r.status) ? e.amount : null,
    ));
  const sheets: Record<string, Grid> = {
    Summary: [
      ["Measure", "Value"],
      ["Claim", c.name],
      ["Claimant", c.person],
      ["Reference", c.id],
      ["Period", englishDate(c.start) + " – " + englishDate(c.end)],
      ["Status", c.status],
      ["Uploaded files", docs.length],
      ["Journeys", drives.length],
      ["Known Maps KM", data.distance],
      ["Rate", c.rate],
      ["Approved mileage", approved(drives)],
      ["Approved toll expenses", approved(tolls)],
      ["Approved self-drive", approved([...drives, ...tolls])],
      ["Grab trips", grabs.length],
      ["Approved Grab", approved(grabs)],
      ["Approved overall", approved(entries)],
      ["Estimated", total(entries)],
      ["Verified incl. approved", verified(entries)],
      ["Missing items", issues.length],
      ["Review", issues.length],
    ],
    "All Records": [
      [
        "Date",
        "Time",
        "Category",
        "Record ID",
        "From",
        "To",
        "Maps KM",
        "Reading KM",
        "Trip fare",
        "Toll",
        "Other charges",
        "Total paid",
        "Reimbursement",
        "Status",
        "Remarks",
        "Export filename",
        "Journey ID",
        "Arrival time",
        "Trip KM",
        "Duration (min)",
      ],
      ...entries.map((e) => {
        const { r } = e,
          f = r.f;
        return [
          f.date,
          f.time,
          r.type,
          r.id,
          r.legs[0]?.from || f.from,
          r.legs.at(-1)?.to || f.to,
          e.km,
          odo(r) ? num(f.reading) : null,
          num(f.fare),
          e.toll ? e.amount : num(f.toll),
          num(f.other),
          e.grab ? e.amount : null,
          e.r.status === "Approved" ? e.amount : null,
          status(e),
          [
            f.remarks,
            ...e.files
              .filter((d) => d.pin && d.remark)
              .map((d) => d.exportName + " - " + d.remark),
          ]
            .filter(Boolean)
            .join("\n"),
          names(e),
          r.parent,
          e.grab ? f.arrival || "" : "",
          e.grab ? num(f.tripKm || "") : null,
          e.grab ? num(f.durationMin || "") : null,
        ];
      }),
    ],
    "Self-Drive Claims": [
      [
        "Date",
        "Origin",
        "Destination",
        "Journey purpose",
        "Maps KM",
        "Rate",
        "Mileage reimbursement",
        "Toll expenses",
        "Total claim",
        "Departure KM",
        "Return KM",
        "Difference KM",
        "Status",
        "Route URL",
        "Evidence",
        "Journey ID",
        "Legs and source",
        "Adjustment reason",
        "Waiver",
      ],
      ...drives.map((e) => {
        const { r } = e,
          children = entries.filter((x) => x.r.parent === r.id),
          ts = children.filter((x) => x.toll);
        return [
          r.f.date,
          r.legs[0].from,
          r.legs.at(-1)!.to,
          r.f.purpose,
          e.km,
          c.rate,
          e.r.status === "Approved" ? e.amount : null,
          approved(ts),
          e.r.status === "Approved" ? approved([e, ...ts]) : null,
          e.start,
          e.end,
          e.delta,
          status(e),
          routeUrl(r),
          children.map(names).join("\n"),
          r.id,
          r.legs
            .map(
              (l) =>
                l.from +
                " → " +
                l.to +
                " " +
                (l.km || "—") +
                " KM · " +
                (l.retrieved ? "Routes API " + l.retrieved : "Manual"),
            )
            .join("\n"),
          r.f.reason,
          r.waiver,
        ];
      }),
    ],
    "Odometer Records": [
      [
        "Date",
        "Time",
        "Journey ID",
        "Type",
        "Reading KM",
        "Timestamp source",
        "Status",
        "Original filename",
        "Export filename",
        "Remarks",
      ],
      ...entries
        .filter((x) => odo(x.r))
        .map((e) => [
          e.r.f.date,
          e.r.f.time,
          e.r.parent,
          e.r.type,
          num(e.r.f.reading),
          source(e.r),
          status(e),
          e.files.map((d) => d.name).join("\n"),
          names(e),
          e.r.f.remarks,
        ]),
    ],
    "Self-Drive Toll Records": [
      [
        "Date",
        "Time",
        "Journey ID",
        "Toll location",
        "Toll amount",
        "Receipt reference",
        "Status",
        "Filename",
      ],
      ...tolls.map((e) => [
        e.r.f.date,
        e.r.f.time,
        e.r.parent,
        e.r.f.from,
        e.amount,
        e.r.f.ref,
        status(e),
        names(e),
      ]),
    ],
    "Grab Claims": [
      [
        "Date",
        "Time",
        "From",
        "To",
        "Trip fare",
        "Toll",
        "Other charges",
        "Discounts",
        "Actual total paid",
        "Payment method",
        "Receipt reference",
        "Status",
        "Receipt filename",
        "Arrival time",
        "Trip KM",
        "Duration (min)",
        "Remarks",
        "Attachments and remarks",
      ],
      ...grabs.map((e) => {
        const f = e.r.f;
        return [
          f.date,
          f.time,
          f.from,
          f.to,
          num(f.fare),
          num(f.toll),
          num(f.other),
          num(f.discount),
          e.amount,
          f.method,
          f.ref,
          status(e),
          e.files
            .filter((d) => !d.pin)
            .map((d) => d.exportName)
            .join("\n"),
          f.arrival || "",
          num(f.tripKm || ""),
          num(f.durationMin || ""),
          f.remarks,
          e.files
            .filter((d) => d.pin)
            .map((d) => d.exportName + (d.remark ? " - " + d.remark : ""))
            .join("\n"),
        ];
      }),
    ],
    "Missing Documents": [
      [
        "Date",
        "Journey ID",
        "Document category",
        "Missing information",
        "Remarks",
        "Resolution status",
      ],
      ...issues.map((x) => [
        x.r.f.date,
        x.r.parent || x.r.id,
        x.kind || x.r.type,
        x.label,
        x.r.f.remarks,
        "Missing",
      ]),
      ...rows
        .filter((r) => r.waiver)
        .map((r) => [
          r.f.date,
          r.parent || r.id,
          "Maps",
          "Evidence",
          r.waiver,
          "Waived",
        ]),
    ],
    "File Index": [
      [
        "File ID",
        "Original filename",
        "Export filename",
        "Category",
        "Record ID",
        "Processing status",
        "Error",
        "Confidence",
        "EXIF timestamp",
        "Attachment remark",
      ],
      ...entries.flatMap((e) =>
        e.files.map((d) => [
          d.id,
          d.name,
          d.exportName,
          d.pin ? "Grab attachment" : e.r.type,
          d.rid,
          d.status,
          d.error,
          d.confidence,
          d.stamp,
          d.remark || "",
        ]),
      ),
    ],
  };
  const base = "Travel_Claim_Report_" + stamp;
  if (format === "CSV")
    return download(
      new Blob(
        [
          csv(
            sheets["All Records"].map(([date, ...rest]) => [
              englishDate(String(date ?? "")),
              ...rest,
            ]),
          ),
        ],
        { type: "text/csv" },
      ),
      base + ".csv",
    );
  progress("Building workbook");
  const workbook = new Excel.Workbook();
  for (const [name, grid] of Object.entries(sheets)) {
    const ws = workbook.addWorksheet(name, {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    grid.forEach((row, j) => {
      const line = ws.addRow(row);
      line.eachCell((cell, k) => {
        const label = String(name === "Summary" ? row[0] : grid[0][k - 1]);
        if (!j) {
          cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FF163B48" },
          };
          return;
        }
        if (label === "Date" && cell.value) {
          cell.value = new Date(String(cell.value) + "T00:00:00Z");
          cell.numFmt = "[$-809]dd mmmm yyyy";
        }
        if ((label === "Time" || label === "Arrival time") && cell.value) {
          const [h, m] = String(cell.value).split(":");
          cell.value = (+h * 60 + +m) / 1440;
          cell.numFmt = p.time === "12h" ? "hh:mm AM/PM" : "hh:mm";
        }
        if (typeof cell.value === "number") {
          if (/KM$/.test(label)) cell.numFmt = '0.00# "KM"';
          else if (
            /fare|toll|charge|discount|paid|rate|reimbursement|claim|approved|estimated|verified/i.test(
              label,
            )
          )
            cell.numFmt =
              '"' + (c.currency === "MYR" ? "RM" : c.currency) + '" #,##0.00';
        }
        cell.alignment = { vertical: "top", wrapText: true };
        if (
          row.some((x) =>
            /^(Missing|Needs Review|Pending|Failed|Processing)/.test(String(x)),
          )
        )
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFFFEAC8" },
          };
      });
    });
    ws.columns.forEach(
      (col, i) =>
        (col.width = Math.min(
          55,
          Math.max(
            16,
            ...grid.slice(0, 500).map((r) => String(r[i] ?? "").length + 3),
          ),
        )),
    );
    ws.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: grid[0].length },
    };
  }
  const bytes = await workbook.xlsx.writeBuffer();
  if (format === "Excel") return download(new Blob([bytes]), base + ".xlsx");
  const zip = new JSZip(),
    root = "Travel_Claim_" + stamp + "/",
    reports = root + "Reports/";
  zip.file(reports + "Claim_Report.xlsx", bytes);
  zip.file(reports + "File_Index.csv", csv(sheets["File Index"]));
  zip.file(
    reports + "Missing_Documents.txt",
    csv(
      sheets["Missing Documents"].map(([date, ...rest]) => [
        englishDate(String(date ?? "")),
        ...rest,
      ]),
    ),
  );
  const errors: string[] = [];
  for (const [j, d] of docs.entries()) {
    const r = rows.find((x) => x.id === d.rid)!;
    if (!files[j] || files[j]!.size !== d.size) {
      errors.push(d.name);
      continue;
    }
    zip.file(
      root +
        (d.pin ? "Grab/Attachments" : folders[r.type]) +
        "/" +
        d.exportName,
      files[j]!,
    );
  }
  if (errors.length) {
    zip.file(reports + "Excluded.txt", errors.join("\n"));
    alert("Excluded originals: " + errors.join(", "));
  }
  download(
    await zip.generateAsync({ type: "blob" }, (m) =>
      progress("Creating ZIP · " + Math.floor(m.percent) + "%"),
    ),
    "Travel_Claim_" + stamp + ".zip",
  );
}
