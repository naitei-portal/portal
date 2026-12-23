/* 手順書の PDF を作る（2冊を同時に）。 PUPPETEER=... node test/pdf.js */
const path = require('path'), puppeteer = require(process.env.PUPPETEER || 'puppeteer-core'), R = path.join(__dirname, '..');
(async () => {
  const br = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
  await Promise.all([['docs/manual/customer.html', 'docs/manual/customer.pdf'], ['手順書/発行の手順書.html', '手順書/発行の手順書.pdf']].map(async ([h, p]) => {
    const g = await br.newPage(); await g.goto('file://' + path.join(R, h), { waitUntil: 'networkidle0' }); await g.evaluate(() => document.fonts.ready);
    await g.pdf({ path: path.join(R, p), preferCSSPageSize: true, printBackground: true, displayHeaderFooter: true, headerTemplate: '<i style="font-family:Hiragino Sans"></i>', footerTemplate: '<div style="font:8px Zen Kaku Gothic New,Hiragino Sans;width:100%;text-align:center;color:#666"><span class="pageNumber"></span></div>' });
  }));
  await br.close();
})();
