import { test, expect } from "@playwright/test";
import { grabTrip } from "../src/grabTrip";
import ExcelJS from "exceljs";
test("Your Trip variants", () => {
  expect(
    grabTrip(
      "Your Trip\n[Page 2]\n12.8 km ? 25 mins\n?\nKL Sentral\n1:05PM\n?\nMid Valley\n1:30PM\nGrab Malaysia\nOffice Address",
    ),
  ).toEqual({
    from: "KL Sentral",
    to: "Mid Valley",
    time: "13:05",
    arrival: "13:30",
    tripKm: "12.8",
    durationMin: "25",
  });
  for (const body of [
    "KL Sentral 1:05 PM Mid Valley 1:30 PM",
    "O KL Sentral\n1:05 PM\nO Mid Valley\n1:30 PM",
    "● KL Sentral\n1:05 PM\n◆ Mid Valley\n1:30 PM",
    "13:05\nKL Sentral\n13:30\nMid Valley",
    "13:05 KL Sentral\n13:30 Mid Valley",
    "KL Sentral 1:05 pm\nMid Valley 1:30 pm",
    "KL Sentral\nMid Valley\n13:05\n13:30",
  ]) {
    expect(
      grabTrip(
        "Receipt issued 09:01\nYour Trip\n12.8 km • 25 mins\n" +
          body +
          "\nFare breakdown\n16:55",
      ),
    ).toEqual({
      from: "KL Sentral",
      to: "Mid Valley",
      time: "13:05",
      arrival: "13:30",
      tripKm: "12.8",
      durationMin: "25",
    });
  }
  expect(
    grabTrip("Your Trip\n31 km | 1 hr 15 min\nAirport\n23:45\nHotel\n00:59")
      ?.durationMin,
  ).toBe("75");
  expect(grabTrip("Your Trip\nKL Sentral\n13:05")?.arrival).toBe("");
});
for (const mode of ["PDF", "PNG"])
  test("Your Trip " + mode, async ({ page, context }) => {
    await page.goto("/");
    const fixture = await context.newPage();
    await fixture.setViewportSize({ width: 730, height: 540 });
    await fixture.setContent(
      "<style>body{font:28px Arial;padding:20px;line-height:1.6}i{display:inline-block;background:#0788ab;width:11px;height:11px;border-radius:50%;margin-right:16px}span{float:right}</style>Grab<br>Issued 20/12/2026 17:20<br>Actual Total Paid: RM20.50<br><b>Your Trip</b><br>12.8 km • 25 mins<br>" +
        (mode === "PDF"
          ? "<div><span>1:05 PM</span><i></i>KL Sentral</div><div><span>1:30 PM</span><i></i>Mid Valley</div>"
          : "KL Sentral<br>1:05 PM<br>Mid Valley<br>1:30 PM"),
    );
    const buffer =
      mode === "PDF"
        ? await fixture.pdf({ printBackground: true })
        : await fixture.screenshot();
    await fixture.close();
    await page.locator("aside").getByText("Upload documents").click();
    await page.locator(".drop input").setInputFiles({
      name: "receipt." + mode,
      mimeType: mode === "PDF" ? "application/pdf" : "image/png",
      buffer,
    });
    await expect(page.locator(".doc .Completed,.doc .Needs")).toHaveCount(1);

    await page
      .locator(".doc")
      .getByRole("button", { name: "Review", exact: true })
      .click();
    const input = (name: string) =>
      page.locator(".panel").getByLabel(name, { exact: true });
    for (const [k, v] of Object.entries({
      "Pickup venue": "KL Sentral",
      "Arrival venue": "Mid Valley",
      "Pickup time": "13:05",
      "Arrival time": "13:30",
      "Trip distance (KM)": "12.8",
      "Duration (minutes)": "25",
      "Actual total paid": "20.50",
    }))
      await expect(input(k)).toHaveValue(v, { timeout: 2500 });
    await input("Pickup venue").fill("KL Sentral Main Entrance");
    await page.getByText("Done", { exact: true }).click();
    await page.getByText("Retry OCR", { exact: true }).click();
    await expect(page.locator(".doc .Completed,.doc .Needs")).toHaveCount(1);
    await page.locator("aside").getByText("Dashboard").click();
    await page.locator("aside").getByText("Grab claims").click();
    await expect(page.locator("tbody")).toContainText(
      "KL Sentral Main Entrance",
    );
    await expect(page.locator("tbody")).toContainText("Arrival 13:30");
    await page.locator("aside").getByText("Export & download").click();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Excel", exact: true }).click();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(await (await download).path());
    const grab = wb.getWorksheet("Grab Claims")!;
    expect(grab.getCell("C2").value).toBe("KL Sentral Main Entrance");
    expect(grab.getCell("D2").value).toBe("Mid Valley");
    expect(grab.getCell("O2").value).toBe(12.8);
    expect(grab.getCell("P2").value).toBe(25);
  });
