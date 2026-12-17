export function formatActivityTime(value?: string) {
  if (!value) return '-';
  const iso = value.trim().replace(' ', 'T');
  // Older WIB servers returned a local time without its offset.
  const date = new Date(/Z$|[+-]\d{2}:?\d{2}$/i.test(iso) ? iso : iso + '+07:00');
  return Number.isNaN(date.getTime()) ? value : `${date.toLocaleString('id-ID', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta',
  })} WIB`;
}
