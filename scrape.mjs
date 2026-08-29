import { chromium } from 'playwright';
import fs from 'fs';

const SEARCH = 'Turó Park Dental & Medical Center Barcelona';
const URL = `https://www.google.com/maps/search/${encodeURIComponent(SEARCH)}?hl=en&gl=us`;
const SCROLLS = parseInt(process.env.SCROLLS || '40', 10);

const log = (...a) => console.log(new Date().toISOString().slice(11,19), ...a);

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox','--disable-blink-features=AutomationControlled'] });
const ctx = await browser.newContext({
  locale: 'en-US',
  userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  viewport: { width: 1280, height: 1400 },
});
const page = await ctx.newPage();

log('goto', URL);
await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });

// --- consent wall ---
try {
  if (/consent\.google|consent\.youtube/.test(page.url())) {
    log('consent page detected');
    const btn = await page.$('button[aria-label*="Accept all"], button[aria-label*="Reject all"], form button');
    if (btn) { await btn.click(); await page.waitForLoadState('domcontentloaded'); log('consent dismissed'); }
  }
  // sometimes a dialog within maps
  const cookieBtn = await page.$('button:has-text("Accept all"), button:has-text("Reject all")');
  if (cookieBtn) { await cookieBtn.click().catch(()=>{}); }
} catch (e) { log('consent handling err', e.message); }

await page.waitForTimeout(3000);
log('url now', page.url());

// If search returned a list, click first result
try {
  const firstResult = await page.$('a.hfpxzc');
  if (firstResult) { log('clicking first search result'); await firstResult.click(); await page.waitForTimeout(3500); }
} catch {}

// --- open Reviews tab ---
async function openReviews() {
  const selectors = [
    'button[aria-label^="Reviews for"]',
    'button[aria-label*="Reviews"]',
    'button:has-text("Reviews")',
    'div[role="tab"]:has-text("Reviews")',
  ];
  for (const s of selectors) {
    const el = await page.$(s);
    if (el) { await el.click().catch(()=>{}); log('clicked reviews via', s); await page.waitForTimeout(2500); return true; }
  }
  return false;
}
await openReviews();

// --- capture overall rating + count ---
let overall = {};
try {
  const ratingTxt = await page.$eval('div.jANrlb, div.fontDisplayLarge', el => el.textContent).catch(()=>null);
  overall.headerRating = ratingTxt;
} catch {}

// --- sort by Lowest rating ---
async function sortLowest() {
  try {
    const sortBtn = await page.$('button[aria-label="Sort reviews"], button[data-value="Sort"], button:has-text("Sort"), button[aria-label*="Sort"]');
    if (!sortBtn) { log('no sort button'); return; }
    await sortBtn.click(); await page.waitForTimeout(1200);
    const opt = await page.$('div[role="menuitemradio"]:has-text("Lowest"), li:has-text("Lowest rating")');
    if (opt) { await opt.click(); log('sorted by Lowest rating'); await page.waitForTimeout(2500); }
    else log('no Lowest option');
  } catch (e) { log('sort err', e.message); }
}
await sortLowest();

// --- find scrollable reviews container ---
async function scrollFeed(n) {
  const handle = await page.evaluateHandle(() => {
    const nodes = Array.from(document.querySelectorAll('div.m6QErb'));
    // pick the one that contains review blocks and is scrollable
    let best = null, bestCount = -1;
    for (const el of nodes) {
      const c = el.querySelectorAll('div.jftiEf').length;
      if (c > bestCount && el.scrollHeight > el.clientHeight) { best = el; bestCount = c; }
    }
    return best;
  });
  for (let i=0;i<n;i++) {
    await page.evaluate(el => { if (el) el.scrollBy(0, el.scrollHeight); }, handle);
    await page.waitForTimeout(900);
    if (i % 8 === 0) {
      const count = await page.$$eval('div.jftiEf', els => els.length).catch(()=>0);
      log(`scroll ${i}/${n} reviews=${count}`);
    }
  }
}
await scrollFeed(SCROLLS);

// expand all "More" buttons
try {
  const mores = await page.$$('button.w8nwRe, button[aria-label="See more"]');
  for (const m of mores) { await m.click().catch(()=>{}); }
  await page.waitForTimeout(800);
} catch {}

// --- extract ---
const reviews = await page.$$eval('div.jftiEf', els => els.map(el => {
  const q = (s) => el.querySelector(s);
  const author = q('.d4r55')?.textContent?.trim() || null;
  const starsEl = q('span[role="img"][aria-label*="star"], span.kvMYJc');
  let rating = null;
  const al = starsEl?.getAttribute('aria-label') || '';
  const m = al.match(/([0-5])\s*star/i); if (m) rating = parseInt(m[1],10);
  if (rating === null) { const filled = el.querySelectorAll('span.hCCjke.elGi1d').length; if (filled) rating = filled; }
  const text = q('.wiI7pd')?.textContent?.trim() || '';
  const date = q('.rsqaWe')?.textContent?.trim() || null;
  const localGuide = q('.RfnDt')?.textContent?.trim() || null;
  return { author, rating, date, text, meta: localGuide };
}));

const out = {
  source: 'google_maps',
  query: SEARCH,
  url: page.url(),
  scrapedAt: new Date().toISOString(),
  overall,
  totalExtracted: reviews.length,
  reviews,
};
fs.writeFileSync('/mnt/projects/dev/turopark-reviews/reviews.json', JSON.stringify(out, null, 2));
const dist = reviews.reduce((a,r)=>{a[r.rating]= (a[r.rating]||0)+1; return a;}, {});
log('EXTRACTED', reviews.length, 'rating dist', JSON.stringify(dist));
await browser.close();
