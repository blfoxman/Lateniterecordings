// Builds podcast.xml: Late Nite Radio episodes only (titles like "Late Nite Radio 001 with Guest"),
// copied from the label's SoundCloud feed. Releases, live sets and The Late Nite Session archive are left out.
import fs from 'node:fs';
const SRC = 'https://feeds.soundcloud.com/users/soundcloud:users:865750441/sounds.rss';
const FROM = 1;                // first episode number
const SITE = 'https://lateniterecordings.com';
const OUT = new URL('../podcast.xml', import.meta.url);

let url = SRC, items = [], pages = 0;
while (url && pages < 30) {
  const xml = await (await fetch(url)).text();
  items.push(...[...xml.matchAll(/<item>[\s\S]*?<\/item>/g)].map(m => m[0]));
  url = (xml.match(/<atom:link href="([^"]+)" rel="next"/) || [])[1]?.replace(/&amp;/g, '&');
  pages++;
}
// latest release for the site's Now Playing player (skips sets, sessions and podcast episodes)
const isRelease = t => !/(live set|set by|session|late nite radio|podcast|mixtape)/i.test(t) && / - /.test(t);
for (const it of items) {
  const t = ((it.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '').trim();
  const link = ((it.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '').trim();
  if (link && isRelease(t)) { fs.writeFileSync(new URL('../latest.json', import.meta.url), JSON.stringify({ title: t, url: link }) + '\n'); break; }
}
const keep = items.filter(it => {
  const t = (it.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '';
  const m = t.match(/late\s*nite\s*radio\W*0*(\d+)/i);
  return m && +m[1] >= FROM;
});
const now = new Date().toUTCString();
const feed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <atom:link href="${SITE}/podcast.xml" rel="self" type="application/rss+xml"/>
  <title>Late Nite Radio</title>
  <link>${SITE}/</link>
  <language>en</language>
  <copyright>Late Nite Recordings</copyright>
  <description>Late Nite Radio is the half-hour DJ show from Late Nite Recordings, St. Louis: melodic house, techno and deep house from the label's artists and guests.</description>
  <itunes:summary>Half-hour DJ sets from Late Nite Recordings and guests: melodic house, techno and deep house.</itunes:summary>
  <itunes:author>Late Nite Recordings</itunes:author>
  <itunes:owner><itunes:name>Late Nite Recordings</itunes:name><itunes:email>management@lateniterecordings.com</itunes:email></itunes:owner>
  <itunes:image href="${SITE}/podcast-cover.jpg"/>
  <image><url>${SITE}/podcast-cover.jpg</url><title>Late Nite Radio</title><link>${SITE}/</link></image>
  <itunes:category text="Music"/>
  <itunes:explicit>false</itunes:explicit>
  <itunes:type>episodic</itunes:type>
  <lastBuildDate>${now}</lastBuildDate>
${keep.join('\n')}
</channel>
</rss>
`;
const prev = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').replace(/<lastBuildDate>.*<\/lastBuildDate>/, '') : '';
if (prev === feed.replace(/<lastBuildDate>.*<\/lastBuildDate>/, '')) { console.log('Podcast feed unchanged'); process.exit(0); }
fs.writeFileSync(OUT, feed);
console.log(`podcast.xml: ${keep.length} episodes (from ${items.length} SoundCloud items)`);
