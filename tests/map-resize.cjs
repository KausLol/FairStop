// Start FairStop, then run node --test tests/map-resize.cjs with Playwright
// and Chromium installed. Set PLAYWRIGHT_CHANNEL=msedge to use Edge instead.
const assert = require("node:assert/strict");
const test = require("node:test");
const { chromium } = require("playwright");

test("The phone map stays painted during a drag and the release animation", async (t) => {
  const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, (route) => route.abort());
  await page.goto("http://127.0.0.1:3000/");
  const canvas = page.locator(".maplibregl-canvas");
  await canvas.waitFor({ state: "visible" });

  // Sample the canvas before compositing. A screenshot after the animation
  // misses the clear frame, and the HTML pin labels can hide the failure.
  const samples = await canvas.evaluateHandle((map) => {
    const probe = document.createElement("canvas");
    probe.width = probe.height = 32;
    const ctx = probe.getContext("2d", { willReadFrequently: true });
    const painted = [];
    let initial = true;
    new ResizeObserver(() => {
      if (initial) {
        initial = false;
        return;
      }
      ctx.clearRect(0, 0, 32, 32);
      ctx.drawImage(map, 0, 0, 32, 32);
      const pixels = ctx.getImageData(0, 0, 32, 32).data;
      painted.push(pixels.some((channel, i) => i % 4 === 3 && channel > 0));
    }).observe(map.closest(".maplibregl-map"));
    return painted;
  });

  const handle = page.locator(".sheetHandle");
  const { x, y, width } = await handle.boundingBox();
  await page.mouse.move(x + width / 2, y + 20);
  await page.mouse.down();
  await page.mouse.move(x + width / 2, y + 220, { steps: 10 });
  await page.mouse.up();
  await page.waitForFunction(
    () => document.querySelector("aside").offsetHeight < 60,
  );
  await handle.tap();
  await page.waitForFunction(
    () => document.querySelector("aside").offsetHeight > 480,
  );
  const frames = await samples.jsonValue();
  assert.ok(frames.length > 1, "Expected multiple canvas resizes");
  assert.ok(frames.every(Boolean), "Found a blank WebGL frame");
});
