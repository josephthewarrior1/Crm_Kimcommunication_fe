import { crmService } from '@/lib/services/crmService';
import type { Company } from '@/lib/types';

type Options = NonNullable<Parameters<typeof crmService.getCompaniesList>[0]> & { page: number; size: number };

export function companySearchTerm(value: string | undefined) {
  return (value || '').trim().toLowerCase();
}

function isAdditionalMatch(company: Company, options: Options) {
  if (options.groupId && String(company.group?.id) !== options.groupId) return false;
  if (options.industry && companySearchTerm(company.industry) !== companySearchTerm(options.industry)) return false;
  const query = companySearchTerm(options.search);
  return ![company.name, company.brandName, company.city, company.group?.name]
    .some(value => (value || '').toLowerCase().includes(query));
}

export async function getCompaniesWithDirectorySearch(options: Options, matchingIds: string[], signal: AbortSignal) {
  if (!matchingIds.length) return crmService.getCompaniesList(options, signal);

  const candidates = await Promise.allSettled(matchingIds.map(id => crmService.getCompanyById(id, signal)));
  signal.throwIfAborted();
  const extras = candidates.flatMap(result =>
    result.status === 'fulfilled' && result.value && isAdditionalMatch(result.value, options) ? [result.value] : []
  );
  if (!extras.length) return crmService.getCompaniesList(options, signal);

  const { page, size } = options;
  const start = (page - 1) * size;
  const shared = extras.slice(start, start + size);
  const crmOffset = Math.max(0, start - extras.length);
  const crmPage = Math.floor(crmOffset / size) + 1;
  const offsetInPage = crmOffset % size;
  const native = await crmService.getCompaniesList({ ...options, page: crmPage }, signal);
  const needed = size - shared.length;
  const items = native.items.slice(offsetInPage, offsetInPage + needed);
  if (items.length < needed && crmPage < native.totalPages) {
    const next = await crmService.getCompaniesList({ ...options, page: crmPage + 1 }, signal);
    items.push(...next.items.slice(0, needed - items.length));
  }
  const total = native.total + extras.length;
  return { items: [...shared, ...items], page, size, total, totalPages: Math.max(1, Math.ceil(total / size)) };
}
