/** One line about anything, for the lists that lead to it. */
import type { Compound, Inline, Member } from '../../model/types';
import { plainText } from '../rich/html';

const LONGEST = 180;

/** The brief of the author. Guides and modules may have none, so for them it is how their first paragraph starts. */
export function summary(c: Compound | Member): Inline[] {
  if (c.doc.brief.length > 0) return c.doc.brief;
  if (c.kind !== 'page' && c.kind !== 'group') return [];
  const first = c.doc.body.find((block) => block.t === 'para' && plainText(block.c).trim() !== '');
  if (first?.t !== 'para') return [];
  const text = plainText(first.c).replace(/\s+/g, ' ').trim();
  if (text.length > LONGEST) {
    // Better whole sentences than one more that is cut.
    const sentence = /^.{40,}[.!?](?= )/.exec(text.slice(0, LONGEST))?.[0];
    return [{ t: 'text', v: sentence ?? `${text.slice(0, text.lastIndexOf(' ', LONGEST))}…` }];
  }
  // A paragraph that leads to a list or a formula stops in the middle of a sentence.
  const end: Inline[] = /[.!?…]$/.test(text) ? [] : [{ t: 'text', v: '…' }];
  return [...first.c.filter((inline) => inline.t !== 'image'), ...end];
}

/** The same as plain text, for the description that search engines and link previews show. */
export const description = (c: Compound): string | undefined =>
  plainText(summary(c)).replace(/\s+/g, ' ').trim() || undefined;
