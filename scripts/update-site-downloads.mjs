// Points the website's download links at a version. Nothing else changes them: run it only when asked.
// Usage: npm.cmd run site:downloads            (the version in package.json)
//        npm.cmd run site:downloads -- 0.5.0   (another version)
import fs from 'node:fs';

const version = process.argv[2] ?? JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
const page = 'site/index.html';
const zip = { small: `openreview-chess-com-v${version}.zip`, full: `openreview-chess-com-v${version}-full.zip` };
let html = fs.readFileSync(page, 'utf8');
for (const [kind, name] of Object.entries(zip)) {
  const file = `release/${name}`;
  if (!fs.existsSync(file)) throw new Error(`${file} is missing. Package that version first.`);
  const size = `${Math.round(fs.statSync(file).size / 1024 / 1024)} MB`;
  html = html
    .replace(new RegExp(`(data-download="${kind}" href="[^"]*/releases/download/)[^"]+`, 'g'), `$1v${version}/${name}`)
    .replace(new RegExp(`(data-size="${kind}">)[^<]+`, 'g'), `$1${size}`);
}
html = html.replace(/(data-version>)[^<]+/g, `$1${version}`);
fs.writeFileSync(page, html);
console.log(`The site now links to ${version}. Publish both zips as GitHub release v${version} before pushing the site:`);
console.log(`gh release create v${version} release/${zip.small} release/${zip.full} --repo toastpanda/openreview-chess-com --title "OpenReview ${version}"`);
