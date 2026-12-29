/** Where things really are. The listings of Doxygen have the right numbers; the locations of what they define may not. */
import type { CodeLine, Id } from '../model/types';

const squeeze = (text: string): string => text.replace(/\s+/g, '');

/** Whether a line has a name, and not only as a part of a longer one. */
function has(line: string, name: string): boolean {
  if (!/^[\p{L}\p{N}_]+$/u.test(name)) return squeeze(line).includes(squeeze(name));
  return new RegExp(`(?<![\\p{L}\\p{N}_])${name}(?![\\p{L}\\p{N}_])`, 'u').test(line);
}

/**
 * Doxygen does not count the line breaks of a raw string, R"(…)", inside a function: it says that everything below is
 * higher than it is. `lost` is, for each line, how many breaks of that kind there are above, so it is the most a
 * definition can have moved.
 */
function lostLines(text: string[]): number[] {
  const lost: number[] = [];
  let total = 0;
  let breaks = 0;
  let end: string | undefined;
  for (const line of text) {
    let at = 0;
    if (end !== undefined) breaks++;
    for (;;) {
      if (end !== undefined) {
        const close = line.indexOf(end, at);
        if (close < 0) break;
        at = close + end.length;
        end = undefined;
        total += breaks;
      }
      const open = /R"([^\s()\\]{0,16})\(/g;
      open.lastIndex = at;
      const found = open.exec(line);
      if (!found) break;
      end = `)${found[1]}"`;
      breaks = 0;
      at = open.lastIndex;
    }
    lost.push(total);
  }
  return lost;
}

export class Lines {
  private readonly files = new Map<string, { text: string[]; lost: number[] }>();
  /** Definitions already found, with the line that Doxygen gave: two overloads are not on the same one. */
  private readonly taken = new Map<string, number>();

  /** `listings` are the lines of each file, by its path. */
  constructor(listings: Iterable<[string, CodeLine[]]>) {
    for (const [path, lines] of listings) {
      const text: string[] = [];
      for (const { n, spans } of lines) text[n! - 1] = spans.map((span) => span.s).join('');
      this.files.set(path, { text: Array.from(text, (line) => line ?? ''), lost: [] });
    }
  }

  /** The line where `name` is defined, given the one that Doxygen says. Nothing if that one is blank. */
  find(path: string, line: number, name: string, column = 1): number | undefined {
    const file = this.files.get(path);
    if (!file) return line;
    const { text } = file;
    if (!file.lost.length) file.lost = lostLines(text);
    const candidates: number[] = [];
    for (let at = line; at <= Math.min(text.length, line + (file.lost.at(-1) ?? 0)); at++) {
      const known = this.taken.get(`${path}:${at}:${name}`);
      if (at - line <= file.lost[at - 1]! && has(text[at - 1]!, name) && (known ?? line) === line) candidates.push(at);
    }
    // The column is right, and tells the definition from a call.
    const found = candidates.find((at) => squeeze(text[at - 1]!.slice(column - 1)).startsWith(squeeze(name))) ?? candidates[0];
    if (found !== undefined) this.taken.set(`${path}:${found}:${name}`, line);
    return found ?? (text[line - 1]?.trim() ? line : undefined);
  }
}

/** A definition and the place where Doxygen says it is. */
export interface Place { id: Id; line: number; column: number }
