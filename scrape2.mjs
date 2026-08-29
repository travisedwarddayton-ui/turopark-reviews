import { chromium } from 'playwright';
import fs from 'fs';
const log = (...a) => console.log(new Date().toISOString().slice(11,19), ...a);

const SEARCH = process.env.SEARCH || 'Turó Park Dental & Medical Center Barcelona';
const URL = `https://www.google.com/maps/search/${encodeURIComponent(SEARCH)}?hl=en&gl=us`;
const SCROLLS = parseInt(process.env.SCROLLS || '60', 10);
const OUT = process.env.OUT || '/mnt/projects/dev/turopark-reviews/reviews.json';
const userDataDir = '/mnt/projects/dev/turopark-reviews/profile';

const ctx = await chromium.launchPersistentContext(userDataDir, {
  headless: false,
  locale: 'en-US',
  viewport: { width: 1300, height: 1500 },
  args: ['--no-sandbox','--disable-blink-features=AutomationControlled','--lang=en-US'],
  userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
});
const page = ctx.pages()[0] || await ctx.newPage();

log('goto', URL);
await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });

// consent — let page settle, click "Accept all", then wait for Maps URL
if (/consent\./.test(page.url())) {
  log('consent page');
  await page.waitForTimeout(2500);
  const accept = page.locator('button[aria-label="Accept all"], button:has-text("Accept all")').first();
  try { await accept.waitFor({ state:'visible', timeout:10000 }); await accept.click(); log('clicked Accept all'); }
  catch (e) { log('accept click err', e.message); }
  await page.waitForURL('**google.com/maps**', { timeout: 30000 }).catch(()=>log('waitForURL maps timed out'));
  log('post-consent', page.url());
}
await page.waitForTimeout(3000);
await page.waitForLoadState('networkidle',{timeout:30000}).catch(()=>{});
await page.waitForTimeout(3500);

// if a results list, click first
const firstResult = await page.$('a.hfpxzc');
if (firstResult) { log('clicking first result'); await firstResult.click(); await page.waitForTimeout(3500); }

// open Reviews tab (full view) — try several
async function clickReviews() {
  const sels = [
    'button[aria-label^="Reviews for"]',
    'button[role="tab"][aria-label*="Reviews"]',
    'div[role="tab"][aria-label*="Reviews"]',
    'button:has-text("Reviews")',
  ];
  for (const s of sels) { const el = await page.$(s); if (el) { await el.click().catch(()=>{}); log('reviews via',s); await page.waitForTimeout(3000); return true; } }
  return false;
}
const opened = await clickReviews();
log('reviews opened?', opened);

// sort by lowest
async function sortLowest() {
  const sb = await page.$('button[aria-label="Sort reviews"], button[aria-label*="Sort"], button:has-text("Sort"), button[data-value="Sort"]');
  if (!sb) { log('no sort btn'); return; }
  await sb.click(); await page.waitForTimeout(1200);
  const opt = await page.$('div[role="menuitemradio"]:has-text("Lowest"), li:has-text("Lowest")');
  if (opt) { await opt.click(); log('sorted lowest'); await page.waitForTimeout(2500); } else log('no lowest opt');
}
await sortLowest();

// scroll feed
const feed = await page.evaluateHandle(() => {
  const nodes = Array.from(document.querySelectorAll('div.m6QErb'));
  let best=null,bc=-1; for (const el of nodes){const c=el.querySelectorAll('div.jftiEf').length; if(c>bc&&el.scrollHeight>el.clientHeight){best=el;bc=c;}} return best;
});
for (let i=0;i<SCROLLS;i++){
  await page.evaluate(el=>{ if(el) el.scrollBy(0, el.scrollHeight); }, feed).catch(()=>{});
  await page.waitForTimeout(850);
  if(i%10===0){ const c=await page.$$eval('div.jftiEf',e=>e.length).catch(()=>0); log(`scroll ${i} reviews=${c}`); }
}
// expand More
for (const m of await page.$$('button.w8nwRe, button[aria-label="See more"]')) { await m.click().catch(()=>{}); }
await page.waitForTimeout(1000);

const reviews = await page.$$eval('div.jftiEf', els => els.map(el=>{
  const q=s=>el.querySelector(s);
  const author=q('.d4r55')?.textContent?.trim()||null;
  const star=q('span[role="img"][aria-label*="star"], span.kvMYJc');
  let rating=null; const al=star?.getAttribute('aria-label')||''; const m=al.match(/([0-5])\s*star/i); if(m)rating=+m[1];
  if(rating===null){const f=el.querySelectorAll('span.hCCjke.elGi1d').length; if(f)rating=f;}
  const text=q('.wiI7pd')?.textContent?.trim()||'';
  const date=q('.rsqaWe')?.textContent?.trim()||null;
  return {author,rating,date,text};
}));
const overall = await page.$eval('div.F7nice', el=>el.textContent).catch(()=>null);
const out={source:'google_maps',query:SEARCH,url:page.url(),scrapedAt:new Date().toISOString(),overall,totalExtracted:reviews.length,reviews};
fs.writeFileSync(OUT, JSON.stringify(out,null,2));
const dist=reviews.reduce((a,r)=>{a[r.rating]=(a[r.rating]||0)+1;return a;},{});
log('EXTRACTED',reviews.length,'dist',JSON.stringify(dist),'overall',overall);
await page.screenshot({path:'/mnt/projects/dev/turopark-reviews/s2.png'}).catch(()=>{});
await ctx.close();
