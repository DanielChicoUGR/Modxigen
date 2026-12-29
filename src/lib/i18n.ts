/**
 * Interface texts. A site has one language, so the code that loads the model sets it once with `setLanguage()`
 * and every component calls `t()` without passing it around.
 */
import type { CompoundKind, MemberKind } from '../model/types';
import { en, type Key, type Messages } from '../i18n/en';
import { es } from '../i18n/es';

const languages: Record<string, Messages> = { en, es };

let language = 'en';
let messages: Messages = en;
let numbers = new Intl.NumberFormat('en');
let plurals = new Intl.PluralRules('en');

/** `lang` is `Site.project.lang` (BCP 47). Languages without a translation use English texts. */
export function setLanguage(lang: string): void {
  const primary = lang.toLowerCase().split('-')[0] ?? '';
  language = primary in languages ? primary : 'en';
  messages = languages[language] ?? en;
  numbers = new Intl.NumberFormat(language);
  plurals = new Intl.PluralRules(language);
}

/** Language the interface is really shown in, for `lang` attributes when the project's own is not translated. */
export const interfaceLanguage = (): string => language;

export type Values = Record<string, string | number>;

/** Text for a key, with `{name}` replaced by `values.name`. Numbers are written the way the language does. */
export function t(key: Key, values: Values = {}): string {
  return messages[key].replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = values[name];
    return value === undefined ? whole : typeof value === 'number' ? numbers.format(value) : value;
  });
}

type CountKey = Key extends infer K ? (K extends `${infer Stem}.one` ? Stem : never) : never;

/** "1 file", "1,204 files": picks the right form of a `.one` / `.other` pair. */
export function count(key: CountKey, n: number): string {
  return t(`${key}.${plurals.select(n) === 'one' ? 'one' : 'other'}` as Key, { n });
}

/** Kinds of the model, plus the ones a page tells apart by itself. */
export type AnyKind = CompoundKind | MemberKind | 'constructor' | 'destructor' | 'operator' | 'enumValue';

export const kindName = (kind: AnyKind): string => t(`kind.${kind}`);
export const kindPlural = (kind: AnyKind): string => t(`kinds.${kind}`);
