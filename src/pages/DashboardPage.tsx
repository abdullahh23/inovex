import { useState, useEffect, useCallback, useMemo } from 'react';
import { CheckCircle, Plus, AlertTriangle, Shield, Clock, Truck, UserCheck, Save, FileText, ArrowRight, BookmarkCheck } from 'lucide-react';
import { motion } from 'framer-motion';
import { Link, useNavigate } from 'react-router-dom';
import { UploadZone } from '../components/UploadZone';
import { LoadTable } from '../components/LoadTable';
import { TotalsBar } from '../components/TotalsBar';
import { ManualLoadModal } from '../components/loads/ManualLoadModal';
import { MotivationalSlider } from '../components/MotivationalSlider';
import { ConfirmModal } from '../components/ConfirmModal';
import { MonthFilterBar, getLoadMonthKey } from '../components/MonthFilterBar';
import type { Load, CompanySettings, CarrierSettings, SavedCarrier, Dispatcher } from '../types';
import type { Profile } from '../lib/supabase';
import { calcTotals, formatCarrierDriverLabel } from '../lib/calc';
import { fetchUserInvoices } from '../lib/invoices';

interface DashboardPageProps {
  loads: Load[];
  company: CompanySettings;
  carrier: CarrierSettings;
  savedCarriers: SavedCarrier[];
  savedDispatchers: Dispatcher[];
  profile: Profile | null;
  canUploadFile: boolean;
  canAddManual: boolean;
  onSelectDriver: (id: string) => void | Promise<void>;
  onLoadExtracted: (load: Load) => Promise<Load | undefined> | void;
  onManualLoad: (load: Omit<Load, 'id'>) => Promise<Load | undefined> | void;
  onRemoveLoad: (id: string) => void;
  onUpdateLoad?: (id: string, updates: Partial<Load>) => void | Promise<void>;
  onReorderLoads?: (orderedIds: string[]) => void | Promise<void>;
  onClearLoads: () => void;
}

export function DashboardPage({
  loads,
  company,
  carrier,
  savedCarriers,
  savedDispatchers,
  profile,
  canUploadFile,
  canAddManual,
  onSelectDriver,
  onLoadExtracted,
  onManualLoad,
  onRemoveLoad,
  onUpdateLoad,
  onReorderLoads,
  onClearLoads,
}: DashboardPageProps) {
  const navigate = useNavigate();
  const [lastAdded, setLastAdded] = useState<string | null>(null);
  const [lastLoadId, setLastLoadId] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [totalPaid, setTotalPaid] = useState(0);
  const [totalUnpaid, setTotalUnpaid] = useState(0);
  const [selectedDispatcherId, setSelectedDispatcherId] = useState<string>('');

  const activeDriver = useMemo(() => {
    if (!carrier.carrierName) return undefined;
    return savedCarriers.find(
      d => d.carrierName === carrier.carrierName && (d.mcNumber || '') === (carrier.mcNumber || '')
    );
  }, [savedCarriers, carrier]);

  const [selectedDriverId, setSelectedDriverId] = useState<string>(activeDriver?.id || '');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');

  useEffect(() => {
    if (activeDriver?.id) {
      setSelectedDriverId(activeDriver.id);
    }
  }, [activeDriver?.id]);

  const queueLoads = useMemo(() => loads.filter(l => !l.savedToRecord), [loads]);
  const visibleQueueLoads = useMemo(
    () => (selectedMonth === 'all' ? queueLoads : queueLoads.filter(l => getLoadMonthKey(l) === selectedMonth)),
    [queueLoads, selectedMonth]
  );
  const savedRecordCount = useMemo(() => loads.filter(l => l.savedToRecord).length, [loads]);

  const targetLoad = useMemo(
    () => (lastLoadId ? queueLoads.find(l => l.id === lastLoadId) : undefined),
    [lastLoadId, queueLoads]
  );

  const selectedDriverObj = savedCarriers.find(d => d.id === selectedDriverId);
  const selectedDispatcherObj = savedDispatchers.find(d => d.id === selectedDispatcherId);
  const effectiveDispatchPct =
    selectedDriverObj?.dispatchPercentage ??
    activeDriver?.dispatchPercentage ??
    carrier.dispatchPercentage ??
    company.dispatchPercentage ??
    10;

  const { totalGrossRevenue, dispatchFee, displayDispatchPct } = useMemo(() => {
    const gross = visibleQueueLoads.reduce((sum, l) => sum + (l.grossAmount || 0), 0);
    const fee = visibleQueueLoads.reduce((sum, l) => {
      const pct = l.companyDispatchPct ?? effectiveDispatchPct;
      return sum + (l.grossAmount || 0) * (pct / 100);
    }, 0);
    const pct =
      visibleQueueLoads.length > 0
        ? visibleQueueLoads[0].companyDispatchPct ?? effectiveDispatchPct
        : effectiveDispatchPct;
    return { totalGrossRevenue: gross, dispatchFee: fee, displayDispatchPct: pct };
  }, [visibleQueueLoads, effectiveDispatchPct]);

  const loadInvoiceStats = useCallback(async () => {
    if (!profile) return;
    try {
      const invoices = await fetchUserInvoices(profile.id);
      let paid = 0, unpaid = 0;
      for (const inv of invoices) {
        const fee = Number(inv.dispatch_fee) || 0;
        if (inv.status === 'paid') paid += fee;
        else unpaid += fee;
      }
      setTotalPaid(paid);
      setTotalUnpaid(unpaid);
    } catch (e) {
      console.error('Failed to fetch invoice stats:', e);
    }
  }, [profile]);

  useEffect(() => { loadInvoiceStats(); }, [loadInvoiceStats]);

  const isPending   = profile?.status === 'pending';
  const isSuspended = profile?.status === 'suspended';

  const manualLimit = profile?.manual_load_limit  ?? 15;
  const manualUsed  = profile?.manual_loads_used  ?? 0;
  const fileLimit   = profile?.file_upload_limit  ?? 20;
  const fileUsed    = profile?.file_uploads_used  ?? 0;

  let fileDisabledMessage = '';
  if (isPending)        fileDisabledMessage = 'Your account is awaiting admin approval.';
  else if (isSuspended) fileDisabledMessage = 'Your account has been suspended. Contact admin.';
  else if (!canUploadFile) fileDisabledMessage = `File upload limit reached (${fileUsed}/${fileLimit}). Contact support on WhatsApp for more credits.`;

  let manualDisabledMessage = '';
  if (isPending)        manualDisabledMessage = 'Your account is awaiting admin approval.';
  else if (isSuspended) manualDisabledMessage = 'Your account has been suspended. Contact admin.';
  else if (!canAddManual) manualDisabledMessage = `Manual load limit reached (${manualUsed}/${manualLimit}). Contact support on WhatsApp for more credits.`;

  const enrichWithSelection = (base: Load): Load => ({
    ...base,
    ...(selectedDriverObj
      ? {
          driverId: selectedDriverObj.id,
          driverName: formatCarrierDriverLabel(selectedDriverObj),
          companyDispatchPct: selectedDriverObj.dispatchPercentage ?? effectiveDispatchPct,
        }
      : carrier.carrierName
        ? { driverName: carrier.carrierName, companyDispatchPct: effectiveDispatchPct }
        : { companyDispatchPct: effectiveDispatchPct }),
    ...(selectedDispatcherObj
      ? {
          dispatcherId: selectedDispatcherObj.id,
          dispatcherName: selectedDispatcherObj.name,
          dispatcherCommissionPct: selectedDispatcherObj.commissionPercentage,
        }
      : {}),
  });

  const handleExtracted = async (load: Load) => {
    setActionError(null);
    try {
      const saved = await onLoadExtracted(enrichWithSelection(load));
      if (saved?.id) setLastLoadId(saved.id);
      setLastAdded(load.loadNumber || 'Load');
      setTimeout(() => setLastAdded(null), 3500);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save extracted load.');
    }
  };

  const handleManual = async (data: Omit<Load, 'id'>) => {
    if (!canAddManual) {
      throw new Error(manualDisabledMessage || 'You cannot add manual loads at this time.');
    }
    setActionError(null);
    const enriched: Omit<Load, 'id'> = {
      ...data,
      ...(!data.driverId && selectedDriverObj
        ? {
            driverId: selectedDriverObj.id,
            driverName: formatCarrierDriverLabel(selectedDriverObj),
            companyDispatchPct: selectedDriverObj.dispatchPercentage ?? effectiveDispatchPct,
          }
        : !data.driverName && carrier.carrierName
          ? { driverName: carrier.carrierName, companyDispatchPct: effectiveDispatchPct }
          : {}),
      ...(!data.dispatcherId && selectedDispatcherObj
        ? {
            dispatcherId: selectedDispatcherObj.id,
            dispatcherName: selectedDispatcherObj.name,
            dispatcherCommissionPct: selectedDispatcherObj.commissionPercentage,
            companyDispatchPct: data.companyDispatchPct ?? selectedDriverObj?.dispatchPercentage ?? effectiveDispatchPct,
          }
        : {}),
    };
    const saved = await onManualLoad(enriched);
    if (saved?.id) setLastLoadId(saved.id);
    setLastAdded(data.loadNumber || 'Load');
    setTimeout(() => setLastAdded(null), 3500);
  };

  const handlePickDriverBox = async (driver: SavedCarrier) => {
    setSelectedDriverId(driver.id);
    await onSelectDriver(driver.id);
    if (targetLoad && onUpdateLoad) {
      await onUpdateLoad(targetLoad.id, {
        driverId: driver.id,
        driverName: formatCarrierDriverLabel(driver),
        companyDispatchPct: driver.dispatchPercentage ?? effectiveDispatchPct,
      });
    }
  };

  const handlePickDispatcherBox = async (disp: Dispatcher) => {
    const isDeselect = selectedDispatcherId === disp.id && !targetLoad;
    const nextId = isDeselect ? '' : disp.id;
    setSelectedDispatcherId(nextId);
    if (targetLoad && onUpdateLoad) {
      await onUpdateLoad(targetLoad.id, {
        dispatcherId: disp.id,
        dispatcherName: disp.name,
        dispatcherCommissionPct: disp.commissionPercentage,
        companyDispatchPct: targetLoad.companyDispatchPct ?? selectedDriverObj?.dispatchPercentage ?? effectiveDispatchPct,
      });
    }
  };

  const handleConfirmSaveLoad = async () => {
    if (!targetLoad || !onUpdateLoad) return;
    const driver = savedCarriers.find(d => d.id === (targetLoad.driverId || selectedDriverId));
    const disp = savedDispatchers.find(d => d.id === (targetLoad.dispatcherId || selectedDispatcherId));

    await onUpdateLoad(targetLoad.id, {
      ...(driver
        ? {
            driverId: driver.id,
            driverName: formatCarrierDriverLabel(driver),
            companyDispatchPct: driver.dispatchPercentage ?? effectiveDispatchPct,
          }
        : {}),
      ...(disp
        ? {
            dispatcherId: disp.id,
            dispatcherName: disp.name,
            dispatcherCommissionPct: disp.commissionPercentage,
            companyDispatchPct: driver?.dispatchPercentage ?? targetLoad.companyDispatchPct ?? effectiveDispatchPct,
          }
        : {}),
    });

    if (driver) await onSelectDriver(driver.id);
    setSavedNotice(
      `Load #${targetLoad.loadNumber || 'Load'} saved${driver ? ` to ${driver.carrierName}` : ''}${disp ? ` & ${disp.name}'s record` : ''}!`
    );
    setLastLoadId(null);
    setTimeout(() => setSavedNotice(null), 3500);
  };

  const resolveDriverForLoad = (load: Load) =>
    savedCarriers.find(d => d.id === load.driverId) ||
    savedCarriers.find(d => d.carrierName === load.driverName) ||
    selectedDriverObj;

  const resolveDispatcherForLoad = (load: Load) =>
    savedDispatchers.find(d => d.id === load.dispatcherId) ||
    savedDispatchers.find(d => d.name === load.dispatcherName) ||
    selectedDispatcherObj;

  const persistLoadAssignment = async (load: Load, markSavedToRecord: boolean) => {
    const driver = resolveDriverForLoad(load);
    const disp = resolveDispatcherForLoad(load);
    if (onUpdateLoad) {
      await onUpdateLoad(load.id, {
        ...(driver
          ? {
              driverId: driver.id,
              driverName: formatCarrierDriverLabel(driver),
              companyDispatchPct: driver.dispatchPercentage ?? effectiveDispatchPct,
            }
          : {}),
        ...(disp
          ? {
              dispatcherId: disp.id,
              dispatcherName: disp.name,
              dispatcherCommissionPct: disp.commissionPercentage,
              companyDispatchPct: driver?.dispatchPercentage ?? load.companyDispatchPct ?? effectiveDispatchPct,
            }
          : {}),
        ...(markSavedToRecord ? { savedToRecord: true } : {}),
      });
    }
    return { driver, disp };
  };

  const handleSaveLoadToRecord = async (load: Load) => {
    const { driver, disp } = await persistLoadAssignment(load, true);
    if (lastLoadId === load.id) setLastLoadId(null);
    setSavedNotice(
      `Load #${load.loadNumber || 'Load'} saved to ${driver ? `${driver.carrierName}'s table` : 'Drivers'}${disp ? ` & ${disp.name}'s record` : ''}!`
    );
    setTimeout(() => setSavedNotice(null), 4000);
  };

  const handleSaveAllToRecord = async () => {
    for (const l of queueLoads) {
      await handleSaveLoadToRecord(l);
    }
  };

  const handleDirectGenerateInvoice = async (load: Load) => {
    const { driver } = await persistLoadAssignment(load, false);
    if (driver) {
      await onSelectDriver(driver.id);
      navigate(`/invoice?driver=${driver.id}`);
    } else {
      navigate('/invoice');
    }
  };

  const handleHeaderGenerateInvoice = async () => {
    for (const l of queueLoads) {
      await persistLoadAssignment(l, false);
    }
    const firstQueueDriver = queueLoads.length > 0 ? resolveDriverForLoad(queueLoads[0]) : selectedDriverObj;
    const targetDriver = firstQueueDriver || selectedDriverObj;
    if (targetDriver) {
      await onSelectDriver(targetDriver.id);
      navigate(`/invoice?driver=${targetDriver.id}`);
    } else {
      navigate('/invoice');
    }
  };

  const handleMove = async (id: string, dir: -1 | 1) => {
    if (!onReorderLoads) return;
    const idx = queueLoads.findIndex(l => l.id === id);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= queueLoads.length) return;
    const next = [...queueLoads];
    [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
    const reorderedQueue = [...next];
    const queueIdSet = new Set(queueLoads.map(l => l.id));
    const mergedOrder = loads.map(l => (queueIdSet.has(l.id) ? reorderedQueue.shift()!.id : l.id));
    await onReorderLoads(mergedOrder);
  };

  return (
    <div className="space-y-5 animate-fade-in">

      {/* ── Page Header ── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-1">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-ink tracking-tight">Weekly Loads</h1>
          <p className="text-steel text-sm mt-0.5">Upload rate confirmations to auto-extract and assign to drivers &amp; dispatchers.</p>
        </div>
      </div>

      {/* ── Setup Warnings ── */}
      {!company.companyName && (
        <div className="flex items-center gap-2.5 px-4 py-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-xs font-medium">
          <AlertTriangle size={15} className="shrink-0 text-amber-600" />
          <span>
            Complete your{' '}
            <Link to="/settings" className="underline font-semibold text-amber-900">company settings</Link>{' '}
            before exporting invoices.
          </span>
        </div>
      )}

      {!carrier.carrierName && savedCarriers.length === 0 && (
        <div className="flex items-center gap-2.5 px-4 py-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-xs font-medium">
          <AlertTriangle size={15} className="shrink-0 text-amber-600" />
          <span>
            No drivers added yet. Go to{' '}
            <Link to="/drivers" className="underline font-semibold text-amber-900">Drivers</Link>{' '}
            to add driver/carrier details for invoices.
          </span>
        </div>
      )}

      {/* ── Motivational Banner ── */}
      <MotivationalSlider />

      {/* ── Account Status Alerts ── */}
      {isPending && (
        <div className="flex items-center gap-2.5 px-4 py-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-xs font-medium">
          <Clock size={15} className="shrink-0 text-amber-600" />
          <span>Your account is awaiting admin approval. You cannot upload documents yet.</span>
        </div>
      )}

      {isSuspended && (
        <div className="flex items-center gap-2.5 px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs font-medium">
          <Shield size={15} className="shrink-0 text-red-600" />
          <span>Your account has been suspended. Contact admin for assistance.</span>
        </div>
      )}

      {!isPending && !isSuspended && !canUploadFile && (
        <div className="flex items-center gap-2.5 px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs font-medium">
          <AlertTriangle size={15} className="shrink-0 text-red-600" />
          <span>
            File upload limit reached ({fileUsed}/{fileLimit}).{' '}
            <a href="https://wa.me/16023451572" target="_blank" rel="noopener noreferrer" className="text-signal font-semibold underline">
              Contact support on WhatsApp
            </a>{' '}
            for more credits.
          </span>
        </div>
      )}

      {!isPending && !isSuspended && !canAddManual && (
        <div className="flex items-center gap-2.5 px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs font-medium">
          <AlertTriangle size={15} className="shrink-0 text-red-600" />
          <span>
            Manual load limit reached ({manualUsed}/{manualLimit}).{' '}
            <a href="https://wa.me/16023451572" target="_blank" rel="noopener noreferrer" className="text-signal font-semibold underline">
              Contact support on WhatsApp
            </a>{' '}
            for more credits.
          </span>
        </div>
      )}

      {actionError && (
        <div className="flex items-center gap-2.5 px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs font-medium">
          <AlertTriangle size={15} className="shrink-0 text-red-600" />
          <span>{actionError}</span>
        </div>
      )}

      {(lastAdded || savedNotice) && (
        <motion.div
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center gap-2.5 px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-700 text-xs font-medium"
        >
          <CheckCircle size={15} className="shrink-0 text-emerald-600" />
          <span>
            {savedNotice || `Load "${lastAdded}" extracted! Select Driver & Dispatcher below and click Save Load.`}
          </span>
        </motion.div>
      )}

      {/* ── Upload Section ── */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg shadow-panel">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-gray-800">
          <div>
            <h2 className="text-sm font-semibold text-ink dark:text-gray-100">Upload Rate Confirmation</h2>
            <p className="text-xs text-steel mt-0.5">PDF, JPG, PNG, or WEBP — up to 20 MB</p>
          </div>
          <button
            onClick={() => setManualOpen(true)}
            disabled={!canAddManual}
            className={`flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-md border transition-colors ${
              canAddManual
                ? 'text-signal bg-white dark:bg-gray-900 border-signal/30 hover:bg-signal hover:text-white hover:border-signal'
                : 'text-steel/40 bg-gray-50 border-gray-200 cursor-not-allowed'
            }`}
            title={!canAddManual ? manualDisabledMessage : 'Add a load manually'}
          >
            <Plus size={13} /> Manual Entry
          </button>
        </div>

        <div className="p-5 space-y-5">
          <UploadZone onLoadExtracted={handleExtracted} disabled={!canUploadFile} disabledMessage={fileDisabledMessage} />

          {/* ── Quick-Select Driver & Dispatcher Cards ── */}
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-lane/50 dark:bg-gray-800/30 p-4 sm:p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-ink dark:text-gray-100">
                  {targetLoad
                    ? `Assign Load #${targetLoad.loadNumber || 'Latest'} to Driver & Dispatcher`
                    : 'Select Driver & Dispatcher'}
                </h3>
                <p className="text-xs text-steel mt-0.5">
                  {targetLoad
                    ? 'Click a driver and dispatcher card below, then click Save Load to record it in both tables.'
                    : 'Pre-select a driver and dispatcher before uploading, or assign right after upload.'}
                </p>
              </div>
              {targetLoad && (
                <button
                  type="button"
                  onClick={handleConfirmSaveLoad}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-signal text-white text-xs font-bold hover:bg-signal/90 shadow-sm transition-all"
                >
                  <Save size={14} />
                  Save Load
                </button>
              )}
            </div>

            {/* Saved Drivers Cards */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-steel">
                  <Truck size={13} className="text-signal" /> Drivers (Auto-fills Driver Table &amp; Invoice)
                </span>
                <Link to="/drivers" className="text-xs font-semibold text-signal hover:underline">
                  + Manage Drivers
                </Link>
              </div>
              {savedCarriers.length === 0 ? (
                <div className="bg-white dark:bg-gray-900 rounded-lg border border-dashed border-gray-200 dark:border-gray-700 p-4 text-xs text-steel">
                  No saved drivers yet.{' '}
                  <Link to="/drivers" className="text-signal font-semibold underline">Add a driver</Link>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {savedCarriers.map(driver => {
                    const isSelected = targetLoad
                      ? targetLoad.driverId === driver.id || (!targetLoad.driverId && targetLoad.driverName === driver.carrierName)
                      : selectedDriverId === driver.id;
                    return (
                      <button
                        key={driver.id}
                        type="button"
                        onClick={() => handlePickDriverBox(driver)}
                        className={`group rounded-xl p-4 border text-left transition-all flex items-center justify-between gap-3 shadow-card ${
                          isSelected
                            ? 'bg-signal text-white border-signal ring-2 ring-signal/20'
                            : 'bg-white dark:bg-gray-900 text-ink dark:text-gray-100 border-gray-200 dark:border-gray-700 hover:border-signal hover:shadow-card-hover'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className={`text-[10px] font-semibold uppercase tracking-widest mb-1 ${isSelected ? 'text-white/75' : 'text-steel'}`}>
                            Driver • {driver.dispatchPercentage ?? company.dispatchPercentage ?? 10}%
                          </div>
                          <div className="text-sm font-bold truncate">{formatCarrierDriverLabel(driver)}</div>
                          {(driver.mcNumber || driver.truckNumber) && (
                            <div className={`text-[11px] mt-0.5 truncate ${isSelected ? 'text-white/80' : 'text-steel'}`}>
                              {[driver.mcNumber, driver.truckNumber].filter(Boolean).join(' • ')}
                            </div>
                          )}
                        </div>
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                            isSelected ? 'bg-white/20 text-white' : 'bg-blue-50 text-signal group-hover:bg-blue-100'
                          }`}
                        >
                          {isSelected ? <CheckCircle size={17} /> : <Truck size={17} />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Saved Dispatchers Cards */}
            <div className="space-y-2.5 pt-3 border-t border-gray-200/80 dark:border-gray-700">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-steel">
                  <UserCheck size={13} className="text-emerald-600" /> Dispatchers (Internal Record Only — Not on Invoice)
                </span>
                <Link to="/dispatchers" className="text-xs font-semibold text-signal hover:underline">
                  + Manage Dispatchers
                </Link>
              </div>
              {savedDispatchers.length === 0 ? (
                <div className="bg-white dark:bg-gray-900 rounded-lg border border-dashed border-gray-200 dark:border-gray-700 p-4 text-xs text-steel">
                  No dispatchers added yet.{' '}
                  <Link to="/dispatchers" className="text-signal font-semibold underline">Add a dispatcher</Link>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {savedDispatchers.map(disp => {
                    const isSelected = targetLoad
                      ? targetLoad.dispatcherId === disp.id || (!targetLoad.dispatcherId && targetLoad.dispatcherName === disp.name)
                      : selectedDispatcherId === disp.id;
                    return (
                      <button
                        key={disp.id}
                        type="button"
                        onClick={() => handlePickDispatcherBox(disp)}
                        className={`group rounded-xl p-4 border text-left transition-all flex items-center justify-between gap-3 shadow-card ${
                          isSelected
                            ? 'bg-emerald-600 text-white border-emerald-600 ring-2 ring-emerald-500/20'
                            : 'bg-white dark:bg-gray-900 text-ink dark:text-gray-100 border-gray-200 dark:border-gray-700 hover:border-emerald-500 hover:shadow-card-hover'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className={`text-[10px] font-semibold uppercase tracking-widest mb-1 ${isSelected ? 'text-white/75' : 'text-steel'}`}>
                            Dispatcher
                          </div>
                          <div className="text-sm font-bold truncate">{disp.name}</div>
                          <div className={`text-[11px] font-semibold mt-0.5 ${isSelected ? 'text-white/90' : 'text-emerald-600'}`}>
                            {disp.payType === 'salary' ? 'Salary Based' : `${disp.commissionPercentage}% Commission`}
                          </div>
                        </div>
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                            isSelected ? 'bg-white/20 text-white' : 'bg-emerald-50 text-emerald-600 group-hover:bg-emerald-100'
                          }`}
                        >
                          {isSelected ? <CheckCircle size={17} /> : <UserCheck size={17} />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {profile && profile.status === 'approved' && (
            <div className="flex flex-col sm:flex-row justify-end gap-4 mt-3 text-[11px] font-medium text-steel border-t border-gray-100 dark:border-gray-800 pt-3">
              <span className={fileLimit > 0 && (fileLimit - fileUsed) <= 5 ? 'text-amber-600 font-semibold' : ''}>
                File Uploads: {fileUsed} / {fileLimit === 0 ? '∞' : fileLimit}
                {fileLimit > 0 && <span className="text-steel/50 ml-1">({fileLimit - fileUsed} left)</span>}
              </span>
              <span className={manualLimit > 0 && (manualLimit - manualUsed) <= 3 ? 'text-amber-600 font-semibold' : ''}>
                Manual Loads: {manualUsed} / {manualLimit === 0 ? '∞' : manualLimit}
                {manualLimit > 0 && <span className="text-steel/50 ml-1">({manualLimit - manualUsed} left)</span>}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* ── Month Filter + Stats Cards ── */}
      <MonthFilterBar
        loads={queueLoads}
        selectedMonth={selectedMonth}
        onSelectMonth={setSelectedMonth}
      />
      <TotalsBar
        totalGrossRevenue={totalGrossRevenue}
        dispatchFee={dispatchFee}
        dispatchPercentage={displayDispatchPct}
        loadCount={visibleQueueLoads.length}
        totalPaid={totalPaid}
        totalUnpaid={totalUnpaid}
      />

      {/* ── Load Table ── */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg shadow-panel">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-gray-100 dark:border-gray-800">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-sm font-semibold text-ink dark:text-gray-100">
              Open Loads Queue
              <span className="ml-2 text-xs font-medium text-steel bg-lane px-2 py-0.5 rounded">
                {visibleQueueLoads.length}
              </span>
            </h2>
            {savedRecordCount > 0 && (
              <Link
                to="/drivers"
                className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full hover:bg-emerald-100 transition-colors"
              >
                {savedRecordCount} saved in Drivers &amp; Dispatchers →
              </Link>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {queueLoads.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleSaveAllToRecord}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors"
                >
                  <BookmarkCheck size={13} />
                  Save to Record
                </button>
                <button
                  type="button"
                  onClick={handleHeaderGenerateInvoice}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-signal text-white text-xs font-semibold hover:bg-signal/90 transition-colors"
                >
                  <FileText size={13} />
                  Generate Invoice
                  <ArrowRight size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => setClearConfirmOpen(true)}
                  className="text-xs font-medium text-steel hover:text-red-600 transition-colors ml-1"
                >
                  Clear Log
                </button>
              </>
            )}
          </div>
        </div>
        <div className="p-5">
          <LoadTable
            loads={visibleQueueLoads}
            savedCarriers={savedCarriers}
            savedDispatchers={savedDispatchers}
            companyDispatchPct={company.dispatchPercentage}
            onRemove={onRemoveLoad}
            onUpdate={onUpdateLoad}
            onMoveUp={id => handleMove(id, -1)}
            onMoveDown={id => handleMove(id, 1)}
            onSaveToRecord={handleSaveLoadToRecord}
            onGenerateInvoice={handleDirectGenerateInvoice}
          />
        </div>
      </div>

      {/* ── Clear Queue Confirmation Modal ── */}
      <ConfirmModal
        open={clearConfirmOpen}
        title="Clear Open Loads Queue?"
        message={`Are you sure you want to delete all ${queueLoads.length} load(s) currently in this queue? (Loads already saved to Driver & Dispatcher records will not be affected.)`}
        confirmLabel="Yes, Clear Queue"
        onConfirm={() => {
          setClearConfirmOpen(false);
          onClearLoads();
        }}
        onCancel={() => setClearConfirmOpen(false)}
      />

      {/* ── Manual Entry Modal ── */}
      <ManualLoadModal
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        onSubmit={handleManual}
        savedCarriers={savedCarriers}
        savedDispatchers={savedDispatchers}
        defaultDriverId={selectedDriverId}
        defaultDispatcherId={selectedDispatcherId}
        companyDispatchPct={effectiveDispatchPct}
      />
    </div>
  );
}
