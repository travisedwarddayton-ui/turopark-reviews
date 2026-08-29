import { chromium } from 'playwright';
const log=(...a)=>console.log(...a);
const ctx = await chromium.launchPersistentContext('/mnt/projects/dev/turopark-reviews/profile2', {
  headless:false, locale:'en-US', viewport:{width:1300,height:1500},
  args:['--no-sandbox','--lang=en-US'],
  userAgent:'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36' });
const page = ctx.pages()[0]||await ctx.newPage();
await page.goto('https://www.google.com/maps/search/Tur%C3%B3%20Park%20Dental%20Barcelona?hl=en', {waitUntil:'domcontentloaded',timeout:60000});
await page.waitForTimeout(2000);
log('URL:', page.url());
if(/consent\./.test(page.url())){
  const btns = await page.$$eval('button', els=>els.map(e=>({t:e.textContent.trim().slice(0,30), al:e.getAttribute('aria-label'), jsname:e.getAttribute('jsname')})));
  log('CONSENT BUTTONS:', JSON.stringify(btns,null,1));
  // Try clicking by visible text "Accept all"
  const accept = page.locator('button:has-text("Accept all"), button[aria-label="Accept all"]').first();
  if(await accept.count()){ await accept.click(); log('clicked accept'); }
  await page.waitForTimeout(4000);
  log('URL after accept:', page.url());
}
await page.waitForTimeout(3000);
const reviewsTab = await page.$$eval('button[aria-label], div[role="tab"]', els=>els.map(e=>e.getAttribute('aria-label')).filter(x=>x&&/review/i.test(x)));
log('REVIEW-RELATED LABELS:', JSON.stringify(reviewsTab));
const limited = await page.$$eval('*', els=>els.some(e=>/limited view of Google Maps/i.test(e.textContent||''))).catch(()=>false);
log('LIMITED VIEW PRESENT:', limited);
await ctx.close();
