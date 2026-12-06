export interface TagtogCompanyProfile {
  id: string;
  displayName: string;
  links: { app: string; entity: string; legacyId: string; originalName: string }[];
  source: 'TAGTOG';
}

export function isCrmDirectorySourceId(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]{0,18}$/.test(value);
}

function nonEmptyText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function isTagtogProfileForCompany(value: unknown, companyId: string): value is TagtogCompanyProfile {
  if (!value || typeof value !== 'object') return false;
  const profile = value as Partial<TagtogCompanyProfile>;
  return profile.source === 'TAGTOG' &&
    nonEmptyText(profile.id) && nonEmptyText(profile.displayName) &&
    Array.isArray(profile.links) && profile.links.every(link =>
      link && nonEmptyText(link.app) && nonEmptyText(link.entity) && nonEmptyText(link.legacyId) && nonEmptyText(link.originalName)
    ) &&
    profile.links.some(link => link.app === 'CRM' && link.entity === 'Company' && link.legacyId === companyId);
}
