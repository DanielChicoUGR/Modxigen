/** Tells documentation comments, which are already on the reference pages, from the comments that explain the code. */
import type { CodeLine } from '../../model/types';

/** Nothing but documentation on the line, or documentation after some code: "int size;  ///< Elements." */
export type DocPart = 'whole' | 'tail';

const ONE_LINE = /^(\/\/\/(?!\/)|\/\/!|##(?!#)|!>|!<|--!)/;
const BLOCK = /^(\/\*[*!](?![*/])|"""|''')/;

/** One answer per line. Works on the comments that Doxygen found, so "///" inside a string is not one. */
export function docParts(lines: CodeLine[]): (DocPart | undefined)[] {
  /** What closes the block we are in. */
  let closing: string | undefined;
  return lines.map((line) => {
    let documented = false;
    let other = false;
    for (const { s, k } of line.spans) {
      const text = s.trim();
      if (text === '') continue;
      if (closing !== undefined) {
        documented = true;
        if (text.includes(closing)) closing = undefined;
      } else if (k === 'comment' && BLOCK.test(text)) {
        documented = true;
        const close = text.startsWith('/*') ? '*/' : text.slice(0, 3);
        if (!text.includes(close, 3)) closing = close;
      } else if (k === 'comment' && ONE_LINE.test(text)) documented = true;
      else other = true;
    }
    // A blank line inside a block belongs to it.
    if (closing !== undefined && !other) return 'whole';
    return documented ? (other ? 'tail' : 'whole') : undefined;
  });
}
