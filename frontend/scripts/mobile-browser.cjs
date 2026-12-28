// Launch through Playwright's version-matched driver. On macOS the WebKit
// wrapper supplies the bundled frameworks that Playwright.app needs.
const { existsSync } = require('node:fs');
const { basename, join } = require('node:path');
const { homedir } = require('node:os');

async function withMobileBrowser(run, engine = 'webkit') {
  const mac = process.platform === 'darwin';
  if (mac && process.env.CODEX_SANDBOX === 'seatbelt') {
    throw new Error('Browser startup requires access to the macOS desktop session. Use an approved browser run or a normal Terminal session.');
  }
  if (!['webkit', 'chromium'].includes(engine)) throw new Error('Use webkit or chromium.');
  // Accept a project installation or the existing desktop toolchain without
  // making Playwright part of the production Angular dependency tree.
  const desktop = join(homedir(), '.cache', 'codex-runtimes', 'codex-primary-runtime', 'dependencies', 'node');
  const driver = require.resolve('playwright', { paths: [__dirname, desktop] });
  const browserType = require(driver)[engine];
  const launcher = browserType.executablePath();
  if (!existsSync(launcher) || (mac && engine === 'webkit' && basename(launcher) !== 'pw_run.sh')) {
    throw new Error('Missing matching Playwright launcher. Run npx playwright install ' + engine);
  }
  const browser = await browserType.launch({ headless: true });
  try {
    return await run(browser);
  } finally {
    await browser.close();
  }
}

module.exports = { withMobileBrowser };

if (require.main === module) {
  withMobileBrowser(async browser => {
    for (let i = 0; i < 3; i++) {
      const page = await browser.newPage({ isMobile: true, hasTouch: true, viewport: { width: 402, height: 874 } });
      try {
        await page.setContent('<meta name="viewport" content="width=device-width"><button onclick="this.textContent=42">Tap</button>');
        await page.locator('button').tap();
        await page.getByText('42').waitFor({ timeout: 3000 });
        await page.screenshot();
      } finally {
        await page.close();
      }
    }
    console.log(browser.browserType().name(), browser.version(), 'passed three mobile contexts');
  }, process.argv[2]).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
