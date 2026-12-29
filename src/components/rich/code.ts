/** Lines of code as HTML. Doxygen colors the languages it parses; Shiki colors the rest. Both end in the same classes. */
import { bundledLanguages, bundledLanguagesAlias, createCssVariablesTheme, createHighlighter } from 'shiki';
import type { BundledLanguage, HighlighterGeneric, BundledTheme } from 'shiki';
import type { CodeLine, CodeSpan, TokenClass } from '../../model/types';
import { href } from '../../lib/url';
import { urlOf } from '../../lib/site';
import { escapeHtml } from './html';

/** Tokens of one line, with links to what is documented here. */
export const spansHtml = (spans: CodeSpan[]): string => spans.map(({ s, k, ref }) => {
  const url = ref && urlOf(ref);
  const text = escapeHtml(s);
  const attributes = k ? ` class="tok-${k}"` : '';
  if (url) return `<a${attributes} href="${escapeHtml(href(url))}">${text}</a>`;
  return k ? `<span${attributes}>${text}</span>` : text;
}).join('');

/** Lines are blocks inside a `<pre>`, so their line breaks are not seen, but the search and whoever copies need them. */
export const linesHtml = (lines: CodeLine[]): string =>
  lines.map((line) => `<span class="line">${spansHtml(line.spans)}\n</span>`).join('');

export const linesText = (lines: CodeLine[]): string =>
  lines.map((line) => line.spans.map((span) => span.s).join('')).join('\n');

const PREFIX = '--shiki-';
/** What the variables theme calls each token, in the classes of the model. */
const CLASSES: Record<string, TokenClass> = {
  'token-keyword': 'keyword', 'token-string': 'string', 'token-string-expression': 'string', 'token-constant': 'number',
  'token-comment': 'comment', 'token-function': 'type', 'token-link': 'string',
};

const theme = createCssVariablesTheme({ name: 'classes', variablePrefix: PREFIX });
let loading: Promise<HighlighterGeneric<BundledLanguage, BundledTheme>> | undefined;

/** Colors plain lines if Shiki knows the language; otherwise returns them as they are. */
export async function colorLines(lines: CodeLine[], lang: string): Promise<CodeLine[]> {
  const language = lang.toLowerCase();
  if (!(language in bundledLanguages) && !(language in bundledLanguagesAlias)) return lines;
  loading ??= createHighlighter({ langs: [], themes: [theme] });
  const highlighter = await loading;
  await highlighter.loadLanguage(language as BundledLanguage);
  const colored = highlighter.codeToTokensBase(linesText(lines), { lang: language as BundledLanguage, theme });
  return colored.map((tokens) => ({
    spans: tokens.map(({ content, color }): CodeSpan => {
      const k = CLASSES[color?.slice(`var(${PREFIX}`.length, -1) ?? ''];
      return k ? { s: content, k } : { s: content };
    }),
  }));
}
