// Resolve the latest public release once and point the static download links at
// its assets. If GitHub is unavailable, every link still goes to the release page.
const RELEASE_API = 'https://api.github.com/repos/suj1e/odela-releases/releases/latest';
const DOWNLOAD_TARGET = 'odela-download';

type Asset = {
  name: string;
  browser_download_url: string;
  size: number;
};

type Release = {
  tag_name: string;
  html_url: string;
  assets: Asset[];
};

const PLATFORMS = {
  macos: /^odela-.*-mac-arm64\.dmg$/i,
  windows: /^odela-.*-win-x64\.exe$/i,
  linux: /^odela-.*-linux-x86_64\.AppImage$/i
} as const;

function humanSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function assetFor(release: Release, pattern: RegExp): Asset | undefined {
  return release.assets.find((asset) => pattern.test(asset.name));
}

function setState(root: HTMLElement, platform: keyof typeof PLATFORMS, asset: Asset | undefined): void {
  const state = root.querySelector<HTMLElement>(`[data-release-state="${platform}"]`);
  const link = root.querySelector<HTMLAnchorElement>(`[data-release-platform="${platform}"]`);
  if (!link) return;
  if (!asset) {
    link.dataset.ready = 'false';
    link.setAttribute('aria-disabled', 'true');
    link.removeAttribute('target');
    link.removeAttribute('download');
    if (state) state.textContent = root.dataset.unavailable ?? '';
    return;
  }
  link.href = asset.browser_download_url;
  // Download into a hidden iframe so the browser never navigates away from odela.beer.
  link.target = DOWNLOAD_TARGET;
  link.download = asset.name;
  link.dataset.ready = 'true';
  link.setAttribute('aria-disabled', 'false');
  if (state) {
    const size = humanSize(asset.size);
    const format = state.dataset.format ?? '';
    state.textContent = size ? `${format} · ${size}` : format;
  }
}

function applyRelease(root: HTMLElement, release: Release): void {
  const version = release.tag_name.replace(/^v/, '');
  document.querySelectorAll<HTMLElement>('[data-release-version]').forEach((node) => {
    node.textContent = version;
  });
  const page = root.querySelector<HTMLAnchorElement>('[data-release-page]');
  if (page) page.href = release.html_url;
  const checksum = release.assets.find((asset) => asset.name === 'SHA256SUMS');
  const checksumLink = root.querySelector<HTMLAnchorElement>('[data-release-checksum]');
  if (checksum && checksumLink) {
    checksumLink.href = checksum.browser_download_url;
    checksumLink.hidden = false;
  }
  const meta = root.querySelector<HTMLElement>('[data-release-meta]');
  if (meta) meta.textContent = `odela ${version}`;
  for (const platform of Object.keys(PLATFORMS) as Array<keyof typeof PLATFORMS>) {
    setState(root, platform, assetFor(release, PLATFORMS[platform]));
  }
}

async function loadRelease(root: HTMLElement): Promise<void> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(RELEASE_API, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`release API ${response.status}`);
    applyRelease(root, (await response.json()) as Release);
  } catch (error) {
    console.warn('release download lookup failed', error);
    const meta = root.querySelector<HTMLElement>('[data-release-meta]');
    if (meta) meta.textContent = root.dataset.failed ?? '';
    root.querySelectorAll<HTMLAnchorElement>('[data-release-platform]').forEach((link) => {
      link.dataset.ready = 'false';
      link.setAttribute('aria-disabled', 'true');
      link.removeAttribute('target');
      link.removeAttribute('download');
    });
  } finally {
    window.clearTimeout(timer);
  }
}

export function initReleaseDownloads(): void {
  for (const root of document.querySelectorAll<HTMLElement>('[data-release-download]')) {
    root.querySelectorAll<HTMLAnchorElement>('[data-release-platform]').forEach((link) => {
      link.addEventListener('click', (event) => {
        if (link.dataset.ready !== 'true') event.preventDefault();
      });
    });
    void loadRelease(root);
  }
}
