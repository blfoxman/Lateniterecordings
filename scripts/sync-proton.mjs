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
await browser.close();

const fresh = found.filter(r => r.id && r.title && !known.has(r.id));
if (!fresh.length) { console.log('No new releases.'); process.exit(0); }

const today = new Date().toISOString().slice(0, 10);
fresh.forEach(r => (r.added = today));
fs.writeFileSync(FILE, JSON.stringify([...fresh, ...existing], null, 0).replace(/},{/g, '},\n{') + '\n');
console.log('Added:', fresh.map(r => `${r.artists.join(', ')} - ${r.title}`).join('; '));
