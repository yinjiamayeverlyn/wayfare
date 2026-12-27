import { timestamp } from "./dates";
import { englishVenue } from "./grabTrip";

const unique = (values: string[]) =>
  new Set(values).size === 1 ? values[0] : "";
export function tollFields(text: string) {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const times = lines.filter((l) =>
    /transaction|paid on|payment date|exit time|交易|付款时间|日期|时间/i.test(
      l,
    ),
  );
  const preferred = timestamp(times.join("\n"), false);
  // Remove phone status clocks above the transaction and prefer a time near its date.
  const index = lines.findIndex((l) => timestamp(l, false).date);
  const stamp = timestamp(
    index >= 0 ? lines.slice(index).join("\n") : text,
    false,
  );
  const date = preferred.date || stamp.date;
  const time = preferred.time || stamp.time || timestamp(text, false).time;
  const prices: string[][] = [[], [], []];
  for (const [i, line] of lines.entries()) {
    if (
      /balance|refund|cashback|discount|estimated|余额|餘額|退款|优惠|預估|预估/i.test(
        line,
      )
    )
      continue;
    if (
      i &&
      /balance|refund|cashback|estimated|discount/i.test(lines[i - 1]) &&
      /^(?:RM|MYR)/i.test(line) &&
      !/[0-9]/.test(lines[i - 1])
    )
      continue;
    const label = line.match(
      /^(?:grand total|total(?: (?:toll|price|paid|amount)(?: paid)?)?|amount paid|toll(?: amount| charge| fee)?|amount|fare|transaction amount|payment amount|总计|總計|合计|合計|实付|實付|支付金额|交易金额|金额|金額|总额|總額)(?=\s|:|[-+]|RM|MYR|$)/i,
    );
    let rest = line.slice(label?.[0].length || 0).replace(/^[:\s]+/, "");
    if (label && !rest) rest = lines[i + 1] || "";
    const price = rest.match(
      /^[-+]?\s*(RM|MYR)?\s*[-+]?\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)(?:\s*(RM|MYR))?$/i,
    );
    if (!price || (!label && !price[1] && !price[3])) continue;
    const value = Number(price[2].replaceAll(",", ""));
    if (!Number.isFinite(value)) continue;
    const rank = !label
      ? 2
      : /total|paid|总计|總計|合计|合計|实付|實付|总额|總額/i.test(label[0])
        ? 0
        : 1;
    prices[rank].push(value.toFixed(2));
  }
  return {
    date,
    time,
    amount: unique(prices.find((group) => group.length) || []),
  };
}

const distances = /\b(\d+(?:[.,]\d+)?)\s*k[mＭ]\b/gi;
const clean = (s: string) =>
  englishVenue(
    s
      .replace(/^[^\p{L}\d]+/u, "")
      .replace(/^[AB○●◉◎〇]\s*[:.)]\s*/, "")
      .replace(/[|•·,;: -]+$/, "")
      .trim(),
  );
function place(s: string) {
  const name = clean(s);
  if (
    !name ||
    !/\p{L}/u.test(name) ||
    /^(?:your location|current location|choose (?:destination|starting point)|search|directions|google maps|driving|start|steps|preview|share|send to|options|route options|add stop|via |fastest|avoid|tolls?|我的位置|您的位置|当前位置|目前位置|选择起点|选择目的地|路线|驾车|开始|步骤|途经|添加经停点|导航|分享)\b/i.test(
      name,
    ) ||
    /^(?:我的位置|您的位置|当前位置|目前位置|路线|驾车|开始|步骤|途经|导航|分享|选择)/.test(
      name,
    ) ||
    /(\d+\s*(?:km|mins?|hours?|hr|分钟|小时)|\.{3}|…|\d+:\d+)/i.test(name)
  )
    return "";
  return name;
}
export function mapFields(text: string) {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const found = [...text.matchAll(distances)]
    .map((m) => m[1].replace(",", "."))
    .filter((n) => +n > 0);
  const reading = unique(found);
  let from = "",
    to = "";
  const names: string[] = [];
  for (const [i, line] of lines.entries()) {
    if (/^\[Page \d+\]/i.test(line)) continue;
    const trimmed = line.replace(/\s*[\d.,]+\s*km\b.*$/i, "").trim();
    const arrow = trimmed.match(/^(.+?)\s*(?:→|->|➜|\s+to\s+|至|到)\s*(.+)$/i);
    if (arrow && !/^send to/i.test(trimmed)) {
      from = place(arrow[1]);
      to = place(arrow[2]);
      break;
    }
    const origin = line.match(
      /^(?:from|origin|departure(?: location)?|starting point|start location|起点|出发地|出发地点|起點|出發地|A[.)])(?:\s*[:：]\s*|\s+|$)(.*)$/i,
    );
    const dest = line.match(
      /^(?:to|destination|arrival(?: location)?|end point|终点|目的地|到达地|到达地点|終點|B[.)])(?:\s*[:：]\s*|\s+|$)(.*)$/i,
    );
    if (origin) from = place(origin[1] || lines[i + 1] || "");
    if (dest) to = place(dest[1] || lines[i + 1] || "");
    if (/\d+\s*(?:km|mins?|分钟|hr)\b/i.test(line) && !origin && !dest) break;
    const name = place(line);
    if (name) names.push(name);
  }
  // Only trust unlabelled lines when the route header is an unambiguous pair.
  if (!from && !to && names.length === 2 && found.length) {
    [from, to] = names;
  }
  return { from, to, reading };
}
