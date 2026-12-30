export type BreadcrumbPart = {
  label: string;
  current?: boolean;
};

export function buildBreadcrumb(groupTitle: string, pageTitle: string): BreadcrumbPart[] {
  const parts: BreadcrumbPart[] = [{ label: 'Docs' }];
  if (groupTitle !== pageTitle) parts.push({ label: groupTitle });
  parts.push({ label: pageTitle, current: true });
  return parts;
}
