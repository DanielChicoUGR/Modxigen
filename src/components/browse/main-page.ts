/** The project's main page without what the header of the home already says: its logo and its title. */
import type { Block, Compound } from '../../model/types';
import type { OutlineItem } from '../shell/types';
import { site } from '../../lib/site';
import { plainText } from '../rich/html';

export interface MainPage {
  blocks: Block[];
  outline: OutlineItem[];
  /** Id of the title that was removed, so that links to it still arrive. */
  titleId?: string;
  /** For Blocks: 0 when the sections hung from the removed title and have to go up one level. */
  under: 0 | 1;
}

const isLogo = (block: Block | undefined): boolean => {
  if (block?.t !== 'para' || !site.project.logo) return false;
  const rest = block.c.filter((inline) => !(inline.t === 'text' && inline.v.trim() === ''));
  return rest.length === 1 && rest[0]!.t === 'image' && rest[0]!.src === `/assets/${site.project.logo}`;
};

export function mainPage(c: Compound): MainPage {
  const blocks = [...c.doc.body];
  if (isLogo(blocks[0])) blocks.shift();
  const first = blocks[0];
  const names = [site.project.name, c.title].map((name) => name.trim().toLowerCase());
  let titleId: string | undefined;
  if (first?.t === 'heading' && names.includes(plainText(first.c).trim().toLowerCase())) {
    titleId = first.id;
    blocks.shift();
    if (isLogo(blocks[0])) blocks.shift();
  }
  const outline = c.outline.filter((item) => item.id !== titleId);
  const under = titleId !== undefined && outline.every((item) => item.level > 2) ? 0 : 1;
  return { blocks, titleId, under, outline: outline.map((item) => ({ ...item, level: item.level + under - 1 })) };
}
