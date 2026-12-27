import { T, Chinese, useLabel } from "./language";
import { Input } from "./Input";
import { useEffect, useRef, useState } from "react";
import { blank, save, type Row, type Leg } from "./db";
import { routeUrl } from "./calc";
export const browserKey = import.meta.env.VITE_MAPS_BROWSER_KEY;
let loading: Promise<void>;
function maps() {
  return (loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src =
      "https://maps.googleapis.com/maps/api/js?libraries=geometry,places&key=" +
      encodeURIComponent(browserKey);
    s.onload = () => resolve();
    s.onerror = reject;
    document.head.append(s);
  }));
}
function Address({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  const el = useRef<HTMLDivElement>(null),
    latest = useRef(onChange);
  latest.current = onChange;
  useEffect(() => {
    if (!browserKey) return;
    let disposed = false;
    maps()
      .then(async () => {
        const { PlaceAutocompleteElement } = (await google.maps.importLibrary(
          "places",
        )) as google.maps.PlacesLibrary;
        if (disposed) return;
        const a = new PlaceAutocompleteElement();
        a.addEventListener("gmp-select", async (event: any) => {
          const place = event.placePrediction.toPlace();
          await place.fetchFields({ fields: ["formattedAddress"] });
          latest.current(place.formattedAddress);
        });
        el.current?.replaceChildren(a);
      })
      .catch(() => {});
    return () => {
      disposed = true;
    };
  }, []);
  return (
    <label>
      <T>{label}</T>
      <Input value={value} onChange={(e) => onChange(e.target.value)} />
      <div ref={el} />
    </label>
  );
}
function MapView({ legs }: { legs: Leg[] }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    maps()
      .then(() => {
        if (!el.current) return;
        const map = new google.maps.Map(el.current),
          bounds = new google.maps.LatLngBounds();
        legs.forEach((l, i) => {
          const path = google.maps.geometry.encoding.decodePath(l.line);
          path.forEach((p) => bounds.extend(p));
          new google.maps.Polyline({ map, path, strokeColor: "#1873db" });
          if (!i)
            new google.maps.Marker({ map, position: path[0], label: "1" });
          new google.maps.Marker({
            map,
            position: path.at(-1),
            label: String(i + 2),
          });
        });
        map.fitBounds(bounds);
      })
      .catch(() => {});
  }, [legs]);
  return <div className="h-72" ref={el} />;
}
type Route = {
  distanceMeters: number;
  duration: string;
  legs: {
    distanceMeters: number;
    duration: string;
    polyline: { encodedPolyline: string };
  }[];
};
export function Routes({ r, evidence }: { r: Row; evidence: Row[] }) {
  const [choices, set] = useState<{ key: string; list: Route[] }>();
  const [local, updateLocal] = useState<Leg[] | null>(null);
  const legs = local || r.legs,
    key = JSON.stringify(legs);
  // Keep fast edits until the live query reflects this exact route.
  useEffect(() => {
    if (local && JSON.stringify(r.legs) === key) updateLocal(null);
  }, [r.legs, key, local]);
  function persist(next: Leg[]) {
    updateLocal(next);
    void save(r, { legs: next });
  }
  function update(i: number, p: Partial<Leg>) {
    const next = legs.map((l) => ({ ...l }));
    next[i] = { ...next[i], ...p, retrieved: "", seconds: "", line: "" };
    if (p.from !== undefined || p.to !== undefined) {
      if (legs[i].retrieved || legs.length > 1) next[i].km = "";
      if (i && p.from !== undefined)
        next[i - 1] = { ...blank(), from: next[i - 1].from, to: p.from };
    }
    persist(next);
  }
  async function retrieve() {
    try {
      const result = await fetch(new URL("api/routes", document.baseURI), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stops: [...legs.map((l) => l.from), legs.at(-1)!.to],
        }),
      }).then((x) => x.json());
      if (!result.routes?.length) throw Error(result.error || "No route found");
      set({ key, list: result.routes });
    } catch (e) {
      alert(String(e) + " Enter the distance from Google Maps manually.");
    }
  }
  return (
    <section>
      <div className="actions justify-between">
        <h3>Google Maps</h3>
        <a target="_blank" rel="noreferrer" href={routeUrl(r)}>
          <T>{"Open Google Maps ↗"}</T>
        </a>
      </div>
      {legs.map((l, i) => (
        <div key={i} className="grid sm:grid-cols-3 gap-3 mb-3">
          <Address
            label={i ? "Stop " + i : "Origin"}
            value={l.from}
            onChange={(from) => update(i, { from })}
          />
          {i === legs.length - 1 ? (
            <Address
              label="Destination"
              value={l.to}
              onChange={(to) => update(i, { to })}
            />
          ) : (
            <p>To {l.to}</p>
          )}
          <label>
            {legs.length === 1 ? (
              <T>Google Maps distance (KM)</T>
            ) : (
              "Leg " + (i + 1) + " (KM)"
            )}
            <Input
              aria-label={
                legs.length === 1
                  ? "Google Maps distance (KM)"
                  : "Leg " + (i + 1)
              }
              type="number"
              step=".001"
              min="0"
              value={l.km}
              onChange={(e) => update(i, { km: e.target.value })}
            />
            {l.retrieved ? (
              "Routes API · " +
              Number(l.km) * 1000 +
              " m · " +
              l.seconds +
              " · " +
              l.retrieved
            ) : (
              <T>Manual distance</T>
            )}
          </label>
        </div>
      ))}
      {legs.length === 1 &&
        evidence
          .filter(
            (x) =>
              x.type === "Maps" &&

              Number(x.f.reading) > 0,
          )
          .map((x) => (
            <div className="actions" key={x.id}>
              <span>
                <T>Screenshot</T> {x.f.from || "?"} &rarr; {x.f.to || "?"} (
                {x.f.reading} KM)
              </span>
              {(x.f.reading !== legs[0].km ||
                (x.f.from && x.f.from !== legs[0].from) ||
                (x.f.to && x.f.to !== legs[0].to)) && (
                <button
                  onClick={() =>
                    persist([
                      {
                        ...blank(),
                        from: x.f.from || legs[0].from,
                        to: x.f.to || legs[0].to,
                        km: x.f.reading,
                      },
                    ])
                  }
                >
                  <T>Use screenshot route</T>
                </button>
              )}
            </div>
          ))}
      <details open={legs.length > 1 || undefined}>
        <summary>
          <T>{"More options for multiple stops and API routes"}</T>
        </summary>
        <div className="actions">
          <button
            onClick={() =>
              persist([...legs, { ...blank(), from: legs.at(-1)!.to }])
            }
          >
            <T>{"+ Add leg"}</T>
          </button>
          {legs.length > 1 && (
            <button onClick={() => persist(legs.slice(0, -1))}>
              <T>{"Remove last leg"}</T>
            </button>
          )}

          <button onClick={retrieve}>
            <T>{"Get driving routes"}</T>
          </button>
        </div>
        {choices?.key === key &&
          choices.list.map((route, j) => (
            <button
              key={j}
              onClick={() =>
                persist(
                  route.legs.map((l, i) => ({
                    ...legs[i],
                    km: String(l.distanceMeters / 1000),
                    seconds: l.duration,
                    line: l.polyline.encodedPolyline,
                    retrieved: new Date().toISOString(),
                  })),
                )
              }
            >
              Use route {j + 1} · {route.distanceMeters / 1000} KM ·{" "}
              {route.duration}
            </button>
          ))}
        {browserKey && legs.every((l) => l.line) && <MapView legs={legs} />}
        <label>
          <T>{"Manual adjustment reason"}</T>
          <Input
            value={r.f.reason}
            onChange={(e) => save(r, {}, { reason: e.target.value })}
          />
        </label>
      </details>
    </section>
  );
}
