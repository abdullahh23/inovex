import { useState, useCallback, useEffect } from 'react';
import type { CompanySettings, CarrierSettings, SavedCarrier, Dispatcher } from '../types';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';

const defaultCompany: CompanySettings = {
  companyName: '',
  companyAddress: '',
  companyPhone: '',
  companyEmail: '',
  paymentInstructions: '',
  zelle: '',
  payoneer: '',
  bankInformation: '',
  cashApp: '',
  accountHolderName: '',
  dispatchPercentage: 10,
  templateId: 'classic',
  companyLogo: '',
  companyHeaderText: '',
};

const defaultCarrier: CarrierSettings = {
  carrierName: '',
  carrierAddress: '',
  mcNumber: '',
  carrierPhone: '',
  dispatchPercentage: 10,
};

function dispatchersStorageKey(userId: string) {
  return `ltc_saved_dispatchers_${userId}`;
}

function readLocalDispatchers(userId: string): Dispatcher[] {
  try {
    const raw = localStorage.getItem(dispatchersStorageKey(userId));
    return raw ? (JSON.parse(raw) as Dispatcher[]) : [];
  } catch {
    return [];
  }
}

function writeLocalDispatchers(userId: string, list: Dispatcher[]) {
  try {
    localStorage.setItem(dispatchersStorageKey(userId), JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

function isMissingColumnError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return err.code === '42703' || err.code === 'PGRST204' || msg.includes('saved_dispatchers') || msg.includes('column');
}

function migrateLegacyCarriers(
  carriers: SavedCarrier[],
  activeCarrier: CarrierSettings,
  comp: CompanySettings
): SavedCarrier[] {
  const defaultPct = comp.dispatchPercentage ?? 10;
  const normalized = carriers.map(c => ({
    ...c,
    dispatchPercentage: c.dispatchPercentage ?? defaultPct,
  }));
  if (normalized.length === 0 && activeCarrier.carrierName?.trim()) {
    normalized.push({
      id: crypto.randomUUID(),
      carrierName: activeCarrier.carrierName.trim(),
      carrierAddress: activeCarrier.carrierAddress || '',
      mcNumber: activeCarrier.mcNumber || '',
      carrierPhone: activeCarrier.carrierPhone || '',
      dispatchPercentage: activeCarrier.dispatchPercentage ?? defaultPct,
    });
  }
  return normalized;
}

export function useSettings() {
  const { user, profile } = useAuth();
  const targetUserId = profile?.role === 'dispatcher' && profile.owner_user_id ? profile.owner_user_id : user?.id;
  const isDispatcherUser = profile?.role === 'dispatcher';
  const [company, setCompanyState] = useState<CompanySettings>(defaultCompany);
  const [carrier, setCarrierState] = useState<CarrierSettings>(defaultCarrier);
  const [savedCarriers, setSavedCarriers] = useState<SavedCarrier[]>([]);
  const [savedDispatchers, setSavedDispatchers] = useState<Dispatcher[]>([]);
  const [hasDispatcherColumn, setHasDispatcherColumn] = useState(true);
  const [loading, setLoading] = useState(true);

  const fetchSettings = useCallback(async () => {
    if (!targetUserId) {
      setCompanyState(defaultCompany);
      setCarrierState(defaultCarrier);
      setSavedCarriers([]);
      setSavedDispatchers([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const { data, error } = await supabase
      .from('user_settings')
      .select('company, carrier, saved_carriers, saved_dispatchers')
      .eq('user_id', targetUserId)
      .single();

    if (error && isMissingColumnError(error)) {
      setHasDispatcherColumn(false);
      const { data: fallback } = await supabase
        .from('user_settings')
        .select('company, carrier, saved_carriers')
        .eq('user_id', targetUserId)
        .single();
      if (fallback) {
        const comp = { ...defaultCompany, ...(fallback.company as CompanySettings) };
        const carr = { ...defaultCarrier, ...(fallback.carrier as CarrierSettings) };
        const rawCarriers = (fallback as { saved_carriers?: SavedCarrier[] }).saved_carriers ?? [];
        const migratedCarriers = migrateLegacyCarriers(rawCarriers, carr, comp);
        setCompanyState(comp);
        setCarrierState({ ...carr, dispatchPercentage: carr.dispatchPercentage ?? comp.dispatchPercentage ?? 10 });
        setSavedCarriers(migratedCarriers);
      }
      setSavedDispatchers(readLocalDispatchers(targetUserId));
    } else if (data) {
      setHasDispatcherColumn(true);
      const comp = { ...defaultCompany, ...(data.company as CompanySettings) };
      const carr = { ...defaultCarrier, ...(data.carrier as CarrierSettings) };
      const rawCarriers = (data as { saved_carriers?: SavedCarrier[] }).saved_carriers ?? [];
      const migratedCarriers = migrateLegacyCarriers(rawCarriers, carr, comp);
      setCompanyState(comp);
      setCarrierState({ ...carr, dispatchPercentage: carr.dispatchPercentage ?? comp.dispatchPercentage ?? 10 });
      setSavedCarriers(migratedCarriers);
      const dbDispatchers = (data as { saved_dispatchers?: Dispatcher[] }).saved_dispatchers;
      if (Array.isArray(dbDispatchers) && dbDispatchers.length > 0) {
        setSavedDispatchers(dbDispatchers);
        writeLocalDispatchers(targetUserId, dbDispatchers);
      } else {
        setSavedDispatchers(dbDispatchers ?? readLocalDispatchers(targetUserId));
      }
    } else {
      setSavedDispatchers(readLocalDispatchers(targetUserId));
    }
    setLoading(false);
  }, [targetUserId]);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  // Auto-sync owner changes (drivers, payType, commission %) for logged-in dispatchers
  useEffect(() => {
    if (!isDispatcherUser) return;
    const onFocus = () => { fetchSettings(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [isDispatcherUser, fetchSettings]);

  const persist = useCallback(
    async (
      comp: CompanySettings,
      carr: CarrierSettings,
      carriers?: SavedCarrier[],
      dispatchers?: Dispatcher[]
    ) => {
      if (!user || isDispatcherUser) return;
      const nextDispatchers = dispatchers ?? savedDispatchers;
      writeLocalDispatchers(user.id, nextDispatchers);

      const basePayload = {
        user_id: user.id,
        company: comp,
        carrier: carr,
        saved_carriers: carriers ?? savedCarriers,
        updated_at: new Date().toISOString(),
      };

      if (!hasDispatcherColumn) {
        await supabase.from('user_settings').upsert(basePayload);
        return;
      }

      const { error } = await supabase.from('user_settings').upsert({
        ...basePayload,
        saved_dispatchers: nextDispatchers,
      });

      if (error && isMissingColumnError(error)) {
        setHasDispatcherColumn(false);
        await supabase.from('user_settings').upsert(basePayload);
      }
    },
    [user, savedCarriers, savedDispatchers, hasDispatcherColumn]
  );

  const saveCompany = useCallback(async (settings: CompanySettings) => {
    setCompanyState(settings);
    await persist(settings, carrier);
  }, [carrier, persist]);

  const saveCarrier = useCallback(async (settings: CarrierSettings) => {
    setCarrierState(settings);
    await persist(company, settings);
  }, [company, persist]);

  const saveAll = useCallback(async (comp: CompanySettings, carr: CarrierSettings) => {
    setCompanyState(comp);
    setCarrierState(carr);
    await persist(comp, carr);
  }, [persist]);

  const addSavedCarrier = useCallback(async (carr: Omit<SavedCarrier, 'id'>) => {
    const newCarrier: SavedCarrier = {
      id: crypto.randomUUID(),
      ...carr,
    };
    const updated = [...savedCarriers, newCarrier];
    setSavedCarriers(updated);
    await persist(company, carrier, updated);
    return newCarrier;
  }, [company, carrier, savedCarriers, persist]);

  const updateSavedCarrier = useCallback(async (id: string, updates: Omit<SavedCarrier, 'id'>) => {
    const updated = savedCarriers.map(c => (c.id === id ? { ...c, ...updates } : c));
    setSavedCarriers(updated);
    const oldTarget = savedCarriers.find(c => c.id === id);
    const isCurrentlyActive =
      oldTarget &&
      carrier.carrierName === oldTarget.carrierName &&
      (carrier.mcNumber || '') === (oldTarget.mcNumber || '');
    const nextCarrier = isCurrentlyActive
      ? {
          carrierName: updates.carrierName,
          carrierAddress: updates.carrierAddress,
          mcNumber: updates.mcNumber,
          carrierPhone: updates.carrierPhone,
          dispatchPercentage: updates.dispatchPercentage ?? company.dispatchPercentage ?? 10,
        }
      : carrier;
    if (isCurrentlyActive) setCarrierState(nextCarrier);
    await persist(company, nextCarrier, updated);
  }, [company, carrier, savedCarriers, persist]);

  const removeSavedCarrier = useCallback(async (id: string) => {
    const updated = savedCarriers.filter(c => c.id !== id);
    setSavedCarriers(updated);
    await persist(company, carrier, updated);
  }, [company, carrier, savedCarriers, persist]);

  const loadSavedCarrier = useCallback(async (id: string) => {
    const found = savedCarriers.find(c => c.id === id);
    if (found) {
      const carrierData: CarrierSettings = {
        carrierName: found.carrierName,
        carrierAddress: found.carrierAddress,
        mcNumber: found.mcNumber,
        carrierPhone: found.carrierPhone,
        dispatchPercentage: found.dispatchPercentage ?? company.dispatchPercentage ?? 10,
      };
      setCarrierState(carrierData);
      await persist(company, carrierData);
    }
  }, [savedCarriers, company, persist]);

  const addDispatcher = useCallback(async (disp: Omit<Dispatcher, 'id'>) => {
    const newDisp: Dispatcher = {
      id: crypto.randomUUID(),
      ...disp,
    };
    const updated = [...savedDispatchers, newDisp];
    setSavedDispatchers(updated);
    await persist(company, carrier, savedCarriers, updated);
    return newDisp;
  }, [company, carrier, savedCarriers, savedDispatchers, persist]);

  const updateDispatcher = useCallback(async (id: string, updates: Partial<Omit<Dispatcher, 'id'>>) => {
    const updated = savedDispatchers.map(d => (d.id === id ? { ...d, ...updates } : d));
    setSavedDispatchers(updated);
    await persist(company, carrier, savedCarriers, updated);
  }, [company, carrier, savedCarriers, savedDispatchers, persist]);

  const removeDispatcher = useCallback(async (id: string) => {
    const updated = savedDispatchers.filter(d => d.id !== id);
    setSavedDispatchers(updated);
    await persist(company, carrier, savedCarriers, updated);
  }, [company, carrier, savedCarriers, savedDispatchers, persist]);

  return {
    company,
    carrier,
    savedCarriers,
    savedDispatchers,
    loading,
    saveCompany,
    saveCarrier,
    saveAll,
    addSavedCarrier,
    updateSavedCarrier,
    removeSavedCarrier,
    loadSavedCarrier,
    addDispatcher,
    updateDispatcher,
    removeDispatcher,
  };
}
