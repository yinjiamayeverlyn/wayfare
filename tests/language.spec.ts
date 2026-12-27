import { test, expect } from "@playwright/test";
import { timestamp, englishDate } from "../src/dates";
import ExcelJS from "exceljs";
import { readFile } from "node:fs/promises";
test("bilingual timestamps prioritise capture dates over gauges and resolution", () => {
  for (const [raw, time] of [
    ["2026年12月22日 上午8:48", "08:48"],
    ["2026 年 12 月 22 日 下 午 8：48", "20:48"],
    ["22 December 2026 8:48 PM", "20:48"],
    ["December 22, 2026 12:48 AM", "00:48"],
    ["2026年12月22日 下午12:48", "12:48"],
  ]) {
    const f = timestamp(
      "RANGE 380 KM 08:43\n" + raw + "\n3072 x 4096 9.2 MB",
      true,
    );
    expect(englishDate(f.date)).toBe("22 December 2026");
    expect(f.time).toBe(time);
  }
  expect(timestamp("12MP 3072 x 4096 9.2 MB", true).date).toBe("");
  expect(timestamp("2026年2月30日 上午9:30", true).date).toBe("");
  expect(
    timestamp("08:43 RANGE\n上 午 8:48\nIMG20261222084805.JPG", true),
  ).toMatchObject({
    date: "2026-12-22",
    time: "08:48",
    source: expect.stringMatching(/filename/),
  });
});
test("Chinese self-drive controls keep English reports", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Language" }).click();
  await page.locator("aside").getByText("自驾报销").click();
  await page.getByText("+ 新增行程").click();
  const panel = page.locator(".panel");
  await panel.getByLabel("日期", { exact: true }).fill("2026-12-22");
  await panel.getByLabel("时间", { exact: true }).fill("08:48");
  await panel
    .getByLabel("行程目的", { exact: true })
    .selectOption({ label: "因公出行" });
  await panel.getByLabel("备注", { exact: true }).fill("客户会议");
  await panel.getByText("完成", { exact: true }).click();
  await expect(page.locator("tbody")).toContainText("22 December 2026");
  await page.locator("aside").getByText("导出与下载").click();
  async function download(name: string) {
    const dl = page.waitForEvent("download");
    await page.getByRole("button", { name, exact: true }).click();
    return readFile(await (await dl).path());
  }
  const csv = (await download("CSV")).toString();
  expect(csv).toContain("22 December 2026");
  expect(csv).toContain("Client meeting");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await download("Excel")) as any);
  const sheet = wb.getWorksheet("Self-Drive Claims")!;
  expect(sheet.getCell("A2").numFmt).toBe("[$-809]dd mmmm yyyy");
  expect(sheet.getCell("D2").value).toBe("Work-related travel");
  await page.locator("aside").getByText("自驾报销").click();
  await page.locator("tbody").getByText("编辑").click();
  await expect(panel.getByLabel("备注", { exact: true })).toHaveValue(
    "客户会议",
  );
});
