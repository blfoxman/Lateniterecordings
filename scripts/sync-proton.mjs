// Reads the label's public Proton page and adds any new releases to releases.json.
// Runs daily from .github/workflows/sync-proton.yml. Never removes existing entries.
import { chromium } from 'playwright';
import fs from 'node:fs';

const LABEL_URL = 'https://www.protonradio.com/labels/2513/late-nite-recordings/releases';
const FILE = new URL('../releases.json', import.meta.url);

const existing = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const known = new Set(existing.map(r => r.id));

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(LABEL_URL, { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForSelector('a[href^="/releases/"] img', { timeout: 60000 });

// scroll until the count stops growing (the grid loads lazily)
let last = 0;
for (let i = 0; i < 20; i++) {
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(1500);
  const n = await page.locator('a[href^="/releases/"] img').count();
  if (n === last) break;
  last = n;
}

const found = await page.evaluate(() => {
  return [...document.querySelectorAll('a[href^="/releases/"] img')].map(img => {
    const a = img.closest('a');
    const id = a.getAttribute('href').split('/')[2];
    const file = img.src.split('/').pop().replace(/_\d+\.jpg$/, '');
    // the title link and artist text follow the cover inside the same card
    let card = a;
    while (card.parentElement && !card.innerText.trim()) card = card.parentElement;
    let lines = card.innerText.split('\n').map(s => s.trim()).filter(Boolean);
    if (lines.length > 3) {
      // fell through to the whole grid: use the title link with the same href and the text right after it
      const t = [...document.querySelectorAll(`a[href="${a.getAttribute('href')}"]`)].find(x => x.innerText.trim());
      const next = t && (t.nextElementSibling || t.parentElement.nextElementSibling);
      lines = [t ? t.innerText.trim() : '', next ? next.innerText.trim() : ''];
    }
    return { id, img: file, title: lines[0] || '', artists: (lines[1] || '').split(',').map(s => s.trim()).filter(Boolean) };
  });
});
const fresh = found.filter(r => r.id && r.title && !known.has(r.id));
// release date from each new release's own page
for (const r of fresh) {
  try {
    await page.goto(`https://www.protonradio.com/releases/${r.id}/x`, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(2500);
    const d = (await page.evaluate(() => document.body.innerText)).match(/\d{4}-\d{2}-\d{2}/);
    if (d) r.date = d[0];
    const hi = await page.evaluate(() => { const m = document.documentElement.innerHTML.match(/proton-covers\.storage\.googleapis\.com\/700\/(\d+_\d+)_700\.jpg/); return m && m[1]; });
    if (hi) r.hi = hi;
  } catch (e) { /* keep going without a date */ }
}
// latest SoundCloud release for the site's Now Playing player
try {
  await page.goto('https://soundcloud.com/lateniterec/tracks', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('.soundTitle__title', { timeout: 30000 });
  const list = await page.evaluate(() => [...document.querySelectorAll('.soundList__item .soundTitle__title')].map(a => ({ title: a.innerText.trim(), url: 'https://soundcloud.com' + a.getAttribute('href') })));
  const rel = list.find(x => !/(live set|set by|session|late nite radio|podcast|mixtape)/i.test(x.title) && / - /.test(x.title));
  if (rel) fs.writeFileSync(new URL('../latest.json', import.meta.url), JSON.stringify(rel) + '\n');
} catch (e) { console.log('SoundCloud check skipped:', e.message); }
await browser.close();
if (!fresh.length) { console.log('No new releases.'); process.exit(0); }
const today = new Date().toISOString().slice(0, 10);
fresh.forEach(r => { r.added = today; if (!r.date) r.date = today; });
fs.writeFileSync(FILE, JSON.stringify([...fresh, ...existing], null, 0).replace(/},{/g, '},\n{') + '\n');
console.log('Added:', fresh.map(r => `${r.artists.join(', ')} - ${r.title}`).join('; '));
