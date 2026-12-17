import type { EventColumnConfig } from '../../../../lib/types';
export type { EventColumnConfig } from '../../../../lib/types';

export const ALL_EVENT_COLUMNS: { key: keyof EventColumnConfig; label: string }[] = [
  { key: 'companyName', label: 'Company Name' },
  { key: 'salutation', label: 'Salutation' },
  { key: 'firstName', label: 'First Name' },
  { key: 'lastName', label: 'Last Name' },
  { key: 'positionLevel', label: 'Position' },
  { key: 'jobTitle', label: 'Job Title' },
  { key: 'officePhone', label: 'Office Phone' },
  { key: 'mobilePhone', label: 'Mobile Phone' },
  { key: 'officeEmail', label: 'Office Email' },
  { key: 'personalEmail', label: 'Personal Email' },
  { key: 'industry', label: 'Industry' },
  { key: 'telemarketingLogs', label: 'Telemarketing Logs' },
  { key: 'remarks', label: 'Remarks' },
  { key: 'approvalStatus', label: 'Approval / Status' },
  { key: 'pic', label: 'PIC' },
  { key: 'notes', label: 'Notes' },
];

export const DEFAULT_COLUMN_CONFIG: EventColumnConfig = {
  companyName: true,
  salutation: true,
  firstName: true,
  lastName: true,
  positionLevel: true,
  jobTitle: true,
  officePhone: true,
  mobilePhone: true,
  officeEmail: true,
  personalEmail: true,
  industry: true,
  telemarketingLogs: true,
  remarks: true,
  approvalStatus: true,
  pic: true,
  notes: true,
};
