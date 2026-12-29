import type { Site } from '../../model/types';

export interface NavLink { label: string; url: string }

/** What is the same on every page of a site. Build it once and pass it to every layout. */
export interface Frame {
  project: Site['project'];
  generator?: Site['generator'];
  /** Main sections, in order. Only the ones the project has. `id` is matched against the page's `section`. */
  sections: (NavLink & { id: string })[];
  /** From modxigen.json. */
  accent?: string;
  repository?: string;
  links?: { label: string; href: string }[];
}

/** A step of the breadcrumbs. The last one is the current page and needs no url. */
export interface Crumb { label: string; url?: string; /** Set in the code font. */ code?: boolean }

export interface OutlineItem {
  /** Id of an element on this page. */
  id: string;
  text: string;
  /** 2 for sections, 3 and deeper are indented. Default 2. */
  level?: number;
  code?: boolean;
}
