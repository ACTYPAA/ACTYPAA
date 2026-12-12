import sharp from "sharp";

const artwork = Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <rect width="1200" height="630" fill="#17252b"/>
  <rect x="78" y="510" width="1044" height="5" rx="2.5" fill="#8cd5c0"/>
  <g font-family="DejaVu Sans, sans-serif">
    <text x="304" y="272" font-weight="bold" font-size="96" fill="#fff">ACTYPAA</text>
    <text x="310" y="334" font-size="33" fill="#fff">ACT Young People in Alcoholics Anonymous</text>
    <text x="310" y="391" font-size="26" font-weight="bold" fill="#8cd5c0">CANBERRA, ACT</text>
  </g>
</svg>`);

const mark = await sharp("public/favicon.svg", { density: 300 })
  .resize(184, 184)
  .png()
  .toBuffer();

await sharp(artwork)
  .composite([{ input: mark, top: 192, left: 78 }])
  .png({ compressionLevel: 9 })
  .toFile("public/actypaa-social.png");
