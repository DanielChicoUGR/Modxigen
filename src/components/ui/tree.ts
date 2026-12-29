import type { AnyKind } from '../../lib/i18n';

export interface TreeNode {
  label: string;
  /** Root-relative URL from the model. Without it the row is plain text. */
  url?: string;
  kind?: AnyKind;
  current?: boolean;
  /** Starts open. By default a branch is open when it holds the current page. */
  open?: boolean;
  children?: TreeNode[];
}

/** True when this node or anything under it is the current page. */
export const holdsCurrent = (node: TreeNode): boolean =>
  Boolean(node.current) || (node.children?.some(holdsCurrent) ?? false);
