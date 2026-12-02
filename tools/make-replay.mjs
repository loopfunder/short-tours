// Optional dev renderer. Uses an already installed Playwright and ffmpeg.
// All browser requests are intercepted. The only optional network read is timeline.
import { parseArgs } from 'node:util';
import { mkdir, mkdtemp, readFile, rm, link } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';
import { project, readDesk } from '../src/live.js';

const {values} = parseArgs({options:{
  playwright:{type:'string'}, browser:{type:'string'}, timeline:{type:'string'}, output:{type:'string'}
}});
const root = fileURLToPath(new URL('../', import.meta.url));
const out = resolve(root, values.output || 'shots');
const {chromium} = await import(values.playwright ? pathToFileURL(resolve(values.playwright)) : 'playwright');
const history = values.timeline ? JSON.parse(await readFile(values.timeline, 'utf8')) : await readDesk('timeline');
if (history.project !== project || !Array.isArray(history.items)) throw Error('Missing public timeline');
const origin = 'http://atlas.test';
const base = '/short-tours/';
const mime = {js:'application/javascript', html:'text/html', css:'text/css', json:'application/json', svg:'image/svg+xml', jpg:'image/jpeg'};

await mkdir(out, {recursive:true});
const temp = await mkdtemp(join(out, '.atlas-render-'));
let browser;
try {
  browser = await chromium.launch({headless:true, executablePath:values.browser, args:['--single-process','--disable-gpu']});
  const page = await browser.newPage({viewport:{width:1280,height:800}, reducedMotion:'reduce',deviceScaleFactor:1});
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === 'https://loopfunder.com' && url.pathname === '/api/desk' && url.searchParams.get('action') === 'timeline')
      return route.fulfill({json:history});
    if (url.origin !== origin || !url.pathname.startsWith(base)) return route.abort();
    const path = url.pathname.slice(base.length) || 'index.html';
    if (!/^(index\.html|tours\/index\.json|(?:src|thumbs)\/[\w.-]+)$/.test(path)) return route.abort();
    const body = await readFile(join(root,path));
    return route.fulfill({body, contentType:mime[path.split('.').pop()]});
  });
  await page.goto(origin + base + '?replay=1');
  await page.locator('#player[data-ready=true]').waitFor();
  // Frame the actual atlas catalogue at a fixed size while its plate count changes.
  await page.addStyleTag({content:`
    .masthead,.lede,.count-line,.introduction .eyebrow,.atlas-watch>.watch-tools,#player .watch-tools,
    #featured,#commissions,.colophon,footer,.index-note {display:none !important}
    .wrap{width:calc(100% - 80px)} .introduction{padding:18px 0 10px}
    h1{font-size:48px} .collection-heading{margin:12px 0}
    .tour-grid{grid-template-columns:repeat(5,minmax(0,1fr));gap:12px}
    .card-title{font-size:18px}.card-caption{padding:4px 0}.figures{display:none}
    .card-art img{width:100%;height:auto}
  `});
  const range = page.locator('#scrub');
  const end = Number(await range.getAttribute('max'));
  if (!end) throw Error('No replay steps');
  const fps = 12;
  const movingFrames = Math.ceil(Math.min(40000, end * 250) * fps / 1000);
  let frameIndex = 0;
  async function capture(step, repetitions) {
    await range.evaluate((el, step) => {
      el.value = step;
      el.dispatchEvent(new Event('input'));
    }, step);
    await page.evaluate(async () => {
      const images = [...document.querySelectorAll('#tour-grid img')];
      for (const img of images) img.loading = 'eager';
      await Promise.all(images.map(img => img.decode()));
    });
    const file = join(temp, String(frameIndex++).padStart(5,'0') + '.jpg');
    await page.screenshot({path:file,quality:92});
    for (let i = 1; i < repetitions; ++i) await link(file, join(temp,String(frameIndex++).padStart(5,'0') + '.jpg'));
    return file;
  }
  await capture(0, fps/2);
  for (let i=1; i<movingFrames; ++i) await capture(Math.floor(i * end / movingFrames),1);
  const poster = await capture(end, fps);
  const video = join(temp,'replay.webm');
  const encode = spawnSync('ffmpeg',['-nostdin','-loglevel','error','-framerate',String(fps),'-i',
    join(temp,'%05d.jpg'),'-c:v','libvpx-vp9','-b:v','0','-crf','32','-pix_fmt','yuv420p',video], {stdio:'inherit'});
  if (encode.error || encode.status !== 0) throw encode.error ?? Error('Video encoding failed');
  // Exclusive publication protects existing recordings.
  await link(video, join(out,'atlas-history.webm'));
  try { await link(poster, join(out,'atlas-history.jpg')); }
  catch (error) { await rm(join(out,'atlas-history.webm')); throw error; }
  console.log('Rendered ' + end + ' steps into ' + out);
} finally {
  await browser?.close();
  await rm(temp, {recursive:true,force:true});
}
