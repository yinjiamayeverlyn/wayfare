import { directions } from "./calc";
import type { Claim, Row, Doc } from "./db";
// Only report snapshots are translated. Keep the source and backup unchanged.
const terms: Record<string, string> = {
  家: "Home",
  住家: "Home",
  公司: "Office",
  办公室: "Office",
  辦公室: "Office",
  工作地点: "Workplace",
  从家到工作地点: "Home to workplace",
  从工作地点回家: "Workplace to home",
  因公出行: "Work-related travel",
  上班: "Home to workplace",
  下班: "Workplace to home",
  客户会议: "Client meeting",
  客户拜访: "Client visit",
  拜访客户: "Client visit",
  出差: "Business travel",
  返程: "Return trip",
  停车费: "Parking fee",
  过路费: "Toll",
  吉隆坡: "Kuala Lumpur",
  机场: "Airport",
  会议: "Meeting",
  无: "None",
};
const approved = new Map<string, string>();
const han = /\p{Script=Han}/u;
export function englishReport(c: Claim, rows: Row[], docs: Doc[]) {
  function english(value: string) {
    if (!han.test(value)) return value;
    const key = value.trim();
    const known = terms[key] || approved.get(key);
    if (known) return known;
    const answer = window
      .prompt(
        "Enter the English wording for this report. Original data stays unchanged.\n请输入英文译文，仅用于报表。\n\n" +
          value,
      )
      ?.trim();
    if (!answer || han.test(answer))
      throw Error(
        "Export cancelled. Provide English wording for the report. Your original entries are unchanged.",
      );
    approved.set(key, answer);
    return answer;
  }
  c.name = english(c.name);
  c.person = english(c.person);
  for (const r of rows) {
    for (const k of [
      "from",
      "to",
      "purpose",
      "remarks",
      "reason",
      "method",
    ] as const)
      r.f[k] = english(r.f[k]);
    r.waiver = english(r.waiver);
    if (!r.f.url && r.legs.some((l) => han.test(l.from) || han.test(l.to)))
      r.f.url = directions(r);
    for (const leg of r.legs) {
      leg.from = english(leg.from);
      leg.to = english(leg.to);
    }
  }
  for (const d of docs) if (d.remark) d.remark = english(d.remark);
}
