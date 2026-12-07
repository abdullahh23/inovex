import { useState, useCallback, useEffect } from 'react';
import type { Load } from '../types';
import { supabase } from '../lib/supabase';
import { rowToLoad, loadToRow, loadToBaseRow } from '../lib/db-mappers';
import { useAuth } from '../contexts/AuthContext';

type LoadAssignmentMeta = Pick<
  Load,
  | 'driverId'
  | 'driverName'
  | 'dispatcherId'
  | 'dispatcherName'
  | 'dispatcherCommissionPct'
  | 'companyDispatchPct'
  | 'invoiceId'
  | 'sortOrder'
  | 'savedToRecord'
  | 'dispatcherPaid'
>;

function loadMetaStorageKey(userId: string) {
  return `ltc_load_meta_${userId}`;
}

function readLocalLoadMeta(userId: string): Record<string, LoadAssignmentMeta> {
  try {
    const raw = localStorage.getItem(loadMetaStorageKey(userId));
    return raw ? (JSON.parse(raw) as Record<string, LoadAssignmentMeta>) : {};
  } catch {
    return {};
  }
}

function writeLocalLoadMeta(userId: string, id: string, meta: LoadAssignmentMeta) {
  try {
    const all = readLocalLoadMeta(userId);
    all[id] = { ...(all[id] || {}), ...meta };
    localStorage.setItem(loadMetaStorageKey(userId), JSON.stringify(all));
  } catch {
    // Ignore storage errors
  }
}

function removeLocalLoadMeta(userId: string, id: string) {
  try {
    const all = readLocalLoadMeta(userId);
    delete all[id];
    localStorage.setItem(loadMetaStorageKey(userId), JSON.stringify(all));
  } catch {
    // Ignore
  }
}

function mergeMeta(load: Load, metaMap: Record<string, LoadAssignmentMeta>): Load {
  const local = metaMap[load.id];
  if (!local) return load;
  return {
    ...load,
    driverId: load.driverId ?? local.driverId,
    driverName: load.driverName ?? local.driverName,
    dispatcherId: load.dispatcherId ?? local.dispatcherId,
    dispatcherName: load.dispatcherName ?? local.dispatcherName,
    dispatcherCommissionPct: load.dispatcherCommissionPct ?? local.dispatcherCommissionPct,
    companyDispatchPct: load.companyDispatchPct ?? local.companyDispatchPct,
    invoiceId: load.invoiceId !== undefined ? load.invoiceId : local.invoiceId,
    sortOrder: load.sortOrder !== undefined ? load.sortOrder : local.sortOrder,
    savedToRecord: load.savedToRecord !== undefined ? load.savedToRecord : local.savedToRecord,
    dispatcherPaid: load.dispatcherPaid !== undefined ? load.dispatcherPaid : local.dispatcherPaid,
  };
}

function isMissingColumnError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return err.code === '42703' || err.code === 'PGRST204' || msg.includes('column') || msg.includes('schema cache');
}

function sortOpenLoads(list: Load[]): Load[] {
  return [...list].sort((a, b) => {
    const sa = a.sortOrder ?? Number.MAX_SAFE_INTEGER;
    const sb = b.sortOrder ?? Number.MAX_SAFE_INTEGER;
    if (sa !== sb) return sa - sb;
    return 0;
  });
}

export function useLoads() {
  const { user, profile, refreshProfile } = useAuth();
  const isDispatcherUser = profile?.role === 'dispatcher' && Boolean(profile.owner_user_id);
  const targetUserId = isDispatcherUser ? profile!.owner_user_id! : user?.id;
  const scopedDispatcherId = isDispatcherUser ? (profile?.dispatcher_id ?? null) : null;
  const [loads, setLoads] = useState<Load[]>([]);
  const [allLoads, setAllLoads] = useState<Load[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchLoads = useCallback(async () => {
    if (!targetUserId) {
      setLoads([]);
      setAllLoads([]);
      setLoading(false);
      return;
    }
    setLoading(true);

    const metaMap = readLocalLoadMeta(targetUserId);

    let query = supabase
      .from('loads')
      .select('*')
      .eq('user_id', targetUserId);
    if (scopedDispatcherId) {
      query = query.eq('dispatcher_id', scopedDispatcherId);
    }
    const { data: fullData, error: fullError } = await query.order('created_at', { ascending: true });

    if (!fullError && fullData) {
      const mappedAll = fullData.map(r => mergeMeta(rowToLoad(r), metaMap));
      // Most recent first for Dispatcher Record
      setAllLoads([...mappedAll].reverse());
      // Open (uninvoiced) loads in arranged order for Weekly Loads, Drivers & Invoice generation
      const openLoads = sortOpenLoads(mappedAll.filter(l => !l.invoiceId));
      setLoads(openLoads);
    }
    setLoading(false);
  }, [targetUserId, scopedDispatcherId]);

  useEffect(() => {
    fetchLoads();
  }, [fetchLoads]);

  useEffect(() => {
    if (!isDispatcherUser) return;
    const onFocus = () => { fetchLoads(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [isDispatcherUser, fetchLoads]);

  const addLoad = useCallback(async (load: Load, source: 'extract' | 'manual' = 'extract') => {
    if (!user || !targetUserId) throw new Error('You must be signed in to add loads.');
    const maxOrder = loads.reduce((m, l) => Math.max(m, l.sortOrder ?? 0), 0);
    const rawOrder = load.sortOrder ?? (maxOrder + 1);
    const nextSortOrder = Number.isFinite(rawOrder)
      ? Math.min(2_147_483_647, Math.max(0, Math.trunc(rawOrder)))
      : maxOrder + 1;
    const loadWithOrder: Load = {
      ...load,
      ...(scopedDispatcherId ? { dispatcherId: scopedDispatcherId } : {}),
      sortOrder: nextSortOrder,
      invoiceId: null,
    };
    const fullRow = loadToRow(loadWithOrder, targetUserId, source);
    let { data, error } = await supabase.from('loads').insert(fullRow).select().single();

    if (error && isMissingColumnError(error)) {
      const baseRow = loadToBaseRow(loadWithOrder, targetUserId, source);
      const retry = await supabase.from('loads').insert(baseRow).select().single();
      data = retry.data;
      error = retry.error;
    }

    if (error || !data) {
      console.error('[Loads] Failed to save load:', error);
      throw new Error(error?.message ?? 'Failed to save load');
    }

    const meta: LoadAssignmentMeta = {
      driverId: loadWithOrder.driverId,
      driverName: loadWithOrder.driverName,
      dispatcherId: loadWithOrder.dispatcherId,
      dispatcherName: loadWithOrder.dispatcherName,
      dispatcherCommissionPct: loadWithOrder.dispatcherCommissionPct,
      companyDispatchPct: loadWithOrder.companyDispatchPct,
      invoiceId: null,
      sortOrder: nextSortOrder,
      savedToRecord: load.savedToRecord ?? false,
      dispatcherPaid: load.dispatcherPaid ?? false,
    };
    writeLocalLoadMeta(user.id, data.id, meta);

    const saved = mergeMeta(rowToLoad(data), { [data.id]: meta });

    setLoads(prev => sortOpenLoads([...prev, saved]));
    setAllLoads(prev => [saved, ...prev]);

    // Increment counter atomically
    try {
      const counterField = source === 'manual' ? 'manual_loads_used' : 'file_uploads_used';
      await supabase.rpc('increment_profile_counter', {
        p_user_id: user.id,
        p_field: counterField,
      }).throwOnError();
      await refreshProfile();
    } catch {
      // Non-fatal
    }

    return saved;
  }, [user, targetUserId, scopedDispatcherId, loads, refreshProfile]);

  const removeLoad = useCallback(async (id: string) => {
    if (!targetUserId) return;
    const { error } = await supabase.from('loads').delete().eq('id', id).eq('user_id', targetUserId);
    if (error) throw new Error(error.message);
    removeLocalLoadMeta(targetUserId, id);
    setLoads(prev => prev.filter(l => l.id !== id));
    setAllLoads(prev => prev.filter(l => l.id !== id));
  }, [targetUserId]);

  const updateLoad = useCallback(async (id: string, updates: Partial<Load>) => {
    if (!user) return;
    const basePatch: Record<string, unknown> = {};
    if (updates.loadNumber !== undefined) basePatch.load_number = updates.loadNumber;
    if (updates.brokerName !== undefined) basePatch.broker_name = updates.brokerName;
    if (updates.pickupDate !== undefined) basePatch.pickup_date = updates.pickupDate;
    if (updates.grossAmount !== undefined) basePatch.gross_amount = updates.grossAmount;
    if (updates.originCity !== undefined) basePatch.origin_city = updates.originCity;
    if (updates.originState !== undefined) basePatch.origin_state = updates.originState;
    if (updates.destinationCity !== undefined) basePatch.destination_city = updates.destinationCity;
    if (updates.destinationState !== undefined) basePatch.destination_state = updates.destinationState;

    const fullPatch: Record<string, unknown> = { ...basePatch };
    if ('driverId' in updates) fullPatch.driver_id = updates.driverId ?? null;
    if ('driverName' in updates) fullPatch.driver_name = updates.driverName ?? null;
    if ('dispatcherId' in updates) fullPatch.dispatcher_id = updates.dispatcherId ?? null;
    if ('dispatcherName' in updates) fullPatch.dispatcher_name = updates.dispatcherName ?? null;
    if ('dispatcherCommissionPct' in updates) fullPatch.dispatcher_commission_pct = updates.dispatcherCommissionPct ?? null;
    if ('companyDispatchPct' in updates) fullPatch.company_dispatch_pct = updates.companyDispatchPct ?? null;
    if ('invoiceId' in updates) fullPatch.invoice_id = updates.invoiceId ?? null;
    if ('sortOrder' in updates) fullPatch.sort_order = updates.sortOrder ?? null;
    if ('savedToRecord' in updates) fullPatch.saved_to_record = updates.savedToRecord ?? false;
    if ('dispatcherPaid' in updates) fullPatch.dispatcher_paid = updates.dispatcherPaid ?? false;

    let updatedRow: Record<string, unknown> | null = null;
    if (Object.keys(fullPatch).length > 0 && targetUserId) {
      let { data, error } = await supabase
        .from('loads')
        .update(fullPatch)
        .eq('id', id)
        .eq('user_id', targetUserId)
        .select()
        .single();

      if (error && isMissingColumnError(error)) {
        if (Object.keys(basePatch).length > 0) {
          const retry = await supabase
            .from('loads')
            .update(basePatch)
            .eq('id', id)
            .eq('user_id', targetUserId)
            .select()
            .single();
          if (retry.error) throw new Error(retry.error.message);
          updatedRow = retry.data;
        }
      } else if (error) {
        throw new Error(error.message);
      } else {
        updatedRow = data;
      }
    }

    const metaUpdate: LoadAssignmentMeta = {};
    if ('driverId' in updates) metaUpdate.driverId = updates.driverId;
    if ('driverName' in updates) metaUpdate.driverName = updates.driverName;
    if ('dispatcherId' in updates) metaUpdate.dispatcherId = updates.dispatcherId;
    if ('dispatcherName' in updates) metaUpdate.dispatcherName = updates.dispatcherName;
    if ('dispatcherCommissionPct' in updates) metaUpdate.dispatcherCommissionPct = updates.dispatcherCommissionPct;
    if ('companyDispatchPct' in updates) metaUpdate.companyDispatchPct = updates.companyDispatchPct;
    if ('invoiceId' in updates) metaUpdate.invoiceId = updates.invoiceId;
    if ('sortOrder' in updates) metaUpdate.sortOrder = updates.sortOrder;
    if ('savedToRecord' in updates) metaUpdate.savedToRecord = updates.savedToRecord;
    if ('dispatcherPaid' in updates) metaUpdate.dispatcherPaid = updates.dispatcherPaid;

    if (Object.keys(metaUpdate).length > 0 && targetUserId) {
      writeLocalLoadMeta(targetUserId, id, metaUpdate);
    }

    const applyUpdate = (l: Load): Load => {
      if (l.id !== id) return l;
      const base = updatedRow ? rowToLoad(updatedRow as never) : l;
      return { ...base, ...updates };
    };

    setAllLoads(prev => prev.map(applyUpdate));
    setLoads(prev => {
      const next = prev.map(applyUpdate).filter(l => !l.invoiceId);
      // If an uninvoiced load was updated (e.g. unlinked from deleted invoice), ensure it's in open loads
      if ('invoiceId' in updates && !updates.invoiceId && !prev.some(l => l.id === id)) {
        const found = allLoads.find(l => l.id === id);
        if (found) next.push({ ...found, ...updates });
      }
      return sortOpenLoads(next);
    });
  }, [user, targetUserId, allLoads]);

  const reorderLoads = useCallback(async (orderedIds: string[]) => {
    if (!user || orderedIds.length === 0) return;

    // Optimistic local reorder
    const orderMap = new Map<string, number>();
    orderedIds.forEach((id, idx) => orderMap.set(id, idx + 1));

    setLoads(prev =>
      sortOpenLoads(prev.map(l => (orderMap.has(l.id) ? { ...l, sortOrder: orderMap.get(l.id) } : l)))
    );
    setAllLoads(prev =>
      prev.map(l => (orderMap.has(l.id) ? { ...l, sortOrder: orderMap.get(l.id) } : l))
    );

    for (const [id, order] of orderMap.entries()) {
      writeLocalLoadMeta(user.id, id, { sortOrder: order });
      const { error } = await supabase
        .from('loads')
        .update({ sort_order: order })
        .eq('id', id)
        .eq('user_id', user.id);
      if (error && isMissingColumnError(error)) break;
    }
  }, [user]);

  const markLoadsInvoiced = useCallback(async (loadIds: string[], invoiceId: string) => {
    if (!user || loadIds.length === 0) return;
    const idSet = new Set(loadIds);

    for (const id of loadIds) {
      writeLocalLoadMeta(user.id, id, { invoiceId });
    }

    setLoads(prev => prev.filter(l => !idSet.has(l.id)));
    setAllLoads(prev => prev.map(l => (idSet.has(l.id) ? { ...l, invoiceId } : l)));

    await supabase
      .from('loads')
      .update({ invoice_id: invoiceId })
      .eq('user_id', user.id)
      .in('id', loadIds);
  }, [user]);

  const unmarkInvoiceLoads = useCallback(async (invoiceId: string) => {
    if (!user || !invoiceId) return;

    // Clear invoiceId in local meta for any loads linked to this invoice
    const metaAll = readLocalLoadMeta(user.id);
    const affectedIds: string[] = [];
    for (const [id, m] of Object.entries(metaAll)) {
      if (m.invoiceId === invoiceId) {
        affectedIds.push(id);
        writeLocalLoadMeta(user.id, id, { invoiceId: null });
      }
    }

    await supabase
      .from('loads')
      .update({ invoice_id: null })
      .eq('user_id', user.id)
      .eq('invoice_id', invoiceId);

    // Refresh loads so reopened loads appear immediately in open list
    if (affectedIds.length > 0 || true) {
      await fetchLoads();
    }
  }, [user, fetchLoads]);

  const clearLoads = useCallback(async () => {
    if (!user) return;
    const queueIds = loads.filter(l => !l.savedToRecord).map(l => l.id);
    if (queueIds.length > 0) {
      const { error } = await supabase
        .from('loads')
        .delete()
        .eq('user_id', user.id)
        .in('id', queueIds);
      if (error) throw new Error(error.message);
      for (const id of queueIds) removeLocalLoadMeta(user.id, id);
      const idSet = new Set(queueIds);
      setAllLoads(prev => prev.filter(l => !idSet.has(l.id)));
      setLoads(prev => prev.filter(l => !idSet.has(l.id)));
    }
  }, [user, loads]);

  return {
    loads,
    allLoads,
    loading,
    addLoad,
    removeLoad,
    updateLoad,
    reorderLoads,
    markLoadsInvoiced,
    unmarkInvoiceLoads,
    clearLoads,
    refreshLoads: fetchLoads,
  };
}
