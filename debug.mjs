import { chromium } from 'playwright';
const log = (...a) => console.log(new Date().toISOString().slice(11,19), ...a);
const SEARCH = 'Turó Park Dental & Medical Center Barcelona';
const URL = `https://www.google.com/maps/search/${encodeURIComponent(SEARCH)}?hl=en&gl=us`;

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ locale: 'en-US', viewport:{width:1280,height:1400},
  userAgent:'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36' });
const page = await ctx.newPage();
await page.goto(URL, { waitUntil:'domcontentloaded', timeout:60000 });
log('after goto', page.url());

// consent: click then WAIT for navigation to settle
if (/consent\./.test(page.url())) {
  const b = await page.$('button[aria-label*="Accept all"], button[aria-label*="Reject all"], form:nth-of-type(2) button, form button');
  if (b) { await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded',timeout:30000}).catch(()=>{}), b.click()]); }
  log('post-consent', page.url());
}
await page.waitForLoadState('networkidle',{timeout:30000}).catch(()=>{});
await page.waitForTimeout(4000);
await page.screenshot({ path:'/mnt/projects/dev/turopark-reviews/s1.png', fullPage:false });
log('title', await page.title());

// dump candidate buttons
const labels = await page.$$eval('button[aria-label]', els => els.slice(0,60).map(e=>e.getAttribute('aria-label')));
log('button aria-labels:', JSON.stringify(labels));
const hasList = await page.$$eval('a.hfpxzc', els=>els.length);
log('search-result links a.hfpxzc =', hasList);
const reviewBlocks = await page.$$eval('div.jftiEf', els=>els.length);
log('review blocks now =', reviewBlocks);
await browser.close();
