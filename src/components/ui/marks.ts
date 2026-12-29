/** The mark of each kind of symbol. Kind.astro draws it; the navigation tree and the search write their own HTML. */
import type { AnyKind } from '../../lib/i18n';
import type { IconName } from './icons';

export const marks: Record<AnyKind, IconName> = {
  class: 'bracesFull', struct: 'braces', union: 'bracesSplit', interface: 'braces', exception: 'warning',
  protocol: 'braces', category: 'braces', service: 'bracesFull', singleton: 'bracesFull', concept: 'angle', type: 'equals',
  enum: 'enumeration', enumValue: 'value', namespace: 'scope', module: 'group',
  function: 'parens', constructor: 'parensPlus', destructor: 'parens', operator: 'parens', variable: 'value', property: 'value',
  typedef: 'equals', define: 'hash', friend: 'friend', event: 'signal', signal: 'signal', slot: 'slot', other: 'value',
  file: 'file', dir: 'folder', group: 'group', page: 'page', example: 'example',
};
