// Drives the app at 390 px through the main flow and saves screenshots (+ a video of the pack opening).
// Run with the dev server up: node scripts/shots.mjs [baseUrl] [outDir]
import { chromium } from "@playwright/test";

const base = process.argv[2] ?? "http://localhost:3100";
const out = process.argv[3] ?? "docs/shots";
const browser = await chromium.launch({ executablePath: process.env.PW_EXE ?? "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
process.on("exit", () => console.log(errors.length ? "ERRORS:\n" + [...new Set(errors)].join("\n") : "no console errors"));
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
const wait = (ms) => page.waitForTimeout(ms);
const clickText = (t) => page.getByRole("button", { name: t }).first().click();

await page.goto(`${base}/?demo=1`);
await wait(1500);
await shot("01-welcome");
await clickText("Let's go"); await wait(600);
await page.getByRole("button", { name: /Blue Chips/ }).click(); await wait(300);
await shot("02-pick");
await clickText("Continue"); await wait(600);
await shot("03-first-pack");
await clickText("Rip it open"); await wait(900);
await shot("04-pack-anticipation");
// swipe across the pack
const box = await page.locator(".touch-none").first().boundingBox();
await page.mouse.move(box.x + 20, box.y + 30); await page.mouse.down();
for (let i = 0; i <= 10; i++) { await page.mouse.move(box.x + 20 + i * 9, box.y + 30); await wait(20); }
await shot("05-tear-mid");
for (let i = 10; i <= 22; i++) { await page.mouse.move(box.x + 20 + i * 9, box.y + 30); await wait(20); }
await page.mouse.up();
await wait(1300);
await shot("06-fan");
let n = 0;
for (let k = 0; k < 25; k++) {
  if (await page.getByRole("button", { name: /^(Done|Open next.*)$/ }).count()) break;
  const r = page.getByRole("button", { name: /Reveal card/ });
  if (await r.count()) { await r.first().click({ timeout: 2000 }).catch(() => page.mouse.click(195, 760)); n++; await wait(800); if (n === 3) await shot("07-revealed"); }
  else { await wait(1400); await shot(`08-spotlight-${k}`); await page.mouse.click(195, 760); await wait(500); }
}
await wait(900);
await shot("10-summary");
await page.getByRole("button", { name: /^(Done|Open next.*)$/ }).first().click();
await wait(800);
await shot("11-notification");
await clickText("Remind me"); await wait(1500);
// celebrations may queue (level up)
for (let i = 0; i < 3; i++) { const c = page.getByRole("button", { name: "Continue" }); if (await c.count()) { await shot(`12-celebration-${i}`); await c.click(); await wait(500); } }
await shot("13-home");
await page.mouse.wheel(0, 700); await wait(500); await shot("14-home-scrolled");
await page.goto(`${base}/album`); await wait(1200); await shot("15-album");
await page.getByRole("button", { name: /Solana Memes/ }).click(); await wait(800); await shot("16-binder");
await page.locator('button[aria-label*="owned"]').first().click(); await wait(1200); await shot("17-card-sheet");
await page.keyboard.press("Escape"); await page.mouse.click(195, 40); await wait(500);
await page.goto(`${base}/furnace`); await wait(1200); await shot("18-furnace");
await page.getByRole("button", { name: "Select all dupes" }).click(); await wait(400);
const tiles = page.locator('[role="button"][aria-pressed]');
for (let i = 0; i < Math.min(4, await tiles.count()); i++) await tiles.nth(i).click();
await wait(400); await shot("19-furnace-selected");
await page.getByRole("button", { name: /^Burn \d/ }).click().catch(() => {}); await wait(900); await shot("20-furnace-burning"); await wait(1500);
await page.goto(`${base}/league`); await wait(1200); await shot("21-league");
await page.goto(`${base}/shop`); await wait(1200); await shot("22-shop");
console.log(errors.length ? "ERRORS:\n" + [...new Set(errors)].join("\n") : "no console errors");
await ctx.close(); await browser.close();
