/** Serves the built page and opens it in the installed Chrome. */
import { chromium, type Page } from 'playwright-core';
import { preview } from 'vite';

/** What GitHub is said to have counted in the checks. */
export const STARS = 128;

export interface OpenOptions {
  hash?: string;
  width?: number;
  height?: number;
  scale?: number;
  locale?: string;
  headless?: boolean;
  args?: string[];
  reducedMotion?: boolean;
  /** A phone: fingers instead of a mouse. */
  touch?: boolean;
  /** For pictures that others will see: no number of stars, because it would be made up. */
  published?: boolean;
  /** Runs before the page is opened, to get between it and the network. */
  prepare?: (page: Page) => Promise<void>;
}

export async function openPage(options: OpenOptions = {}) {
  const { hash = '', width = 1440, height = 900, scale = 2, locale = 'en-US' } = options;
  const server = await preview({ preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
  const address = server.httpServer.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: options.headless ?? true,
    args: ['--use-angle=metal', '--enable-gpu', ...(options.args ?? [])],
  });
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: scale,
    locale,
    hasTouch: options.touch ?? false,
    isMobile: options.touch ?? false,
    reducedMotion: options.reducedMotion ? 'reduce' : 'no-preference',
  });
  const page = await context.newPage();
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`exception: ${e.message}`));
  // Checks ask nobody outside, and the number of stars is always the same.
  await context.route('https://api.github.com/**', (route) =>
    route.fulfill({ json: options.published ? {} : { stargazers_count: STARS } }),
  );
  await options.prepare?.(page);
  await page.goto(`http://127.0.0.1:${port}/${hash}`);
  return {
    page,
    problems,
    close: async () => {
      await browser.close();
      await server.close();
    },
  };
}

export const playable = (page: Page) =>
  page.waitForFunction(() => (window as any).marbleduct?.isPlayable(), null, { timeout: 60_000 });
