import { readFileSync } from 'node:fs';

const banner = readFileSync('src/banner.txt', 'utf8').trim();

export default {
  input: 'src/index.js',
  output: { file: 'interval-slider-card.js', format: 'es', banner },
};
