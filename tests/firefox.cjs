// Optional browser regression. Start npm run dev on port 3000, then run
// npm install --no-save playwright && npx playwright install firefox
// node --test tests/firefox.cjs
const assert = require("node:assert/strict");
const test = require("node:test");
const { firefox } = require("playwright");

for (const path of ["/", "/?map=svg"]) {
  test(`Firefox can use ${path} with the dev socket blocked`, async (t) => {
    const browser = await firefox.launch({ headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 1440, height: 920 },
    });
    page.setDefaultTimeout(10000);
    let blocked = false;
    await page.routeWebSocket("**/_next/hmr**", (socket) => {
      blocked = true;
      socket.close({ code: 1011, reason: "Simulated connection failure" });
    });
    await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, (route) => route.abort());
    await page.goto("http://127.0.0.1:3000" + path, {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    await page.locator(".startupNotice").waitFor({ state: "detached" });
    assert.ok(await page.locator(".sheetHandle").isHidden());
    await button("How it works").click();
    await page.getByRole("dialog").waitFor();
    await button("Close").click();
    await button("Rent").click();
    await page
      .locator(".swatches, .rentNotice:not(:has-text('Loading'))")
      .waitFor();
    if (await page.locator(".swatches").count()) {
      await page.locator(".amount").first().waitFor();
    } else {
      assert.match(
        await page.locator(".rentNotice").innerText(),
        /No rent data for 2 BHK/,
      );
    }
    await button("Commute").click();
    assert.ok(blocked, "Test requires the development server on port 3000");

    const area = await page.locator(".map").boundingBox();
    const pin = page.locator(".pin").first();
    const start = await pin.boundingBox();
    await page.mouse.move(area.x + 90, area.y + area.height / 2);
    await page.mouse.down();
    await page.mouse.move(area.x + 150, area.y + area.height / 2, {
      steps: 12,
    });
    await page.mouse.up();
    await page.waitForFunction(
      (x) =>
        Math.abs(document.querySelector(".pin").getBoundingClientRect().x - x) >
        15,
      start.x,
    );
  });
}

test("Phone panel resizes without losing the plan", async (t) => {
  const browser = await firefox.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, (route) => route.abort());
  await page.goto("http://127.0.0.1:3000/?map=svg");
  await page.locator(".startupNotice").waitFor({ state: "detached" });
  const handle = page.locator(".sheetHandle");
  const name = page.getByLabel("Name of person 1");
  await name.fill("Alex");
  const mapHeight = async () =>
    (await page.locator(".map").boundingBox()).height;
  const initial = await mapHeight();
  await handle.tap();
  await page.getByRole("button", { name: "Show plan" }).waitFor();
  assert.ok((await mapHeight()) > 750);
  assert.ok(await name.isHidden());
  await handle.tap();
  assert.equal(await name.inputValue(), "Alex");
  const { x, y, width } = await handle.boundingBox();
  await page.mouse.move(x + width / 2, y + 20);
  await page.mouse.down();
  await page.mouse.move(x + width / 2, y - 110, { steps: 8 });
  await page.mouse.up();
  await page.locator('aside[data-sheet="expanded"]').waitFor();
  assert.ok((await mapHeight()) < initial);
  await page.locator(".target").first().tap();
  await page.locator(".instruction").waitFor();
  assert.equal(await mapHeight(), 844);
});
