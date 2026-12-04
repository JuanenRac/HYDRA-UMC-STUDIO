#!/usr/bin/env node
/**
 * Takes the screenshots of the README: Studio in a real browser (headless Microsoft Edge) against a real HYDRA-UMC SERVER started on this computer in a
 * throw-away folder. The server has a made-up administrator and no real robots: Studio shows its built-in sample machines. Nothing real is behind the pictures.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D). GPL-3.0-or-later.
 *
 *   npm run build                                Studio built (dist/); the SERVER built next to it (npm ci && npm run build)
 *   node tools/capture_screenshots.mjs              writes images/screenshots/<name>.png at 1920x1080
 *   node tools/capture_screenshots.mjs --out DIR    writes them in DIR instead, to look at them before they replace the ones in the repository
 *   node tools/capture_screenshots.mjs --help-images [--langs en,es,...] --out DIR   writes the pictures of the Help book instead (help/<language>/<chapter>.jpg and help/index.json)
 *
 * It needs Edge (the one Windows has; HYDRA_SHOTS_CHANNEL=chromium takes the Chromium of Playwright instead) and Playwright, which it takes from e2e/node_modules, or from PLAYWRIGHT_DIR (a folder that has node_modules/@playwright/test).
 * The server listens on port 3000 (the port the Studio preview forwards to): stop whatever uses it first. It takes no mouse or keyboard of the desktop: the
 * browser has no window. Everything it starts is stopped at the end and its folder is deleted.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import net from "node:net";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const studio = path.resolve(here, "..");
const root = path.resolve(studio, "..");
const serverDir = process.env.HYDRA_UMC_SERVER_DIR ?? path.join(root, "HYDRA-UMC-SERVER");
const playwrightDir = process.env.PLAYWRIGHT_DIR ?? path.join(studio, "e2e");
const require = createRequire(path.join(playwrightDir, "package.json"));
const { chromium } = require("@playwright/test");
const helpImages = process.argv.includes("--help-images");
const langsIndex = process.argv.indexOf("--langs");
const HELP_LANGS = (langsIndex > 0 ? process.argv[langsIndex + 1] : "en,es,de,fr,it,ja,zh,pt").split(",").filter(Boolean);
const outIndex = process.argv.indexOf("--out");
const out = path.resolve(outIndex > 0 ? process.argv[outIndex + 1] : path.join(studio, "images", "screenshots"));
fs.mkdirSync(out, { recursive: true });

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const portFree = port => new Promise(resolve => { const probe = net.createServer(); probe.once("error", () => resolve(false)); probe.listen(port, "127.0.0.1", () => probe.close(() => resolve(true))); });
const work = fs.mkdtempSync(path.join(os.tmpdir(), "hydra-shots-"));
const children = [];
const start = (command, args, options) => { const child = spawn(command, args, { stdio: "ignore", ...options }); children.push(child); return child; };
const password = crypto.randomBytes(18).toString("base64url");
const studioPort = 5199;
if (!(await portFree(3000)) || !(await portFree(studioPort))) throw new Error(`ports 3000 and ${studioPort} must be free`);
let browser;
try {
  fs.mkdirSync(path.join(work, "data"));
  start(process.execPath, [path.join(serverDir, "dist", "server.cjs")], {
    cwd: work,
    env: { ...process.env, JWT_SECRET: crypto.randomBytes(32).toString("hex"), HYDRA_UMC_BOOTSTRAP_ADMIN_USERNAME: "admin", HYDRA_UMC_BOOTSTRAP_ADMIN_PASSWORD: password },
  });
  start(process.execPath, [path.join(studio, "node_modules", "vite", "bin", "vite.js"), "preview", "--host", "127.0.0.1", "--port", String(studioPort), "--strictPort"], { cwd: studio });
  const origin = `http://127.0.0.1:${studioPort}`;
  for (let tries = 0; tries < 120; tries += 1) { try { await fetch("http://127.0.0.1:3000/api/login", { method: "OPTIONS" }); await fetch(origin + "/"); break; } catch { await sleep(250); } }

  // Edge on Windows by default; HYDRA_SHOTS_CHANNEL=chromium takes the Chromium that Playwright installs (a runner without Edge)
  const channel = process.env.HYDRA_SHOTS_CHANNEL ?? "msedge";
  browser = await chromium.launch(channel === "chromium" ? { headless: true } : { channel, headless: true });
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, locale: "en-US" });
  const page = await context.newPage();
  await page.goto(origin + "/");
  await page.locator("input[type=password]").waitFor({ timeout: 60000 });
  await page.getByPlaceholder("Username").fill("admin");
  await page.locator("input[type=password]").fill(password);
  await page.locator("button[type=submit]").click();
  await page.getByText(/^overview$/i).first().waitFor({ timeout: 30000 });
  const hideBanner = () => page.evaluate(() => { for (const element of document.querySelectorAll("*")) if (element.children.length === 0 && /^Showing sample data/.test(element.textContent ?? "")) element.parentElement?.style.setProperty("visibility", "hidden"); });
  const shot = async (file, action) => { if (action) await action(); await page.waitForTimeout(3500); await hideBanner(); await page.mouse.move(1000, 1075); await page.screenshot({ path: path.join(out, file + ".png") }); console.log("wrote", path.join(out, file + ".png")); };

  // a screen of the grouped menu: its group is opened first when it is closed
  const open = (group, view) => async () => {
    const heading = page.locator(`[data-nav-group="${group}"]`);
    if ((await heading.getAttribute("aria-expanded")) === "false") await heading.evaluate(element => element.click());
    await page.locator(`[data-nav="${view}"]`).evaluate(element => element.click());
  };

  if (helpImages) {
    // One picture for each entry of the menu in each language, with where three parts of the page are (the entry in the menu, the area of the screen and the STOP) as fractions of
    // the picture: the Help book draws numbered marks over them, so the pictures carry no drawing and the legend is translated. Sample machines only, a made-up administrator.
    const WIDTH = 1280;
    const HEIGHT = 720;
    await page.setViewportSize({ width: WIDTH, height: HEIGHT });
    const parts = [["menu", id => `nav-${id}`], ["stage", () => "stage"], ["stop", () => "stop"]];
    const index = { size: { width: WIDTH, height: HEIGHT }, images: {} };
    for (const language of HELP_LANGS) {
      await open("admin", "settings")();
      await page.locator("[data-testid=settings-language]").selectOption(language);
      await page.waitForTimeout(2500);
      for (const heading of await page.locator("[data-nav-group]").all()) if ((await heading.getAttribute("aria-expanded")) === "false") await heading.evaluate(element => element.click());
      const entries = await page.locator("[data-nav]").evaluateAll(elements => elements.map(element => ({ id: element.getAttribute("data-nav"), group: element.closest("section")?.querySelector("[data-nav-group]")?.getAttribute("data-nav-group") })));
      for (const entry of entries) {
        await open(entry.group, entry.id)();
        await page.waitForTimeout(2500);
        await hideBanner();
        await page.mouse.move(WIDTH - 5, HEIGHT - 5);
        const marks = [];
        for (const [name, mark] of parts) {
          const box = await page.locator(`[data-tour="${mark(entry.id)}"]`).first().boundingBox().catch(() => null);
          if (box && box.width > 0 && box.height > 0) marks.push({ part: name, x: box.x / WIDTH, y: box.y / HEIGHT, width: box.width / WIDTH, height: box.height / HEIGHT });
        }
        const folder = path.join(out, "help", language);
        fs.mkdirSync(folder, { recursive: true });
        await page.screenshot({ path: path.join(folder, `${entry.id}.jpg`), type: "jpeg", quality: 55 });
        index.images[`${language}/${entry.id}`] = { marks };
      }
    }
    fs.writeFileSync(path.join(out, "help", "index.json"), JSON.stringify(index, null, 1));
  } else {
  await shot("overview", async () => { await page.waitForTimeout(3000); });
  await shot("robot-view", open("operate", "robot"));
  await shot("xy-table", open("equipment", "xytable"));
  await shot("flasher-studio", open("boards", "flasher"));
  await shot("tester-center", open("boards", "tester"));
  await shot("safety-limits", open("admin", "adminSafety"));
  await shot("configuration", open("admin", "settings"));
  }
} finally {
  await browser?.close();
  for (const child of children) try { child.kill(); } catch { /* already gone */ }
  await sleep(500);
  fs.rmSync(work, { recursive: true, force: true });
}
