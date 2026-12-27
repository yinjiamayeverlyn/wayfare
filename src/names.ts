import { odo, num } from "./calc";
import type { Doc, Row } from "./db";
export function filename(r: Row, d: Doc, i: number, currency = "MYR") {
  const f = r.f;
  const name =
    r.type === "Grab"
      ? "GRAB"
      : "SELFDRIVE_" +
        (r.type === "Maps" ? "GOOGLEMAPS" : r.type.toUpperCase());
  const parts = [
    f.date.replaceAll("-", "") || "DATE_UNKNOWN",
    f.time.replace(":", "") || "TIME_UNKNOWN",
    name,
  ];
  if (odo(r))
    parts.push(num(f.reading) === null ? "MILEAGE_UNKNOWN" : f.reading + "KM");
  if (d.pin)
    parts.push(
      "ATTACHMENT",
      (f.ref.trim() || r.id.slice(0, 8))
        .replace(/[^a-z0-9_-]/gi, "_")
        .slice(0, 48),
    );
  else if (["Grab", "Toll"].includes(r.type))
    parts.push(
      num(f.amount) === null
        ? "AMOUNT_UNKNOWN"
        : (currency === "MYR" ? "RM" : currency) + Number(f.amount).toFixed(2),
    );
  return (
    parts.join("_").replace(/[^A-Za-z0-9_.-]/g, "_") +
    "_" +
    String(i + 1).padStart(3, "0") +
    "." +
    (d.name.match(/\.(pdf|jpe?g|png|webp|heic)$/i)?.[1] || "bin")
  );
}
export const folders = {
  Drive: "Other",
  Odometer: "Self_Drive/Unassigned_Photos",
  Departure: "Self_Drive/Departure_Photos",
  Return: "Self_Drive/Return_Photos",
  Maps: "Self_Drive/Google_Maps_Evidence",
  Grab: "Grab/Grab_Receipts",
  Toll: "Self_Drive/Toll_Receipts",
  Other: "Other",
};
