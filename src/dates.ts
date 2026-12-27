export function englishDate(iso: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(iso)) return iso;
  const date = new Date(iso + "T00:00:00Z");
  return isNaN(+date)
    ? ""
    : date.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      });
}
function valid(y: number, m: number, d: number) {
  if (
    y < 1900 ||
    y > 2099 ||
    m < 1 ||
    m > 12 ||
    d < 1 ||
    new Date(Date.UTC(y, m - 1, d)).getUTCDate() !== d
  )
    return "";
  return [y, String(m).padStart(2, "0"), String(d).padStart(2, "0")].join("-");
}
export function timestamp(raw: string, photo: boolean) {
  const t = raw
    .normalize("NFKC")
    .replace(/([上下])\s*午/g, "$1午")
    .replace(/早\s*上/g, "早上")
    .replace(/晚\s*上/g, "晚上");
  const camera = photo
    ? t.match(
        /\bIMG[_ -]?((?:19|20)\d\d)(\d\d)(\d\d)[_ -]?([01]\d|2[0-3])([0-5]\d)[0-5]\d\b/i,
      )
    : null;
  let date = "",
    time = "",
    source = "";
  const clock =
    /(上午|下午|早上|晚上|中午|凌晨)?\s*\b([01]?\d|2[0-3])\s*:\s*([0-5]\d)(?::\d\d)?\s*(am|pm)?\b/i;
  const readTime = (s: string) => {
    const a = s.match(clock);
    if (!a) return "";
    const mer = a[1] || a[4];
    if (mer && +a[2] > 12) return "";
    return (
      String(
        mer ? (+a[2] % 12) + (/pm|下午|晚上|中午/i.test(mer) ? 12 : 0) : +a[2],
      ).padStart(2, "0") +
      ":" +
      a[3]
    );
  };
  const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
  for (const line of t.split("\n")) {
    const cleaned = line
      .replace(/(\d)\s*年\s*/g, "$1-")
      .replace(/(\d)\s*月\s*/g, "$1-")
      .replace(/(\d)\s*[日号號]/g, "$1 ");
    const match = cleaned.match(
      /\b(\d{4}|\d{1,2})[./ -](\d{1,2}|[a-z]{3,9})[./ -](\d{4}|\d{1,2})\b/i,
    );
    const us = cleaned.match(/\b([a-z]{3,9}) (\d{1,2}),? (\d{4})\b/i);
    if (!match && !us) continue;
    let [, d, m, y] = match || [us![0], us![2], us![1], us![3]];
    if (d.length === 4) [d, y] = [y, d];
    date = valid(+y, +m || months.indexOf(m.slice(0, 3).toLowerCase()) + 1, +d);
    if (!date) continue;
    time = readTime(
      cleaned.slice(
        cleaned.indexOf(match?.[0] || us![0]) + (match?.[0] || us![0]).length,
      ),
    );
    break;
  }
  const meridian = t
    .split("\n")
    .find((l) => /上午|下午|晚上|早上|凌晨|中午/.test(l) && readTime(l));
  if (!time && meridian) time = readTime(meridian);
  if (camera) {
    const cd = valid(+camera[1], +camera[2], +camera[3]),
      ct = camera[4] + ":" + camera[5];
    if (
      cd &&
      (!date || !time) &&
      (!time || time === ct) &&
      (!date || date === cd)
    ) {
      date = cd;
      time = ct;
      source = "Gallery filename in image - verify capture time";
    } else if (cd && (cd !== date || ct !== time))
      source = "Conflicting gallery timestamps - review";
  }
  if (!time && (!photo || !/\b(range|odo|trip disp)\b/i.test(t)))
    time = readTime(t);
  if (
    photo &&
    date &&
    time &&
    !source &&
    /调整|調整|IMG[_ -]?\d{8}|photo details/i.test(t)
  )
    source = "Gallery details - check original";
  return { date, time, source };
}
