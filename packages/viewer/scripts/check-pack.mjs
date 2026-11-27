/* global console, process */
// Runs before `npm publish` (prepublishOnly). Refuses to publish a tarball that isn't the
// library build: the app build (`npm run build`) also writes to dist/, and between 1.0.6
// and 1.6.3 that is what went to npm, with public/ (and the audit-library) inside it.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// The library build is ~96 MB unpacked (~25 MB packed), 76 MB of it onnxruntime-web inlined
// into the audio-transcription worker (worker bundles ignore rollup `external`). The app build
// with public/ was 475 MB, so this still catches it.
const MAX_UNPACKED_BYTES = 110 * 1024 * 1024;
const ALLOWED = [
  /^package\.json$/,
  /^README\.md$/,
  /^LICENSE(\.md)?$/,
  /^dist\/score-viewer\.(js|umd\.cjs)$/,
  /^dist\/.+\.d\.ts$/,
  /^dist\/[^/]+\.css$/,
  /^dist\/assets\/[^/]+\.(js|wasm|woff2?|svg)$/,
  /^dist\/[^/]+-[\w-]+\.js$/, // code-split chunks
  /^docs\/screenshots\/[\w-]+\.png$/, // README images, served from jsDelivr
];

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const [pack] = JSON.parse(
  execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { encoding: 'utf8' }),
);
const paths = pack.files.map((f) => f.path);
const problems = [];

for (const entry of [pkg.main, pkg.module, pkg.types]) {
  const file = entry.replace(/^\.\//, '');
  if (!paths.includes(file)) problems.push(`missing ${file} (is this the library build?)`);
}
const stray = paths.filter((p) => !ALLOWED.some((re) => re.test(p)));
if (stray.length) {
  problems.push(
    `${stray.length} unexpected file(s), e.g.:\n    ${stray.slice(0, 10).join('\n    ')}`,
  );
}
if (pack.unpackedSize > MAX_UNPACKED_BYTES) {
  problems.push(`unpacked size ${(pack.unpackedSize / 1e6).toFixed(1)} MB exceeds the limit`);
}

if (problems.length) {
  console.error(`\nRefusing to publish ${pack.name}@${pack.version}:\n  - ${problems.join('\n  - ')}\n`);
  console.error('Run `npm run build:lib` (not `npm run build`) and try again.\n');
  process.exit(1);
}
console.log(
  `check-pack: ${paths.length} files, ${(pack.unpackedSize / 1e6).toFixed(1)} MB unpacked — OK`,
);
