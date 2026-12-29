/** Where a file or folder is: in the site and in the repository. */
import type { Crumb } from '../shell/types';
import type { Compound } from '../../model/types';
import { t } from '../../lib/i18n';
import { compounds, config } from '../../lib/site';

const dirsByPath = new Map<string, Compound>(compounds.filter((c) => c.kind === 'dir').map((c) => [c.name, c]));

/** "Files", then each folder. Folders outside the documented ones are plain text. */
export function fileCrumbs(path: string): Crumb[] {
  const parts = path.split('/');
  return [
    { label: t('nav.files'), url: '/files/' },
    ...parts.map((label, i): Crumb => ({
      label,
      code: true,
      url: i < parts.length - 1 ? dirsByPath.get(parts.slice(0, i + 1).join('/'))?.url : undefined,
    })),
  ];
}

export const repositoryUrl = (path: string): string | undefined =>
  config.repository && `${config.repository.replace(/\/+$/, '')}/blob/HEAD/${path.split('/').map(encodeURIComponent).join('/')}`;
