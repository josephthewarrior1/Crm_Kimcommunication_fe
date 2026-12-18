import type {
  EventParticipantsImportResult,
  EventParticipantsImportValidationResponse,
  EventParticipantsImportValidationRow,
} from '../../../../lib/types';

export type PreviewTab = 'ALL' | 'ISSUES' | 'CONFLICT' | 'DUPLICATE' | 'NEW' | 'INCOMPLETE' | 'ADJUSTED';

function previewRow(row: EventParticipantsImportValidationRow) {
  const isIssue = row.status === 'error' || row.status === 'conflict';
  const existingContact = row.existingDatabaseId != null;
  const warnings = row.warnings || [];
  const missingFields = row.missingFields || [];
  const message = row.issues?.length ? Array.from(new Set(row.issues)).join(' ')
    : isIssue ? 'Identitas belum bisa dipastikan. Periksa kontak sebelum mengunggah ulang.'
    : row.status === 'duplicate' ? 'Peserta sudah terdaftar atau muncul lebih dari sekali.'
    : existingContact ? 'Menggunakan profil yang sudah ada.'
    : 'Profil baru.';
  return {
    rowNum: row.rowNumber,
    companyName: row.companyName || '-',
    firstName: row.firstName || '-',
    lastName: row.lastName || '-',
    jobTitle: row.jobTitle || '-',
    email: Array.from(new Set([row.companyEmail, row.personalEmail].filter(Boolean))).join(', ') || '-',
    mobilePhone: row.mobilePhone || '-',
    status: row.status,
    existingContact,
    message,
    warnings,
    missingFields,
    isIssue,
    incomplete: row.status === 'valid' && !existingContact && missingFields.length > 0,
    adjusted: row.status === 'valid' && !!row.ignoredInvalidValues,
  };
}

export function eventImportPreview(
  response: EventParticipantsImportValidationResponse,
  eventId: number,
  destination: 'company' | 'participant',
  tab: string
) {
  if (response?.destination !== destination || response.eventId !== eventId || response.tab !== tab) {
    throw new Error('Tujuan preview tidak sesuai. Muat ulang preview sebelum impor.');
  }
  if (!Array.isArray(response.rows) || !response.previewKey ||
      response.summary?.totalRows !== response.rows.length ||
      response.rows.some(row => !Number.isInteger(row.rowNumber) || row.rowNumber < 1 ||
        !['valid', 'duplicate', 'error', 'conflict'].includes(row.status)) ||
      new Set(response.rows.map(row => row.rowNumber)).size !== response.rows.length) {
    throw new Error('Hasil preview belum lengkap. Belum ada peserta yang ditambahkan. Coba Preview Excel lagi.');
  }
  if (!response.rows.length) throw new Error('Tidak ada baris peserta di lembar pertama Excel. Periksa file yang dipilih.');

  const rows = response.rows.map(previewRow);
  const newCount = rows.filter(row => row.status === 'valid').length;
  const issuesCount = rows.filter(row => row.isIssue).length;
  const duplicateCount = rows.length - newCount - issuesCount;
  if (newCount !== response.summary.validCount || issuesCount !== response.summary.errorCount ||
      duplicateCount !== response.summary.duplicateCount) {
    throw new Error('Jumlah baris tidak sesuai dengan hasil preview. Pilih ulang file sebelum impor.');
  }
  return {
    rows, newCount, issuesCount, duplicateCount, destination,
    previewKey: response.previewKey,
    eventId,
    totalRows: rows.length,
    conflictCount: rows.filter(row => row.status === 'conflict').length,
    incompleteCount: rows.filter(row => row.incomplete).length,
    adjustedCount: rows.filter(row => row.adjusted).length,
    skipCount: issuesCount + duplicateCount,
  };
}

export type ImportPreview = ReturnType<typeof eventImportPreview>;

// A truncated or stale response must not be reported as a successful save.
export function checkEventImportResult(preview: ImportPreview, result: EventParticipantsImportResult) {
  const skipped = new Map(preview.rows.filter(row => row.status !== 'valid').map(row => [row.rowNum, row.status]));
  if (result?.eventId !== preview.eventId || result.destination !== preview.destination ||
      result.totalRows !== preview.totalRows || result.addedParticipants !== preview.newCount ||
      result.skippedParticipants !== skipped.size || !Array.isArray(result.skippedRows) ||
      result.skippedRows.length !== skipped.size ||
      result.skippedRows.some(row => skipped.get(row.rowNumber) !== row.status || !skipped.delete(row.rowNumber))) {
    throw new Error('CRM belum mengonfirmasi hasil impor.');
  }
}
