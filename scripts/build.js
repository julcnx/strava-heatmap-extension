const fs = require('fs');
const path = require('path');
const { program } = require('commander');
const { execSync } = require('child_process');

const DIST = path.join(process.cwd(), 'dist');
const MANIFEST = 'manifest.json';
const FOLDERS = ['icons', 'lib', 'src'];

const IN_DIST = { cwd: DIST, stdio: 'ignore' };

// Function to copy shared files
function copySharedFiles() {
  const folders = FOLDERS.map((folder) => path.join('..', folder)).join(' ');
  execSync(`cp -r ${folders} .`, IN_DIST);
}

// Function to create a zip file
function createZip(zipFileName, manifest) {
  fs.writeFileSync(path.join(DIST, MANIFEST), JSON.stringify(manifest, null, 2));

  const folders = FOLDERS.map((folder) => path.join(folder, '*')).join(' ');
  execSync(`zip -r ${zipFileName} ${MANIFEST} ${folders}`, IN_DIST);
}

// Function to clean up the dist folder
function cleanUp() {
  const folders = FOLDERS.join(' ');
  execSync(`rm -rf ${MANIFEST} ${folders}`, IN_DIST);
}

// Function to remove [DEV] suffix from name if present
function getProductionName(name) {
  return name.replace(/\s*\[DEV\]\s*$/, '').trim();
}

// Remove dev.gpx.studio (gpx.studio's development deployment, for testing):
// a new host would make Chrome disable the extension on update until users
// approve it.
function withoutDevHosts(manifest) {
  const keep = (patterns) => patterns.filter((pattern) => !pattern.includes('dev.gpx.studio'));
  return {
    ...manifest,
    host_permissions: keep(manifest.host_permissions),
    content_scripts: manifest.content_scripts.map((entry) => ({ ...entry, matches: keep(entry.matches) })),
    web_accessible_resources: manifest.web_accessible_resources.map((entry) => ({
      ...entry,
      matches: keep(entry.matches),
    })),
  };
}

// Read the original manifest file
const manifest = withoutDevHosts(JSON.parse(fs.readFileSync(MANIFEST, 'utf-8')));
const { version } = manifest;

// Generate zip filenames
const chromeZip = `${version}-chrome.zip`;
const firefoxZip = `${version}-firefox.zip`;
const chromeUnzipped = path.join(DIST, `${version}-chrome`);

// Set up the CLI options (kept for future options)
program.parse(process.argv);

// make sure dist folder exists, if not create it
if (!fs.existsSync(DIST)) {
  fs.mkdirSync(DIST);
}

// Remove existing zips (force by default)
if (fs.existsSync(path.join(DIST, chromeZip))) {
  fs.rmSync(path.join(DIST, chromeZip));
}

if (fs.existsSync(path.join(DIST, firefoxZip))) {
  fs.rmSync(path.join(DIST, firefoxZip));
}

// Remove existing unzipped Chrome folder
if (fs.existsSync(chromeUnzipped)) {
  fs.rmSync(chromeUnzipped, { recursive: true, force: true });
}

// Copy shared files to dist folder
copySharedFiles();

// Create Chrome build (remove [DEV] from name)
const manifestChrome = {
  ...manifest,
  name: getProductionName(manifest.name),
};
createZip(chromeZip, manifestChrome);

// Create Firefox build (remove [DEV] from name)
const manifestFirefox = Object.fromEntries(
  Object.entries({
    ...manifest,
    ...JSON.parse(fs.readFileSync('manifest-firefox.json', 'utf-8')),
  }).filter(([, value]) => value !== null)
);
manifestFirefox.name = getProductionName(manifest.name);
createZip(firefoxZip, manifestFirefox);

// Unzip Chrome version
execSync(`unzip -q ${chromeZip} -d ${version}-chrome`, IN_DIST);

// Clean up dist folder
cleanUp();

console.log(`Chrome and Firefox v${version} builds created successfully!`);
console.log(`Chrome build unzipped to: dist/${version}-chrome`);
