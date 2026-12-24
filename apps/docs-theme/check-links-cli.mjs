#!/usr/bin/env node
// Checks a built half's links to the other half against the live site:
//
//   docs-check-links <dist> <base> [origin]
import { brokenLinks, linksToOtherHalf } from './check-links.mjs';

const [dist, base, origin = 'https://docs.stephook.com'] = process.argv.slice(2);
if (!dist || !base) {
  console.error('usage: docs-check-links <dist> <base> [origin]');
  process.exit(2);
}
const links = linksToOtherHalf(dist, base);
const broken = await brokenLinks(links, origin);
for (const link of broken) {
  console.error(`${link} isn't on ${origin} (linked from ${links.get(link).join(', ')})`);
}
if (broken.length) process.exit(1);
console.log(`${links.size} links to the other half of the docs work.`);
