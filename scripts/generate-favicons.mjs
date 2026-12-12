import sharp from "sharp";

const source = "public/favicon.svg";

const assets = [
  { filename: "favicon-96x96.png", size: 96 },
  { filename: "apple-touch-icon.png", size: 180 },
];

for (const { filename, size } of assets) {
  await sharp(source, { density: 600 })
    .resize(size, size, {
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png({ compressionLevel: 9 })
    .toFile(`public/${filename}`);

  console.log(`Generated ${filename} (${size}x${size})`);
}
