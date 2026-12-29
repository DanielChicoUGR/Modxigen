/** URLs of the model are root-relative and know nothing about where the site is published. */

const base = (import.meta.env.BASE_URL ?? '/').replace(/\/+$/, '');

/**
 * Turns a root-relative URL of the model ("/api/cache/Store/#lookup") into one that works under the deployment base.
 * Anchors, relative URLs and URLs with a scheme are returned as they are.
 */
export function href(url: string): string {
  return url.startsWith('/') && !url.startsWith('//') ? base + url : url;
}

/** True for links that leave the site. */
export function isExternal(url: string): boolean {
  return /^([a-z][a-z\d+.-]*:|\/\/)/i.test(url);
}
