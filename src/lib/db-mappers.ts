import type { Load } from '../types';

type LoadRow = {
  id: string;
  user_id: string;
  load_number: string;
  broker_name: string;
  pickup_date: string;
  gross_amount: number;
  origin_city: string;
  origin_state: string;
  destination_city: string;
  destination_state: string;
  source: string;
  driver_id?: string | null;
  driver_name?: string | null;
  dispatcher_id?: string | null;
  dispatcher_name?: string | null;
  dispatcher_commission_pct?: number | null;
  company_dispatch_pct?: number | null;
  invoice_id?: string | null;
  sort_order?: number | null;
  saved_to_record?: boolean | null;
  dispatcher_paid?: boolean | null;
  created_at?: string | null;
};

export function rowToLoad(row: LoadRow): Load {
  return {
    id: row.id,
    loadNumber: row.load_number,
    brokerName: row.broker_name,
    pickupDate: row.pickup_date,
    grossAmount: Number(row.gross_amount),
    originCity: row.origin_city,
    originState: row.origin_state,
    destinationCity: row.destination_city,
    destinationState: row.destination_state,
    source: row.source as 'extract' | 'manual',
    ...(row.created_at ? { createdAt: row.created_at } : {}),
    ...(row.driver_id ? { driverId: row.driver_id } : {}),
    ...(row.driver_name ? { driverName: row.driver_name } : {}),
    ...(row.dispatcher_id ? { dispatcherId: row.dispatcher_id } : {}),
    ...(row.dispatcher_name ? { dispatcherName: row.dispatcher_name } : {}),
    ...(row.dispatcher_commission_pct !== null && row.dispatcher_commission_pct !== undefined
      ? { dispatcherCommissionPct: Number(row.dispatcher_commission_pct) }
      : {}),
    ...(row.company_dispatch_pct !== null && row.company_dispatch_pct !== undefined
      ? { companyDispatchPct: Number(row.company_dispatch_pct) }
      : {}),
    ...(row.invoice_id !== undefined ? { invoiceId: row.invoice_id } : {}),
    ...(row.sort_order !== null && row.sort_order !== undefined ? { sortOrder: Number(row.sort_order) } : {}),
    ...(row.saved_to_record !== null && row.saved_to_record !== undefined ? { savedToRecord: Boolean(row.saved_to_record) } : {}),
    ...(row.dispatcher_paid !== null && row.dispatcher_paid !== undefined ? { dispatcherPaid: Boolean(row.dispatcher_paid) } : {}),
  };
}

export function loadToBaseRow(load: Load, userId: string, source: 'extract' | 'manual' = 'extract') {
  return {
    user_id: userId,
    load_number: load.loadNumber,
    broker_name: load.brokerName,
    pickup_date: load.pickupDate,
    gross_amount: load.grossAmount,
    origin_city: load.originCity,
    origin_state: load.originState,
    destination_city: load.destinationCity,
    destination_state: load.destinationState,
    source,
  };
}

export function loadToRow(load: Load, userId: string, source: 'extract' | 'manual' = 'extract') {
  return {
    ...loadToBaseRow(load, userId, source),
    driver_id: load.driverId ?? null,
    driver_name: load.driverName ?? null,
    dispatcher_id: load.dispatcherId ?? null,
    dispatcher_name: load.dispatcherName ?? null,
    dispatcher_commission_pct: load.dispatcherCommissionPct ?? null,
    company_dispatch_pct: load.companyDispatchPct ?? null,
    invoice_id: load.invoiceId ?? null,
    sort_order: load.sortOrder ?? null,
    saved_to_record: load.savedToRecord ?? false,
    dispatcher_paid: load.dispatcherPaid ?? false,
  };
}
