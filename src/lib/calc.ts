import type { Load, SavedCarrier } from '../types';

export function calcTotals(loads: Load[], dispatchPercentage: number) {
  const totalGrossRevenue = loads.reduce((sum, l) => sum + (l.grossAmount || 0), 0);
  const dispatchFee = totalGrossRevenue * (dispatchPercentage / 100);
  return { totalGrossRevenue, dispatchFee };
}

/**
 * Calculate company dispatch fee and the dispatcher's commission cut for a load.
 * Example: $1,000 gross * 10% company fee = $100; 20% dispatcher cut = $20.
 */
export function calcDispatcherCommission(
  grossAmount: number,
  companyDispatchPct: number,
  dispatcherCommissionPct: number
) {
  const safeGross = Math.max(0, Number(grossAmount) || 0);
  const safeCompanyPct = Math.max(0, Number(companyDispatchPct) || 0);
  const safeDispatcherPct = Math.max(0, Number(dispatcherCommissionPct) || 0);
  const companyFee = +(safeGross * (safeCompanyPct / 100)).toFixed(2);
  const dispatcherPay = +(companyFee * (safeDispatcherPct / 100)).toFixed(2);
  return { companyFee, dispatcherPay };
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
  }).format(amount);
}

export function formatDate(dateStr: string): string {
  if (!dateStr) return '';
  try {
    const [y, m, d] = dateStr.split('-');
    return `${m}/${d}/${y}`;
  } catch {
    return dateStr;
  }
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Formats a YYYY-MM-DD or ISO timestamp as "MM/DD/YYYY (Day)". */
export function formatDateWithDay(dateStr?: string): string {
  if (!dateStr) return '';
  const trimmed = dateStr.trim();
  const isoDateMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoDateMatch) {
    const [, y, m, d] = isoDateMatch;
    const dt = new Date(Number(y), Number(m) - 1, Number(d));
    const day = Number.isNaN(dt.getTime()) ? '' : WEEKDAYS[dt.getDay()];
    return day ? `${m}/${d}/${y} (${day})` : `${m}/${d}/${y}`;
  }
  const dt = new Date(trimmed);
  if (!Number.isNaN(dt.getTime())) {
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    const y = dt.getFullYear();
    return `${m}/${d}/${y} (${WEEKDAYS[dt.getDay()]})`;
  }
  return trimmed;
}

export function generateId(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function generateInvoiceNumber(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(Math.random() * 900 + 100);
  return `INV-${y}${m}${d}-${rand}`;
}

export function getCurrentWeekLabel(): string {
  const now = new Date();
  const start = new Date(now);
  start.setDate(now.getDate() - now.getDay());
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const fmt = (d: Date) =>
    `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}/${d.getFullYear()}`;
  return `Week of ${fmt(start)} – ${fmt(end)}`;
}

/** Display label combining Carrier Company Name + individual Driver Name (if set). */
export function formatCarrierDriverLabel(
  driver: Pick<SavedCarrier, 'carrierName' | 'driverName'>
): string {
  const comp = (driver.carrierName || '').trim();
  const person = (driver.driverName || '').trim();
  return person ? `${comp} — ${person}` : comp;
}

/** Matches a load strictly to a specific SavedCarrier/driver without mixing same-company drivers. */
export function doesLoadMatchDriver(
  load: Pick<Load, 'driverId' | 'driverName'>,
  driver: Pick<SavedCarrier, 'id' | 'carrierName' | 'driverName'>,
  allDrivers: Pick<SavedCarrier, 'id' | 'carrierName'>[] = []
): boolean {
  if (load.driverId) {
    return load.driverId === driver.id;
  }
  const label = formatCarrierDriverLabel(driver);
  if (load.driverName && load.driverName === label) return true;
  if (load.driverName && load.driverName === driver.carrierName) {
    const sameCompanyCount = allDrivers.filter(d => d.carrierName === driver.carrierName).length;
    return sameCompanyCount <= 1 || !driver.driverName;
  }
  return false;
}
