// Pulls The Late Nite Session episodes from the label's podcast feed into mixes.json.
import fs from 'node:fs';
const FEED = 'https://hearthis.at/lateniterec/podcast/';
const FILE = new URL('../mixes.json', import.meta.url);
const xml = await (await fetch(FEED)).text();
const tag = (s, t) => (s.match(new RegExp(`<${t}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${t}>`)) || [])[1]?.trim() || '';
const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => m[1]);
const out = [];
for (const it of items) {
  const title = tag(it, 'title');
  const m = title.match(/late nite session\s*0*(\d+)(?:\s*with\s*(.+))?/i);
  if (!m) continue;
  const mp3 = (it.match(/<enclosure[^>]*url="([^"]+)"/) || [])[1];
  if (!mp3) continue;
  out.push({ n: m[1].padStart(3, '0'), guest: (m[2] || '').trim(), date: new Date(tag(it, 'pubDate')).toISOString().slice(0, 10), dur: tag(it, 'itunes:duration'), mp3: mp3.replace(/&amp;/g, '&') });
}
if (!out.length) { console.log('Feed empty or unreadable, keeping mixes.json'); process.exit(0); }
const old = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : [];
const have = new Set(out.map(o => o.n));
old.filter(o => !have.has(o.n)).forEach(o => out.push(o));
out.sort((a, b) => +b.n - +a.n);
fs.writeFileSync(FILE, '[\n' + out.map(o => JSON.stringify(o)).join(',\n') + '\n]\n');
console.log(`${out.length} sessions`);
