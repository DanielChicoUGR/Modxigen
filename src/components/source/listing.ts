/** A whole source file as HTML. Files have thousands of lines, so nothing here adds an element that does no work. */
import type { CodeLine, CodeSpan, SourceFile } from '../../model/types';
import { t } from '../../lib/i18n';
import { nameOf, urlOf } from '../../lib/site';
import { href } from '../../lib/url';
import { colorLines, spansHtml } from '../rich/code';
import { escapeHtml } from '../rich/html';
import { docParts, type DocPart } from './doc-comments';

/** Doxygen lists files it has no colors for, such as Markdown. Those get them from Shiki, and keep their numbers. */
async function colored(file: SourceFile): Promise<CodeLine[]> {
  const plain = file.lines.every((line) => line.def === undefined && line.spans.every((span) => !span.k && !span.ref));
  if (!plain) return file.lines;
  const lines = await colorLines(file.lines, file.language);
  return file.lines.map((line, i) => ({ ...line, spans: lines[i]?.spans ?? line.spans }));
}

/** Neighbors of the same kind become one, so that they need one element. */
function joined(spans: CodeSpan[]): CodeSpan[] {
  const result: CodeSpan[] = [];
  for (const span of spans) {
    const last = result.at(-1);
    if (last && !last.ref && !span.ref && last.k === span.k) result[result.length - 1] = { ...last, s: last.s + span.s };
    else result.push(span);
  }
  return result;
}

function contents(spans: CodeSpan[], part: DocPart | undefined): string {
  // The line itself has the color of the comment.
  if (part === 'whole') return spansHtml(spans.map(({ s, ref }) => ({ s, ref })));
  const at = part === 'tail' ? spans.findIndex((span) => span.k === 'comment') : -1;
  if (at < 0) return spansHtml(spans);
  return `${spansHtml(spans.slice(0, at))}<span class="tok-comment is-doc">${spansHtml(spans.slice(at).map(({ s }) => ({ s })))}</span>`;
}

function lineHtml(line: CodeLine, number: number, part: DocPart | undefined): string {
  const url = line.def && urlOf(line.def);
  const reference = line.def && url
    ? `<a class="line-doc" href="${escapeHtml(href(url))}" aria-label="${escapeHtml(t('code.docsOf', { name: nameOf(line.def) }))}"></a>`
    : '';
  // Without a character in it, a blank line would vanish from what the reader selects and copies.
  const text = contents(joined(line.spans), part) || '\n';
  // Hundreds of numbers would bury everything else for someone who moves with Tab, so they are only for the pointer.
  return `<span class="line${part === 'whole' ? ' is-doc' : ''}" id="L${number}">`
    + `<a class="line-number" href="#L${number}" data-n="${number}" tabindex="-1"></a>${reference}${text}</span>`;
}

export interface Listing { html: string; /** Whether there is anything for the "documentation comments" switch to hide. */ hasDocs: boolean }

export async function listing(file: SourceFile): Promise<Listing> {
  const lines = await colored(file);
  const parts = docParts(lines);
  return {
    html: lines.map((line, i) => lineHtml(line, line.n ?? i + 1, parts[i])).join(''),
    hasDocs: parts.some(Boolean),
  };
}
