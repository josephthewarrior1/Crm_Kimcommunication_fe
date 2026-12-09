export const roleTabs = ['USER', 'MANAGER', 'ADMIN'] as const;
export type CrmRole = typeof roleTabs[number];

export const roleLabels: Record<CrmRole, string> = {
  USER: 'User klien',
  MANAGER: 'PIC kantor',
  ADMIN: 'Admin CRM',
};

export function primaryCrmRole(roles: string[] = []): CrmRole | undefined {
  if (roles.includes('ADMIN')) return 'ADMIN';
  if (roles.includes('MANAGER')) return 'MANAGER';
  if (roles.includes('USER')) return 'USER';
}

export function crmRoleLabel(role: string): string {
  return Object.prototype.hasOwnProperty.call(roleLabels, role) ? roleLabels[role as CrmRole] : role;
}
