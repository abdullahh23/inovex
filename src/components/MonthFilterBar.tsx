import { Calendar } from 'lucide-react';
import type { Load } from '../types';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Extracts a normalized YYYY-MM key from pickupDate or deliveryDate (YYYY-MM-DD or MM/DD/YYYY). */
export function getLoadMonthKey(load: Pick<Load, 'pickupDate'> & { deliveryDate?: string }): string | null {
  for (const field of [load.pickupDate, load.deliveryDate]) {
    const raw = (field || '').trim();
    if (!raw) continue;
    // YYYY-MM-DD or YYYY/MM/DD
    const isoMatch = raw.match(/^(\d{4})[-/](\d{1,2})/);
    if (isoMatch) {
      return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}`;
    }
    // MM/DD/YYYY or MM-DD-YYYY
    const usMatch = raw.match(/^(\d{1,2})[-/]\d{1,2}[-/](\d{4})/);
    if (usMatch) {
      return `${usMatch[2]}-${usMatch[1].padStart(2, '0')}`;
    }
  }
  return null;
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-');
  const idx = Number(m) - 1;
  if (idx >= 0 && idx < 12 && y) {
    return `${MONTH_NAMES[idx]} ${y}`;
  }
  return monthKey;
}

export function getMonthOptions(loads: (Pick<Load, 'pickupDate'> & { deliveryDate?: string })[]): { key: string; label: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const l of loads) {
    const key = getLoadMonthKey(l);
    if (!key) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[0].localeCompare(a[0])) // Newest month first
    .map(([key, count]) => ({
      key,
      label: formatMonthLabel(key),
      count,
    }));
}

interface MonthFilterBarProps {
  loads: (Pick<Load, 'pickupDate'> & { deliveryDate?: string })[];
  selectedMonth: string; // 'all' or 'YYYY-MM'
  onSelectMonth: (monthKey: string) => void;
  className?: string;
}

export function MonthFilterBar({
  loads,
  selectedMonth,
  onSelectMonth,
  className = '',
}: MonthFilterBarProps) {
  const options = getMonthOptions(loads);
  if (options.length === 0) return null;

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-steel mr-1">
        <Calendar size={13} className="text-signal" />
        Month:
      </span>
      <button
        type="button"
        onClick={() => onSelectMonth('all')}
        className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
          selectedMonth === 'all'
            ? 'bg-signal text-white border-signal shadow-sm'
            : 'bg-white dark:bg-gray-900 text-ink dark:text-gray-200 border-gray-200 dark:border-gray-700 hover:border-signal/50'
        }`}
      >
        All ({loads.length})
      </button>
      {options.map(opt => (
        <button
          key={opt.key}
          type="button"
          onClick={() => onSelectMonth(opt.key)}
          className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
            selectedMonth === opt.key
              ? 'bg-signal text-white border-signal shadow-sm'
              : 'bg-white dark:bg-gray-900 text-ink dark:text-gray-200 border-gray-200 dark:border-gray-700 hover:border-signal/50'
          }`}
        >
          {opt.label} ({opt.count})
        </button>
      ))}
    </div>
  );
}
