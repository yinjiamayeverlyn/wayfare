import { mapFields, tollFields } from "./driveFields";
import { timestamp } from "./dates";
import { grabLabels, englishVenue, grabTrip, heading } from "./grabTrip";
import type { Fields, Kind } from "./db";
export function extract(text: string, hint: Kind, name: string) {
  const t = (
    hint === "Grab" || heading.test(text) || /justgrab/i.test(text)
      ? grabLabels(text)
      : text
  )
    .normalize("NFKC")
    .replace(/(?<=\p{Script=Han})[ \t]+(?=\p{Script=Han})/gu, "")
    .replace(/收费站|收費站/g, "Plaza")
    .replace(/交易编号|交易編號/g, "Transaction ID")
    .replace(/谷歌地图|谷歌地圖/g, "Google Maps")
    .replace(/公\s*里|千\s*米/g, " km")
    .replace(/总\s*里\s*程|總\s*里\s*程|里\s*程\s*表/g, " ODO ")
    .replace(/续航|續航/g, " RANGE ")
    .replace(/过路费|過路費|通行费|通行費/g, "Toll")
    .replace(/令吉|马币|馬幣/g, "RM")
    .replace(/\r/g, "");
  const match = (re: RegExp) => t.match(re)?.[1]?.trim() || "";
  const trip = grabTrip(t);
  const clue = name + " " + t;
  const type: Kind =
    hint !== "Other"
      ? hint
      : /\bodo(?:meter)?\b/i.test(t) && !/your\s*trip/i.test(t)
        ? "Odometer"
        : /\bgrab(?:car|pay)?\b/i.test(t) ||
            /grab/i.test(name) ||
            (!!trip?.tripKm && !!trip.durationMin)
          ? "Grab"
          : /departure|outbound/i.test(clue)
            ? "Departure"
            : /return|inbound/i.test(clue)
              ? "Return"
              : /google maps|route|maps/i.test(clue)
                ? "Maps"
                : /toll|tol plaza/i.test(clue)
                  ? "Toll"
                  : "Other";
  const f: Partial<Fields> = timestamp(
    t,
    ["Departure", "Return", "Odometer", "Other"].includes(type),
  );
  const money = (label: string) =>
    match(
      new RegExp(
        "^\\s*(?:" +
          label +
          ")\\s*[:=]?\\s*-?\\s*(?:RM|MYR)?\\s*-?([\\d,]+(?:\\.\\d{1,2})?)(?=\\s|$)",
        "im",
      ),
    ).replaceAll(",", "");
  if (type === "Toll") return { type, f: tollFields(t) as Partial<Fields> };
  if (type === "Maps") Object.assign(f, mapFields(t));
  if (
    type === "Odometer" ||
    type === "Departure" ||
    type === "Return" ||
    type === "Other"
  ) {
    f.reading = (
      match(/\b(?:odo(?:meter)?)\s*:?\s*(\d[\d,]*(?:\.\d+)?)/i) ||
      (!/\b(?:range|odo)\b/i.test(t)
        ? match(/(?:^|\s)(\d[\d,]{2,}(?:\.\d+)?)\s*km\b/i)
        : "")
    ).replaceAll(",", "");
    if (type === "Other" && f.reading && /\bodo(?:meter)?\b/i.test(t))
      return {
        type: "Odometer" as Kind,
        f: { ...f, unit: match(/\b(km|mi|miles)\b/i) },
      };
    f.unit = match(/\b(km|mi|miles)\b/i);
  }
  if (type === "Grab") {
    f.ref = match(
      /^(?:receipt(?!\s+issued\b)|booking|transaction|reference|ref)(?:\s*(?:id|no\.?|reference))?[ :#]+([\w-]+)/im,
    );
    f.from = match(/^(?:pick[ -]?up(?: location)?|from)[ :]+(.+)/im);
    f.to = match(/^(?:drop[ -]?off(?: location)?|to)[ :]+(.+)/im);
    if (trip) {
      Object.assign(f, {
        ...trip,
        from: englishVenue(trip.from || f.from),
        to: englishVenue(trip.to || f.to),
      });
    }
    f.method =
      match(/^payment(?: method)?[ :]+(.+)/im) ||
      match(/^paid by\s*:?\s*([^\n]+?)(?:\s+(?:RM\s*)?\d+\.\d{2})?[ \t]*$/im);
    if (/^现金|^現金/.test(f.method)) f.method = "Cash";
    f.fare = money("(?:base |trip )?fare");
    f.toll = money("tolls?(?: charges?)?");
    f.other = money("other(?: itemised)? charges?");
    f.discount = money("discounts?|promo");
    f.amount = money("(?:actual )?total paid|amount paid|paid|actual total");
  }
  return {
    type,
    f: Object.fromEntries(
      Object.entries(f).filter(([, v]) => v),
    ) as Partial<Fields>,
  };
}
