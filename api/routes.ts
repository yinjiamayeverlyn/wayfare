export default async function route(
  req: { method?: string; body: any },
  res: { json: (v: unknown) => unknown },
) {
  const key = process.env.ROUTES_KEY;
  if (req.method === "GET") return res.json({ enabled: !!key });
  const stops = req.body?.stops;
  if (
    !key ||
    req.method !== "POST" ||
    !Array.isArray(stops) ||
    stops.length < 2 ||
    stops.length > 27 ||
    !stops.every((x) => typeof x === "string" && x.trim() && x.length <= 300)
  )
    return res.json({
      error: "Check route addresses or configure ROUTES_KEY.",
    });
  const points = stops.map((address) => ({ address }));
  const response = await fetch(
    "https://routes.googleapis.com/directions/v2:computeRoutes",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask":
          "routes.distanceMeters,routes.duration,routes.legs.distanceMeters,routes.legs.duration,routes.legs.polyline.encodedPolyline",
      },
      body: JSON.stringify({
        origin: points[0],
        destination: points.at(-1),
        intermediates: points.slice(1, -1),
        travelMode: "DRIVE",
        computeAlternativeRoutes: points.length === 2,
      }),
    },
  );
  const data = await response.json();
  return res.json(
    data.routes
      ? { routes: data.routes }
      : {
          error:
            "Route unavailable. Check addresses and Routes API configuration.",
        },
  );
}
