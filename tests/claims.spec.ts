import { test, expect, type Page } from "@playwright/test";
import JSZip from "jszip";
import ExcelJS from "exceljs";
import { readFile } from "node:fs/promises";
async function image(page: Page, lines: string[]) {
  return Buffer.from(
    await page.evaluate((lines) => {
      const canvas = document.createElement("canvas");
      canvas.width = 800;
      canvas.height = lines.length * 58 + 60;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, 800, canvas.height);
      ctx.font = "36px Arial";
      ctx.fillStyle = "black";
      lines.forEach((l, i) => ctx.fillText(l, 30, 55 + i * 58));
      return canvas.toDataURL().split(",")[1];
    }, lines),
    "base64",
  );
}
test.beforeEach(async ({ page }) => {
  page.on("pageerror", (e) => console.log("error", e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") console.log(msg.text().slice(0, 150));
  });
  page.on("dialog", (d) => {
    console.log(d.message().slice(0, 200));
    d.accept();
  });
  await page.goto("/");
  await expect(page.getByText("Approved reimbursement")).toBeVisible();
});
test("images, batches, duplicate, failed, session navigation", async ({
  page,
}) => {
  const files = [];
  for (let i = 0; i < 15; i++)
    files.push({
      name: "departure" + i + ".png",
      mimeType: "image/png",
      buffer: await image(page, [
        "ODO " + (25680 + i) + " KM",
        "20/12/2026 08:35",
      ]),
    });
  await page.locator("aside").getByText("Upload documents").click();
  const input = page.locator(".drop input");
  await input.setInputFiles(files.slice(0, 10));
  await expect(page.locator(".doc")).toHaveCount(10);
  await input.setInputFiles(files.slice(10));
  await expect(page.locator(".doc")).toHaveCount(15);
  await input.setInputFiles(files[0]);
  await expect(page.locator(".doc .Completed")).toHaveCount(15, {
    timeout: 90000,
  });
  await page
    .locator(".doc")
    .first()
    .getByText("Review", { exact: true })
    .click();
  const field = page.getByLabel("Odometer (KM)");
  await expect(field).toHaveValue(/256\d\d/);
  await field.fill("30000");
  await page.getByText("Done", { exact: true }).click();
  await input.setInputFiles({
    name: "error.png",
    mimeType: "image/png",
    buffer: Buffer.from("invalid"),
  });
  await expect(page.locator(".Failed")).toHaveCount(1);
  await page.locator("aside").getByText("Dashboard").click();
  await page.locator("aside").getByText("Upload documents").click();
  await expect(page.locator(".doc")).toHaveCount(16);
  await page
    .locator(".doc")
    .first()
    .getByText("Review", { exact: true })
    .click();
  await expect(field).toHaveValue("30000");
});
test("Grab PDF, approval, report, restore, history and mobile", async ({
  page,
  context,
}) => {
  const pdf = await context.newPage();
  await pdf.setContent(
    '<div style="font:24px Arial">Grab<br>20/12/2026 10:15<br>From: Office<br>To: Venue<br>Fare: RM18.00<br>Toll: RM2.50<br>Actual Total Paid: RM20.50</div>',
  );
  const buffer = await pdf.pdf();
  await pdf.close();
  const nav = (s: string) => page.locator("aside").getByText(s).click();
  await nav("Upload documents");
  await page
    .locator(".drop input")
    .setInputFiles({ name: "grab.pdf", mimeType: "application/pdf", buffer });
  await expect(page.locator(".Completed")).toHaveCount(1);
  await page.getByText("Review", { exact: true }).click();
  for (const [label, value] of [
    ["Trip fare", "18.00"],
    ["Itemised toll", "2.50"],
    ["Actual total paid", "20.50"],
  ])
    await expect(page.getByLabel(label)).toHaveValue(value);
  await page.getByRole("button", { name: "Approved", exact: true }).click();
  await page.getByText("Done", { exact: true }).click();
  await nav("Dashboard");
  await expect(page.locator(".hero .text-4xl")).toHaveText("RM 20.50");
  await nav("Export & download");
  async function get(name: string) {
    const promise = page.waitForEvent("download", { timeout: 20000 });
    await page.getByRole("button", { name, exact: true }).click();
    return readFile(await (await promise).path());
  }
  const zip = await JSZip.loadAsync(await get("ZIP"));
  expect(
    await zip.file(/20261220_1015_GRAB_RM20.50_001.pdf/)[0].async("nodebuffer"),
  ).toEqual(buffer);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await zip.file(/xlsx$/)[0].async("nodebuffer")) as any);
  expect(wb.worksheets.length).toBe(8);
  expect(wb.worksheets[5].getCell("I2").value).toBe(20.5);
  expect((await get("CSV")).toString()).toContain("Office");
  const backup = await get("Export claim backup");
  await nav("Manage claim");
  await page.getByText("+ New claim").click();
  await nav("Dashboard");
  await expect(page.getByText("0 files", { exact: true })).toBeVisible();
  await nav("Claim history");
  await expect(page.locator(".doc")).toHaveCount(2);
  await nav("Manage claim");
  await page.locator("input[type=file]").setInputFiles({
    name: "backup.zip",
    mimeType: "application/zip",
    buffer: backup,
  });
  await expect(page.locator(".hero .text-4xl")).toHaveText("RM 20.50");
  await page.setViewportSize({ width: 375, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    375,
  );
});

test("multi-leg manual drive, late return, two tolls and approvals", async ({
  page,
}) => {
  const nav = (s: string) => page.locator("aside").getByText(s).click();
  const btn = (name: string) => page.getByRole("button", { name, exact: true });
  const panel = page.locator(".panel");
  await nav("Self-drive claims");
  await btn("+ New journey").click();
  const fill = async (label: string, value: string) => {
    const field = panel.getByLabel(label, { exact: true });
    await field.fill(value);
    await expect(field).toHaveValue(value);
  };
  await fill("Date", "2026-12-20");
  await fill("Time", "08:35");
  await panel.getByLabel("Origin").pressSequentially("Home");
  await expect(panel.getByLabel("Origin")).toHaveValue("Home");
  await fill("Destination", "Stop");
  await panel.getByLabel("Google Maps distance (KM)").fill("10");
  await panel.getByText(/More options for multiple stops/).click();
  await panel.getByText("+ Add leg").click();
  await fill("Destination", "Office");
  await panel.getByLabel("Leg 2").fill("15");
  await expect(
    panel.getByTestId("maps-distance").getByText("25 KM"),
  ).toBeVisible();
  const photo = async (name: string, lines: string[]) => ({
    name: name + ".png",
    mimeType: "image/png",
    buffer: await image(page, lines),
  });
  const attach = async (k: string, lines: string[]) =>
    panel
      .locator("label.btn")
      .filter({ hasText: "+ " + k })
      .locator("input")
      .setInputFiles(await photo(k, lines));
  await attach("Departure", ["ODO 25680 KM", "20/12/2026 08:35"]);
  await attach("Maps", ["Home to Office 25 km"]);
  await attach("Toll", ["Toll: RM1.50", "20/12/2026 10:00"]);
  await attach("Toll", ["Toll: RM2.00", "20/12/2026 09:00"]);
  await expect(panel.locator("tbody tr")).toHaveCount(4);
  await btn("Done").click();
  await nav("Missing documents");
  const missing = page
    .locator(".doc")
    .filter({ hasText: "Missing arrival odometer photograph" });
  await missing
    .locator("input")
    .setInputFiles(await photo("return", ["ODO 25735 KM", "20/12/2026 18:20"]));
  await nav("Upload documents");
  await expect(page.locator(".Completed")).toHaveCount(5, { timeout: 30000 });
  for (const k of ["Departure", "Return", "Maps", "Toll"]) {
    const card = page
      .locator(".doc")
      .filter({ hasText: k + ".png" })
      .first();
    await card.getByText("Review", { exact: true }).click();
    await panel
      .getByText(k === "Toll" ? "Approved" : "Verified", { exact: true })
      .last()
      .click();
    await btn("Done").click();
  }
  await page
    .locator(".doc")
    .filter({ hasText: "Toll.png" })
    .last()
    .getByText("Review", { exact: true })
    .click();
  await btn("Approved").click();
  await btn("Done").click();
  await nav("Self-drive claims");
  await expect(
    page
      .locator("main article")
      .last()
      .locator("tbody tr")
      .filter({ hasText: "Home" }),
  ).toHaveCount(1);
  await page
    .locator("main article")
    .last()
    .locator("tbody tr")
    .filter({ hasText: "Home" })
    .getByText("Edit")
    .click();
  await expect(
    panel.getByTestId("odo-distance").getByText("55 KM"),
  ).toBeVisible();
  await expect(panel.getByLabel("Stop 1")).toHaveValue("Stop");
  await expect(panel.getByText(/Mileage RM 17.50/)).toBeVisible();
  await btn("Approved").click();
  await btn("Done").click();
  await nav("Dashboard");
  await expect(page.locator(".hero .text-4xl")).toHaveText("RM 21.00");
  await nav("All records");
  const times = await page.locator("tbody tr td:first-child").allTextContents();
  expect(times.slice(0, 5)).toEqual(times.slice(0, 5).sort());
  await nav("Export & download");
  const download = page.waitForEvent("download", { timeout: 20000 });
  await btn("Excel").click();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(await (await download).path());
  const [summary, all, drive, odo, tolls, grab, unresolved, index] =
    workbook.worksheets;
  expect(summary.getCell("B16").value).toBe(21);
  expect(all.rowCount).toBe(7);
  expect(drive.getCell("E2").value).toBe(25);
  expect(drive.getCell("G2").value).toBe(17.5);
  expect(drive.getCell("H2").value).toBe(3.5);
  expect(drive.getCell("I2").value).toBe(21);
  expect(drive.getCell("L2").value).toBe(55);
  expect(odo.getCell("E2").value).toBe(25680);
  expect(odo.getCell("E3").value).toBe(25735);
  expect(tolls.getCell("E2").value).toBe(2);
  expect(tolls.getCell("E3").value).toBe(1.5);
  expect(grab.rowCount).toBe(1);
  expect(unresolved.rowCount).toBe(1);
  expect(index.rowCount).toBe(6);
  expect(new Set(index.getColumn(3).values.slice(2)).size).toBe(5);
});
test("scanned PDF, unknown payment, recovery, damaged backup and rate snapshot", async ({
  page,
  context,
}) => {
  const nav = (s: string) => page.locator("aside").getByText(s).click();
  const pdf = await context.newPage();
  const scan = await image(page, [
    "Grab",
    "20/12/2026 10:15",
    "Estimated fare: RM105.50",
  ]);
  await pdf.setContent(
    '<img src="data:image/png;base64,' + scan.toString("base64") + '">',
  );
  const buffer = await pdf.pdf();
  await pdf.close();
  await nav("Upload documents");
  await page
    .locator(".drop input")
    .setInputFiles({ name: "grab.pdf", mimeType: "application/pdf", buffer });
  await expect(page.locator(".Completed,.Needs")).toHaveCount(1);
  await page
    .locator(".doc")
    .getByRole("button", { name: "Review", exact: true })
    .click();
  await expect(page.getByLabel("Actual total paid")).toHaveValue("");
  await expect(page.getByLabel("Date", { exact: true })).toHaveValue(
    "2026-12-20",
  );
  await page.getByLabel("Actual total paid").fill("19.99");
  await page.getByText("Done", { exact: true }).click();
  await page.locator(".doc").getByText("Retry OCR").click();
  await expect(page.locator(".toast")).toBeVisible();
  await expect(page.locator(".toast")).toHaveCount(0);
  await page
    .locator(".doc")
    .getByRole("button", { name: "Review", exact: true })
    .click();
  await expect(page.getByLabel("Actual total paid")).toHaveValue("19.99");
  await page.getByText("Done", { exact: true }).click();
  await nav("Settings");
  await page.getByLabel("Rate per KM").fill("1.25");
  await page.getByLabel("Rate per KM").blur();
  await nav("Dashboard");
  await expect(page.getByText("RM 0.70", { exact: true })).toBeVisible();
  await nav("Manage claim");
  const damaged = new JSZip();
  damaged.file("claim.json", '{"version":2}');
  const dialog = page.waitForEvent("dialog");
  await page.locator("input[type=file]").setInputFiles({
    name: "bad.zip",
    mimeType: "application/zip",
    buffer: await damaged.generateAsync({ type: "nodebuffer" }),
  });
  expect((await dialog).message()).toContain("failed");
  await nav("Claim history");
  await expect(page.locator(".doc")).toHaveCount(1);
  await nav("Dashboard");
  await expect(page.getByText("1 files", { exact: true })).toBeVisible();
});

test("Self-drive evidence first, link, correct and reopen", async ({
  page,
}) => {
  const nav = () =>
    page.locator("aside").getByText("Self-drive claims").click();
  await nav();
  const upload = async (label: string, inputs: string[][]) => {
    const files = await Promise.all(
      inputs.map(async (lines, i) => ({
        name: label + i + ".png",
        mimeType: "image/png",
        buffer: await image(page, lines),
      })),
    );
    await page
      .locator("article label.btn")
      .filter({ hasText: label })
      .locator("input")
      .setInputFiles(files);
  };
  await upload("Odometer photos", [
    ["ODO 10125 KM", "20/12/2026 09:15"],
    ["ODO 10100 KM", "20/12/2026 08:30"],
  ]);
  await upload("Toll receipts", [
    ["Toll: RM2.00", "20/12/2026 09:00"],
    ["Toll: RM1.50", "20/12/2026 08:45"],
  ]);
  await upload("Maps screenshots", [["Home to Office 25 km"]]);
  const rows = page.locator("main article").first().locator("tbody tr");
  await expect(rows).toHaveCount(5);
  await expect(rows.first()).toContainText("10100 KM");
  await expect(rows.nth(3)).toContainText("10125 KM");
  await expect(page.locator("main .Processing,main .Pending")).toHaveCount(0);
  await page.getByText("+ New journey").click();
  const panel = page.locator(".panel");
  const field = (name: string) => panel.getByLabel(name, { exact: true });
  await field("Departure photo").selectOption({ index: 1 });
  await expect(field("Date")).toHaveValue("2026-12-20");
  await expect(field("Time")).toHaveValue("08:30");
  await field("Arrival photo").selectOption({ index: 1 });
  await expect(
    panel.getByTestId("odo-distance").getByText("25 KM"),
  ).toBeVisible();
  await field("Purpose").selectOption({ label: "Home to workplace" });
  await field("Remarks").fill("Client briefing");
  await field("Add toll receipt (optional)").selectOption({ index: 1 });
  await expect(
    field("Add toll receipt (optional)").locator("option"),
  ).toHaveCount(2);
  await field("Add toll receipt (optional)").selectOption({ index: 1 });
  await field("Google Maps evidence").selectOption({ index: 1 });
  await expect(panel.locator("tbody tr")).toHaveCount(5);
  await field("Saved Google Maps URL").fill("https://maps.app.goo.gl/example");
  await expect(field("Origin")).toHaveValue("Home");
  await expect(field("Destination")).toHaveValue("Office");
  const receipt = panel
    .locator("fieldset")
    .filter({ hasText: "Toll receipts1.png" });
  await receipt.getByLabel("Date").fill("2026-12-21");
  await receipt.getByLabel("Time").fill("11:44");
  await receipt.getByLabel("Receipt total").fill("4.25");
  await expect(field("Google Maps distance (KM)")).toHaveValue("25");
  await expect(
    panel.getByRole("link", { name: /Open Google Maps/ }),
  ).toHaveAttribute("href", "https://maps.app.goo.gl/example");
  await field("Time").fill("08:31");
  await field("Departure photo").selectOption("");
  await expect(panel.locator("tbody tr")).toHaveCount(4);
  await field("Departure photo").selectOption({ index: 1 });
  await expect(field("Time")).toHaveValue("08:31");
  await panel.getByText("Done", { exact: true }).click();
  await page.locator("aside").getByText("Dashboard").click();
  await nav();
  await expect(rows).toHaveCount(5);
  await page.locator("main article").last().getByText("Edit").click();
  await expect(receipt.getByLabel("Date")).toHaveValue("2026-12-21");
  await expect(receipt.getByLabel("Time")).toHaveValue("11:44");
  await expect(receipt.getByLabel("Receipt total")).toHaveValue("4.25");
  await expect(field("Remarks")).toHaveValue("Client briefing");
  await expect(field("Purpose")).toHaveValue("Home to workplace");
  await expect(panel.locator("tbody tr")).toHaveCount(5);
  await expect(field("Time")).toHaveValue("08:31");
  await panel.getByText("Done", { exact: true }).click();
  await page.getByText("+ New journey").click();
  await expect(field("Departure photo").locator("option")).toHaveCount(1);
  await expect(
    field("Add toll receipt (optional)").locator("option"),
  ).toHaveCount(1);
});

test("Grab attachment remarks follow each file through removal, export and restore", async ({
  page,
  context,
}) => {
  const nav = (name: string) => page.locator("aside").getByText(name).click();
  const btn = (name: string) => page.getByRole("button", { name, exact: true });
  async function get(name: string) {
    const dl = page.waitForEvent("download");
    await btn(name).click();
    return readFile(await (await dl).path());
  }
  const pdf = await context.newPage();
  await pdf.setContent(
    '<div style="font:24px Arial">Grab<br>20/12/2026 10:15<br>From: Office<br>To: Venue<br>Actual Total Paid: RM20.50<br>Booking ID: TEST-42</div>',
  );
  const original = await pdf.pdf();
  await pdf.close();
  await nav("Grab claims");
  await page.locator("article input[type=file]").setInputFiles({
    name: "grab.pdf",
    mimeType: "application/pdf",
    buffer: original,
  });
  await expect(page.locator("tbody")).toContainText("20.50");
  await btn("Edit").click();
  const panel = page.locator(".panel");
  const note = "Pickup at Gate B",
    other = "South entrance";
  const first = await image(page, [
    "Actual Total Paid: RM99.00",
    "Pickup: Elsewhere",
  ]);
  const second = await image(page, ["South entrance"]);
  const attach = async (...buffers: Buffer[]) => {
    const chooser = page.waitForEvent("filechooser");
    await btn("Add attachment").click();
    await (
      await chooser
    ).setFiles(
      buffers.map((buffer) => ({
        name: "map.png",
        mimeType: "image/png",
        buffer,
      })),
    );
  };
  const fields = panel.locator("textarea");
  await expect(fields).toHaveCount(0);
  await attach(first, await image(page, ["Remove this image"]));
  await expect(fields).toHaveCount(2);
  await fields.nth(0).fill(note);
  await fields.nth(1).fill("Temporary remark");
  await attach(second);
  await expect(fields).toHaveCount(3);
  await fields.nth(2).fill(other);
  await panel
    .locator("section")
    .getByText("Remove", { exact: true })
    .nth(1)
    .click();
  await expect(fields).toHaveCount(2);
  await expect(fields.nth(0)).toHaveValue(note);
  await expect(fields.nth(1)).toHaveValue(other);
  await expect(panel.getByLabel("Actual total paid")).toHaveValue("20.50");
  await expect(panel.getByLabel("Pickup venue")).toHaveValue("Office");
  await expect(btn("Approved")).toBeEnabled();
  await btn("Done").click();
  await expect(page.locator("tbody")).toContainText(note);
  await btn("+ Grab trip").click();
  await expect(fields).toHaveCount(0);
  await attach(await image(page, ["Different trip"]));
  await expect(panel.getByText(/Missing .*Grab receipt/)).toBeVisible();
  await expect(btn("Approved")).toBeDisabled();
  await btn("Done").click();
  await nav("Export & download");
  const zip = await JSZip.loadAsync(await get("ZIP"));
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await zip.file(/xlsx$/)[0].async("nodebuffer")) as any);
  const sheet = wb.getWorksheet("Grab Claims")!;
  const index = wb.getWorksheet("File Index")!;
  for (const [remark, buffer] of [
    [note, first],
    [other, second],
  ] as const) {
    const row = index
      .getRows(2, index.rowCount - 1)!
      .find((row) => row.getCell(10).value === remark)!;
    const filename = row.getCell(3).value as string;
    expect(filename).toContain("GRAB_ATTACHMENT_TEST-42");
    expect(sheet.getCell("R2").value).toContain(filename + " - " + remark);
    expect(
      await zip
        .file(
          Object.keys(zip.files).find((path) =>
            path.endsWith("/Grab/Attachments/" + filename),
          )!,
        )!
        .async("nodebuffer"),
    ).toEqual(buffer);
  }
  expect(sheet.getCell("I2").value).toBe(20.5);
  const backup = await get("Export claim backup");
  await page.locator("input[type=file]").setInputFiles({
    name: "restored.zip",
    mimeType: "application/zip",
    buffer: backup,
  });
  await expect(page.locator("h1")).toHaveText("Dashboard");
  await nav("Grab claims");
  await page
    .locator("tbody tr")
    .filter({ hasText: "Gate B" })
    .getByText("Edit")
    .click();
  await expect(fields.nth(0)).toHaveValue(note);
  await expect(fields.nth(1)).toHaveValue(other);
  await expect(panel.locator(".doc")).toHaveCount(3);
});
