// Grab places markers beside the two stops. Their glyphs may be absent in PDF text.
// Grab's PDF fonts sometimes encode radicals instead of ordinary Han characters.
export const heading = /\byour\s*trip\b|[您你]\s*的\s*[行⾏]\s*程/i;
export function grabLabels(raw: string) {
  return raw
    .normalize("NFKC")
    .replace(/(?<=\p{Script=Han})[ \t]+(?=\p{Script=Han})/gu, "")
    .replace(/[⻋車]/g, "车")
    .replace(/[您你]的行程/g, "Your Trip")
    .replace(
      /^[ \t]*(?:预订号|預訂號|订单编号|訂單編號|預訂編號|预订编号)/gm,
      "Booking ID",
    )
    .replace(
      /^[ \t]*(?:总计|總計|实际支付|實際支付|实付金额|實付金額)(?=[\s:0-9]|RM|MYR)/gm,
      "Total Paid",
    )
    .replace(
      /^[ \t]*(?:车费|车費|行程费用|行程費用)(?=[\s:0-9]|RM|MYR)/gm,
      "Fare",
    )
    .replace(/^[ \t]*(?:付款方式|支付方式)/gm, "Paid by")
    .replace(/^[ \t]*(?:其他费用|其他費用)/gm, "Other charges")
    .replace(/^[ \t]*(?:折扣|优惠|優惠)(?=[\s:0-9]|RM|MYR)/gm, "Discount")
    .replace(/(\d)\s*(?:分钟|分鐘)/g, "$1 mins")
    .replace(/(\d)\s*(?:小时|小時)/g, "$1 hr ")
    .replace(
      /(上午|下午|晚上|凌晨)\s*(\d{1,2}:\d{2})/g,
      (_, p, t) => t + (/下午|晚上/.test(p) ? "PM" : "AM"),
    );
}
export function englishVenue(value: string) {
  return value
    .replace(/\s*[,，]\s*/g, ", ")
    .replace(/鹅唛路|鵝嘜路/g, "Jalan Gombak")
    .replace(
      /([A-Za-z][A-Za-z0-9 '()-]*?)\s*路(?=,|$)/g,
      (_, road) => "Jalan " + road.trim(),
    )
    .replace(/(^|, )([^,]+?)\s*附近(?=,|$)/g, "$1near $2")
    .replace(/^lot\s/i, "Lot ")
    .trim();
}

const clock =
  /\b([01]?\d|2[0-3])\s*:\s*([0-5]\d)(?::\d\d)?\s*([ap]\s*\.?\s*m\.?)?(?!\d)/gi;
const distance = /\b(\d+(?:[.,]\d+)?)\s*kms?\b/i;
const duration =
  /\b(?:(\d+)\s*(?:hours?|hrs?|h)\s*)?(\d+)\s*(?:minutes?|mins?|m)\b|\b(\d+)\s*(?:hours?|hrs?|h)\b/i;
function venue(line: string) {
  return line
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .replace(
      /^(?:pick[ -]?up|drop[ -]?off|arrival|departure|from|to)(?: location| point)?\s*[:\-]?\s+/i,
      "",
    )
    .replace(/[\s|•·–-]+$/g, "")
    .trim();
}
export function grabTrip(text: string) {
  // Introductory sentences sometimes mention "your trip" before the real heading.
  const sections = text.split(heading).slice(1);
  const section =
    sections.find(
      (s) => distance.test(s.slice(0, 100)) && duration.test(s.slice(0, 100)),
    ) ?? sections.at(-1);
  if (section === undefined) return;
  // The section heading may be the last line on the preceding page.
  const block = section
    .replace(
      /^(\s*(?:\d+(?:[.,]\d+)?\s*km[s]?[^\n]*\n)?)\s*\[Page \d+\]\s*/i,
      "$1",
    )
    .replace(/^\s*details\b/i, "")
    .split(
      /^\s*(?:grab malaysia\s*$|follow us\s*$|\[page |(?:your )?(?:fare|payment|receipt|booking|trip) (?:details|breakdown|summary|id)|total paid|actual total|amount paid|trip fare|paid with|rate your|need help|help centre|thank you|get support|driver details|transaction id|reward points)/im,
    )[0];
  const header = block.slice(0, 120).split(/\d{1,2}:\d\d/)[0];
  const km = header.match(distance);
  const mins = header.match(duration);
  const tripKm = km?.[1].replace(",", ".") || "";
  const durationMin = mins
    ? String(60 * Number(mins[1] || mins[3] || 0) + Number(mins[2] || 0))
    : "";
  const result = {
    tripKm,
    durationMin,
    time: "",
    arrival: "",
    from: "",
    to: "",
  };
  let body = block;
  for (const m of [km, mins]) if (m) body = body.replace(m[0], "");
  body = body
    .replace(/^\s*(?:distance|duration)\s*[:|??-]*\s*$/gim, "")
    .replace(/^\s*[oO]\s+(?=\p{Lu})/gmu, "");
  const parts: string[] = [];
  const stops: { time: string; index: number; inline: string }[] = [];
  for (const line of body.split(/\n/)) {
    const matches = [...line.matchAll(clock)];
    if (!matches.length) {
      const v = venue(line);
      if (
        v &&
        !/^(?:[oOiIl]|pickup|dropoff|pick-up|drop-off|distance|duration|time|km|mins?)$/i.test(
          v,
        )
      )
        parts.push(v);
      continue;
    }
    const venueFirst =
      matches.length === 2 && !!venue(line.slice(0, matches[0].index));
    for (const [i, m] of matches.entries()) {
      const hour = Number(m[1]);
      if (m[3] && (hour < 1 || hour > 12)) continue;
      const h = m[3] ? (hour % 12) + (/^p/i.test(m[3]) ? 12 : 0) : hour;
      const before = i
        ? venueFirst
          ? line.slice(
              matches[i - 1].index! + matches[i - 1][0].length,
              m.index,
            )
          : ""
        : line.slice(0, m.index);
      const after = venueFirst
        ? ""
        : line.slice(m.index! + m[0].length, matches[i + 1]?.index);
      const inline = venue(before + " " + after);
      stops.push({
        time: String(h).padStart(2, "0") + ":" + m[2],
        index: parts.length,
        inline: /^[oOiIl]$/.test(inline) ? "" : inline,
      });
    }
  }
  if (stops.length !== 2) return result;
  const [a, b] = stops;
  result.time = a.time;
  result.arrival = b.time;
  const first = parts.slice(0, a.index).join(" ");
  const middle = parts.slice(a.index, b.index).join(" ");
  const last = parts.slice(b.index).join(" ");
  if (a.inline && b.inline) {
    result.from = a.inline;
    result.to = b.inline;
  } else if (
    !a.inline &&
    !b.inline &&
    a.index === b.index &&
    parts.length === 2
  ) {
    [result.from, result.to] = parts;
  } else if (first) {
    result.from = a.inline || first;
    result.to = b.inline || middle;
  } else {
    result.from = a.inline || middle;
    result.to = b.inline || last || (a.inline ? middle : "");
  }
  return result;
}

// Reconstruct visual lines for PDFs whose content stream lists the icons,
// venue column and timestamp column in separate runs.
export function visualLines(
  items: (
    | { str: string; transform: number[]; height: number; width: number }
    | { type: string }
  )[],
) {
  const words = items
    .filter((x) => "str" in x && x.str.trim())
    .map((x) => {
      if (!("str" in x)) throw Error("Unexpected PDF item");
      return {
        s: x.str.trim(),
        x: x.transform[4],
        y: x.transform[5],
        w: x.width,
        h: x.height,
      };
    })
    .sort((a, b) => b.y - a.y);
  const lines: (typeof words)[] = [];
  for (const word of words) {
    const row = lines.at(-1);
    if (
      row &&
      Math.abs(row[0].y - word.y) <=
        Math.max(2, Math.min(row[0].h, word.h) * 0.45)
    )
      row.push(word);
    else lines.push([word]);
  }
  return lines
    .map((row) =>
      row
        .sort((a, b) => a.x - b.x)
        .map(
          (v, i) =>
            (i && v.x - row[i - 1].x - row[i - 1].w > v.h * 0.1 ? " " : "") +
            v.s,
        )
        .join(""),
    )
    .join("\n");
}
