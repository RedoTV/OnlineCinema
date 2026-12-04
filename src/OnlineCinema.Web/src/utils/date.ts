import { format } from 'date-fns';
import { ru } from 'date-fns/locale';

export function formatRuDate(value: string | Date, pattern = 'd MMMM yyyy'): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '';
  return format(date, pattern, { locale: ru });
}
