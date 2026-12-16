// Makes the PNG app icons (phone home screen) from client/public/icon.svg.
// Run again after you replace icon.svg:   npm run icons
import sharp from 'sharp';
import fs from 'fs';
const svg = fs.readFileSync('client/public/icon.svg');
const out = [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]];
for (const [name, size] of out) {
  await sharp(svg, { density: 384 }).resize(size, size, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } }).png().toFile(`client/public/${name}`);
  console.log('wrote client/public/' + name);
}
