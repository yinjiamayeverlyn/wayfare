import { test, expect, type Page } from "@playwright/test";
test("temporary tabs, refresh, back navigation, close and explicit end", async ({
  page,
  context,
}) => {
  async function dashboard(p: Page, n: number) {
    await expect(
      p.getByText("Temporary session.", { exact: true }),
    ).toBeVisible();
    await expect(p.getByText(n + " files", { exact: true })).toBeVisible();
  }
  async function upload(p: Page) {
    await p.locator("aside").getByText("Upload documents").click();
    const buffer = await p.locator("header h1").screenshot();
    await p
      .locator(".drop input")
      .setInputFiles({
        name: "private-image.png",
        mimeType: "image/png",
        buffer,
      });
    await expect(
      p.locator(".doc .Completed,.doc .Needs,.doc .Failed"),
    ).toHaveCount(1, { timeout: 30000 });
    await p.locator("aside").getByText("Dashboard").click();
    await dashboard(p, 1);
  }
  await page.goto("/");
  await dashboard(page, 0);
  await upload(page);
  const other = await context.newPage();
  await other.goto("/");
  await dashboard(other, 0);
  await dashboard(page, 1);
  const stores = await page.evaluate(async () => ({
    db: await indexedDB.databases(),
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
  }));
  expect(stores).toEqual({ db: [], local: [], session: [] });
  await page.reload();
  await dashboard(page, 0);
  await upload(page);
  await page.goto("/index.html?away=1");
  await page.goBack();
  await dashboard(page, 0);
  await upload(page);
  await page.close();
  const fresh = await context.newPage();
  await fresh.goto("/");
  await dashboard(fresh, 0);
  await upload(fresh);
  fresh.once("dialog", (d) => d.accept());
  await fresh.getByRole("button", { name: "End session" }).click();
  await dashboard(fresh, 0);
});
