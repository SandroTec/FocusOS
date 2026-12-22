/** Formats a minute total for display without changing stored precision. */
export function formatMinutes(minutes: number, style: 'hours' | 'compact' = 'hours'): string {
  if (minutes > 0 && minutes < 1) return style === 'hours' ? '<1m' : '<1 min';
  const total = Math.max(0, Math.round(minutes));
  if (style === 'compact' && total < 60) return `${total} min`;
  return `${Math.floor(total / 60)}h ${total % 60}m`;
}
