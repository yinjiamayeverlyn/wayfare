import { test, expect } from "@playwright/test";
import { extract } from "../src/extract";
test("Toll totals and transaction timestamps exclude balances and phone clocks", () => {
  expect(
    extract(
      "21:35\nTransaction date: 21 December 2026\nTransaction time: 8:15 PM\nToll RM3.00\nTotal paid RM3.50\nBalance RM105.20",
      "Toll",
      "a.png",
    ).f,
  ).toEqual({ date: "2026-12-21", time: "20:15", amount: "3.50" });
  expect(
    extract(
      "2026年12月20日 下午2:31\n过路费：RM 5.60\n余额：RM 25.40",
      "Toll",
      "a.png",
    ).f,
  ).toEqual({ date: "2026-12-20", time: "14:31", amount: "5.60" });
  expect(extract("Balance RM45.60", "Toll", "a.png").f.amount).toBeFalsy();
  expect(extract("RM4.00\nRM5.00", "Toll", "a.png").f.amount).toBeFalsy();
});
test("Google Maps endpoints, route summaries and ambiguous alternatives", () => {
  for (const text of [
    "Origin: Station\nDestination: Office\n17 min (12.5 km)",
    "Google Maps\nStation\nOffice\n17 min (12.5 km)",
    "起点：Station\n目的地：Office\n12.5 公里",
    "Station → Office 12.5 km",
  ]) {
    expect(extract(text, "Maps", "a.png").f).toMatchObject({
      from: "Station",
      to: "Office",
      reading: "12.5",
    });
  }
  expect(
    extract("Station to Office\n12 km\n14 km", "Maps", "a.png").f.reading,
  ).toBeFalsy();
});
