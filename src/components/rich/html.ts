/**
 * Inline text of the model as HTML. It is a string and not a component because every space counts here, and templates
 * may add or drop them between elements.
 */
import katex from 'katex';
import type { Id, Inline } from '../../model/types';
import { href, isExternal } from '../../lib/url';
import { compound, enumOf, inRepository, memberOf, nameOf, urlOf } from '../../lib/site';

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
export const escapeHtml = (text: string): string => text.replace(/[&<>"]/g, (c) => ESCAPES[c] ?? c);

export interface InlineOptions {
  /** False where the text is a second copy, such as an index: its anchors would repeat ids. */
  anchors?: boolean;
  /** False inside something that is already a link. */
  links?: boolean;
}

const TAGS = { code: 'code', em: 'em', strong: 'strong', del: 'del', u: 'u', sub: 'sub', sup: 'sup', small: 'small' } as const;

export function inlineHtml(inlines: Inline[], options: InlineOptions = {}): string {
  return inlines.map((inline) => one(inline, options, false)).join('');
}

function one(inline: Inline, options: InlineOptions, inCode: boolean): string {
  const inside = (kids: Inline[], code = inCode, next = options): string => kids.map((kid) => one(kid, next, code)).join('');
  switch (inline.t) {
    case 'text': return escapeHtml(inline.v);
    case 'ref': {
      const url = urlOf(inline.id);
      const looksLikeCode = !inCode && isCodeName(inline);
      const content = inside(inline.c, inCode || looksLikeCode, { ...options, links: false });
      const text = looksLikeCode ? `<code>${content}</code>` : content;
      return url && options.links !== false ? `<a href="${escapeHtml(href(url))}">${text}</a>` : text;
    }
    case 'link': {
      const url = linkTarget(inline.href);
      const content = inside(inline.c, inCode, { ...options, links: false });
      if (!url || options.links === false) return content;
      return `<a href="${escapeHtml(url)}"${isExternal(url) ? ' rel="external"' : ''}>${content}</a>`;
    }
    case 'image': return imageHtml(inline);
    case 'math': {
      const html = katex.renderToString(inline.tex, { output: 'mathml', displayMode: inline.display, throwOnError: false, strict: 'ignore' })
        // The source of the formula is there to be copied, not to be found next to the formula itself.
        .replaceAll('<annotation ', '<annotation data-pagefind-ignore ');
      return inline.display ? `<span class="math-block" tabindex="0">${html}</span>` : html;
    }
    case 'anchor': return options.anchors === false ? '' : `<span id="${escapeHtml(inline.id)}"></span>`;
    case 'br': return '<br>';
    default: {
      const tag = TAGS[inline.t];
      return `<${tag}>${inside(inline.c, inCode || inline.t === 'code')}</${tag}>`;
    }
  }
}

/** The same text without marks, for titles, descriptions and labels. */
export const plainText = (inlines: Inline[]): string => inlines.map((inline): string => {
  switch (inline.t) {
    case 'text': return inline.v;
    case 'image': return inline.alt;
    case 'math': return inline.tex;
    case 'anchor': return '';
    case 'br': return ' ';
    default: return plainText(inline.c);
  }
}).join('');

/** Doxygen links names in the middle of a sentence. Those are code even if the author did not mark them. */
function isCodeName(ref: { id: Id; c: Inline[] }): boolean {
  if (ref.c.some((kid) => kid.t !== 'text')) return false;
  const kind = compound(ref.id)?.kind;
  if (kind === undefined && !memberOf(ref.id) && !enumOf(ref.id)) return false;
  if (kind === 'page' || kind === 'group' || kind === 'example') return false;
  const text = plainText(ref.c);
  const bare = text.replace(/\(.*\)$/s, '').replace(/^::/, '');
  return bare !== '' && nameOf(ref.id).endsWith(bare);
}

/** Address of a link the author wrote. A path without a scheme is a file of the project: it only exists in the repository. */
function linkTarget(url: string): string | undefined {
  // "https://" alone is an example of a scheme that Doxygen took for an address.
  if (/^[a-z][a-z\d+.-]*:\/*$/i.test(url)) return undefined;
  if (isExternal(url) || /^[/#]/.test(url)) return href(url);
  return inRepository(url);
}

type Image = Extract<Inline, { t: 'image' }>;

/** `<img>` for the image, with its caption below when it sits inside a sentence and cannot be a figure. */
function imageHtml(image: Image): string {
  const picture = pictureHtml(image);
  return image.caption ? `<span class="image-with-caption">${picture}<span>${escapeHtml(image.caption)}</span></span>` : picture;
}

export function pictureHtml({ src, alt, width, height }: Image): string {
  const size = [['width', width], ['height', height]].flatMap(([name, value]) => {
    if (!value) return [];
    // Doxygen passes on what the author wrote for HTML: "300", "300px" or "50%".
    return [`${name}:${/^\d+(\.\d+)?$/.test(value) ? `${value}px` : value}`];
  });
  const style = size.length > 0 ? ` style="${escapeHtml(size.join(';'))}"` : '';
  return `<img src="${escapeHtml(href(src))}" alt="${escapeHtml(alt)}" loading="lazy"${style}>`;
}
