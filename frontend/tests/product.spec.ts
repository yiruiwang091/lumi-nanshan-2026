import { test, expect, type WebSocketRoute } from "@playwright/test";

test("same session: remote, projector and two personal portals", async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo");
  await page.getByRole("button", { name: /Launch demo/ }).click();
  const remote = page.getByRole("region", { name: "Presenter remote" });
  const display = page.getByRole("region", { name: "Shared display" });
  const listeners = page.getByRole("region", { name: "Listener portal" });
  await expect(listeners).toHaveCount(2);
  await expect(remote.locator(".audience-stat b")).toHaveText("2");
  await remote.getByRole("button", { name: "Next slide" }).click();
  await expect(
    display.getByRole("heading", { name: "Pixel Pitch", exact: true }),
  ).toBeVisible();
  const pad = remote.getByLabel("Digital pointer touchpad");
  const bounds = await pad.boundingBox();
  if (!bounds) throw new Error("Missing pointer touchpad");
  await page.mouse.move(
    bounds.x + bounds.width * 0.52,
    bounds.y + bounds.height * 0.5,
  );
  await page.mouse.click(
    bounds.x + bounds.width * 0.52,
    bounds.y + bounds.height * 0.5,
  );
  await expect(display.locator(".digital-pointer")).toBeVisible();
  await remote.getByRole("button", { name: /Spotlight/ }).click();
  await expect(display.locator(".spotlight-mask")).toBeVisible();
  await remote.getByRole("button", { name: /Highlight/ }).click();
  await remote.getByRole("button", { name: /AI 解读/ }).click();
  await expect(listeners.nth(0).locator(".explanation-card")).toBeVisible();
  await expect(listeners.nth(1).locator(".explanation-card")).toBeVisible();
  const a = await listeners.nth(0).locator(".explain-english").textContent();
  const b = await listeners.nth(1).locator(".explain-english").textContent();
  expect(a).not.toBe(b);
  await page.screenshot({
    path: testInfo.outputPath("demo-1440x900.png"),
    fullPage: true,
    animations: "disabled",
  });
  await listeners
    .nth(0)
    .getByRole("button", { name: /Switch Major/ })
    .click();
  await listeners
    .nth(0)
    .getByRole("button", { name: "Business & Finance" })
    .click();
  await listeners
    .nth(0)
    .getByRole("button", { name: /Compare/ })
    .click();
  await expect(listeners.nth(0).locator(".comparison-grid")).toBeVisible();
  await expect(listeners.nth(1).locator(".comparison-grid")).toHaveCount(0);
  await expect(listeners.nth(1).locator(".explain-english")).toHaveText(b!);
  await remote.getByRole("button", { name: /Q&A/ }).click();
  await listeners
    .nth(1)
    .getByRole("button", { name: /Smart Question/ })
    .click();
  await expect(listeners.nth(1).locator(".question-panel h3")).toBeVisible();
  await listeners
    .nth(0)
    .getByRole("button", { name: /I'm Lost/ })
    .click();
  await expect(remote.getByText("未听懂 1")).toBeVisible();
  await remote.getByRole("button", { name: /结束 End/ }).click();
  await remote.getByRole("button", { name: "结束讲解", exact: true }).click();
  await expect(display.getByText("Session complete")).toBeVisible();
  expect(errors).toEqual([]);
});

test("standalone routes, independent tabs and responsive screenshots", async ({
  page,
  request,
  browser,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /听见/ })).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("landing-1440x900.png"),
    animations: "disabled",
  });
  await page.getByRole("link", { name: /I'm Presenting/ }).click();
  await page.getByRole("button", { name: /Create session/ }).click();
  const code = await page.locator(".session-code").textContent();
  const session = code!;
  const privateLink = await page
    .getByRole("link", { name: "私密讲解遥控器" })
    .getAttribute("href");
  const token = new URL(privateLink!).hash;
  const presenter = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  const listener = await browser.newPage({
    viewport: { width: 430, height: 932 },
  });
  const projector = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
  });
  const listenerSockets: WebSocketRoute[] = [];
  await listener.routeWebSocket("**/ws/**", (ws) => {
    ws.connectToServer();
    listenerSockets.push(ws);
  });
  await presenter.goto("http://127.0.0.1:8001/presenter/" + session + token);
  await listener.goto("http://127.0.0.1:8001/join/" + session);
  await listener.getByRole("button", { name: "Media & Design" }).click();
  await listener.getByRole("button", { name: /Start Listening/ }).click();
  await projector.goto("http://127.0.0.1:8001/display/" + session + token);
  await expect(presenter.getByText(/已连接/)).toBeVisible();
  await expect(listener.getByText(/已连接/)).toBeVisible();
  await expect(projector.getByText(/已连接/)).toBeVisible();
  await presenter.getByRole("button", { name: "Next slide" }).click();
  await presenter.getByRole("button", { name: /Highlight/ }).click();
  await presenter.getByRole("button", { name: /AI 解读/ }).click();
  await expect(listener.locator(".explanation-card")).toBeVisible();
  await presenter.screenshot({
    path: testInfo.outputPath("presenter-390x844.png"),
    fullPage: true,
    animations: "disabled",
  });
  await listener.screenshot({
    path: testInfo.outputPath("listener-430x932.png"),
    fullPage: true,
    animations: "disabled",
  });
  await projector.screenshot({
    path: testInfo.outputPath("projector-1920x1080.png"),
    animations: "disabled",
  });
  for (const view of [presenter, listener, projector]) {
    const measure = await view.evaluate(() => ({
      viewport: window.innerWidth,
      width: document.documentElement.scrollWidth,
      overflowing: [...document.querySelectorAll("body *")]
        .filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1)
        .slice(0, 8)
        .map((e) => e.tagName + "." + e.getAttribute("class")),
    }));
    expect(measure.width, JSON.stringify(measure)).toBeLessThanOrEqual(
      measure.viewport + 1,
    );
  }
  await listenerSockets[0].close({
    code: 1012,
    reason: "simulated connection interruption",
  });
  await expect.poll(() => listenerSockets.length).toBeGreaterThan(1);
  await expect(listener.getByText(/已连接/)).toBeVisible();
  await expect(listener.locator(".explanation-card")).toBeVisible();
  await listener.reload();
  await expect(listener.locator(".explanation-card")).toBeVisible();
  await expect((await request.get("/api/v1/sessions/000000")).status()).toBe(
    404,
  );
  await presenter.close();
  await listener.close();
  await projector.close();
});

test("browser audio input and remotely requested microphone permission", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["microphone"]);
  await page.goto("/demo");
  await page.getByRole("button", { name: /Launch demo/ }).click();
  const remote = page.getByRole("region", { name: "Presenter remote" });
  const display = page.getByRole("region", { name: "Shared display" });
  await expect(remote.getByText(/已连接/)).toBeVisible();
  const frames = 16000 * 6;
  const wav = Buffer.alloc(44 + frames * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24);
  wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(frames * 2, 40);
  await display
    .locator("input[type=file]")
    .setInputFiles({
      name: "recording.wav",
      mimeType: "audio/wav",
      buffer: wav,
    });
  await expect(display.getByText(/LED displays combine/)).toBeVisible({
    timeout: 15000,
  });
  await expect(display.getByRole("button", { name: "授权麦克风" })).toBeVisible(
    { timeout: 15000 },
  );
  await remote.getByRole("button", { name: /开始聆听/ }).click();
  await expect(display.getByText("遥控器请求聆听")).toBeVisible();
  await display.getByRole("button", { name: "授权麦克风" }).click();
  await expect(remote.getByRole("button", { name: /暂停聆听/ })).toBeVisible();
  await remote.getByRole("button", { name: /暂停聆听/ }).click();
  await expect(
    display.getByRole("button", { name: "授权麦克风" }),
  ).toBeVisible();
});
