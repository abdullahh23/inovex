import { useState, useMemo } from 'react';
import { LogOut, Truck, Plus, CheckCircle, AlertTriangle, Package, DollarSign, Percent } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useAppLoads, useAppSettings } from '../contexts/DataContext';
import { UploadZone } from '../components/UploadZone';
import { LoadTable } from '../components/LoadTable';
import { ManualLoadModal } from '../components/loads/ManualLoadModal';
import { calcDispatcherCommission, formatCurrency, generateId } from '../lib/calc';
import type { Load, SavedCarrier } from '../types';

export function DispatcherPortalPage() {
  const navigate = useNavigate();
  const { profile, signOut } = useAuth();
  const { allLoads, addLoad, updateLoad, removeLoad } = useAppLoads();
  const { company, savedCarriers, savedDispatchers } = useAppSettings();

  const myDispatcher = useMemo(
    () => (savedDispatchers ?? []).find(d => d.id === profile?.dispatcher_id),
    [savedDispatchers, profile?.dispatcher_id]
  );

  const [selectedDriverId, setSelectedDriverId] = useState<string>('');
  const [manualOpen, setManualOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeDriver = useMemo(
    () => (savedCarriers ?? []).find(d => d.id === selectedDriverId) || (savedCarriers ?? [])[0],
    [savedCarriers, selectedDriverId]
  );

  const isSalary = myDispatcher?.payType === 'salary';
  const myPct = isSalary ? 0 : (myDispatcher?.commissionPercentage ?? 0);
  const defaultCompanyPct = company.dispatchPercentage ?? 10;

  const enrichLoad = (base: Omit<Load, 'id'> | Load): Load => {
    const drv: SavedCarrier | undefined =
      (savedCarriers ?? []).find(d => d.id === (base.driverId || activeDriver?.id)) || activeDriver;
    return {
      ...base,
      id: 'id' in base ? base.id : generateId(),
      ...(drv
        ? {
            driverId: drv.id,
            driverName: drv.carrierName,
            companyDispatchPct: drv.dispatchPercentage ?? defaultCompanyPct,
          }
        : { companyDispatchPct: defaultCompanyPct }),
      dispatcherId: profile?.dispatcher_id || myDispatcher?.id,
      dispatcherName: myDispatcher?.name || profile?.full_name || profile?.email || 'Dispatcher',
      dispatcherCommissionPct: myPct,
      savedToRecord: true,
    };
  };

  const handleExtracted = async (load: Load) => {
    setErrorMsg(null);
    try {
      const saved = await addLoad(enrichLoad(load), 'extract');
      setNotice(`Load #${saved?.loadNumber || load.loadNumber || 'Load'} added to your record & company panel!`);
      setTimeout(() => setNotice(null), 3500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save load.');
    }
  };

  const handleManual = async (data: Omit<Load, 'id'>) => {
    setErrorMsg(null);
    const saved = await addLoad(enrichLoad(data), 'manual');
    setNotice(`Load #${saved?.loadNumber || data.loadNumber || 'Load'} added to your record & company panel!`);
    setTimeout(() => setNotice(null), 3500);
  };

  const summary = useMemo(() => {
    let gross = 0;
    let earned = 0;
    let paid = 0;
    let unpaid = 0;
    for (const l of allLoads) {
      gross += Number(l.grossAmount) || 0;
      if (!isSalary) {
        const compPct = l.companyDispatchPct ?? defaultCompanyPct;
        const dispPct = l.dispatcherCommissionPct ?? myPct;
        const { dispatcherPay } = calcDispatcherCommission(l.grossAmount, compPct, dispPct);
        earned += dispatcherPay;
        if (l.dispatcherPaid) paid += dispatcherPay;
        else unpaid += dispatcherPay;
      }
    }
    return { count: allLoads.length, gross, earned, paid, unpaid };
  }, [allLoads, isSalary, defaultCompanyPct, myPct]);

  const handleLogout = async () => {
    await signOut();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-lane dark:bg-gray-950 text-ink dark:text-gray-100">
      {/* Top Bar */}
      <header className="bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 px-6 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <img src="/logo.png" alt="LoadToCash" className="h-9 w-auto object-contain" />
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm text-ink dark:text-gray-100">
                {myDispatcher?.name || profile?.full_name || 'Dispatcher Portal'}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-signal border border-blue-100">
                {isSalary ? 'Salary' : `${myPct}% Commission`}
              </span>
            </div>
            <div className="text-[11px] text-steel">{profile?.email}</div>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-steel hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
        >
          <LogOut size={14} />
          Logout
        </button>
      </header>

      <main className="max-w-5xl mx-auto p-4 sm:p-6 space-y-6">
        {errorMsg && (
          <div className="flex items-center gap-2 px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs font-medium">
            <AlertTriangle size={15} className="shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {notice && (
          <div className="flex items-center gap-2 px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-700 text-xs font-medium">
            <CheckCircle size={15} className="shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {/* Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white dark:bg-gray-900 rounded-lg p-4 border border-gray-200 dark:border-gray-800 shadow-card">
            <div className="flex items-center justify-between text-[10px] font-semibold uppercase text-steel">
              <span>My Booked Loads</span>
              <Package size={14} className="text-signal" />
            </div>
            <div className="mt-1.5 text-2xl font-bold">{summary.count}</div>
          </div>
          <div className="bg-white dark:bg-gray-900 rounded-lg p-4 border border-gray-200 dark:border-gray-800 shadow-card">
            <div className="flex items-center justify-between text-[10px] font-semibold uppercase text-steel">
              <span>Gross Booked</span>
              <DollarSign size={14} className="text-signal" />
            </div>
            <div className="mt-1.5 text-2xl font-bold">{formatCurrency(summary.gross)}</div>
          </div>
          <div className="bg-white dark:bg-gray-900 rounded-lg p-4 border border-gray-200 dark:border-gray-800 shadow-card">
            <div className="flex items-center justify-between text-[10px] font-semibold uppercase text-steel">
              <span>{isSalary ? 'Pay Type' : 'My Commission'}</span>
              <Percent size={14} className="text-emerald-600" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-emerald-600">
              {isSalary ? 'Salary' : formatCurrency(summary.earned)}
            </div>
          </div>
          <div className="bg-white dark:bg-gray-900 rounded-lg p-4 border border-gray-200 dark:border-gray-800 shadow-card">
            <div className="text-[10px] font-semibold uppercase text-steel">Paid / Unpaid</div>
            {isSalary ? (
              <div className="mt-1.5 text-sm font-semibold text-steel">—</div>
            ) : (
              <div className="mt-1.5 text-xs space-y-0.5">
                <div className="font-bold text-emerald-600">Paid: {formatCurrency(summary.paid)}</div>
                <div className="font-bold text-red-600">Unpaid: {formatCurrency(summary.unpaid)}</div>
              </div>
            )}
          </div>
        </div>

        {/* Upload RC + Driver Selection */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg shadow-panel p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold">Upload Rate Confirmation</h2>
              <p className="text-xs text-steel mt-0.5">Select a driver below and upload RC or add manually.</p>
            </div>
            <button
              type="button"
              onClick={() => setManualOpen(true)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-md border border-signal/30 text-signal hover:bg-signal hover:text-white transition-colors"
            >
              <Plus size={13} /> Manual Entry
            </button>
          </div>

          <UploadZone onLoadExtracted={handleExtracted} />

          {/* Driver Cards */}
          <div className="space-y-2 pt-2">
            <div className="text-[11px] font-bold uppercase tracking-widest text-steel flex items-center gap-1.5">
              <Truck size={13} className="text-signal" /> Select Driver for This Load
            </div>
            {(savedCarriers ?? []).length === 0 ? (
              <div className="text-xs text-steel">No drivers configured by company admin yet.</div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {(savedCarriers ?? []).map(driver => {
                  const selected = activeDriver?.id === driver.id;
                  return (
                    <button
                      key={driver.id}
                      type="button"
                      onClick={() => setSelectedDriverId(driver.id)}
                      className={`rounded-xl p-3.5 border text-left transition-all flex items-center justify-between gap-2 ${
                        selected
                          ? 'bg-signal text-white border-signal ring-2 ring-signal/20'
                          : 'bg-lane/50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 hover:border-signal'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{driver.carrierName}</div>
                        {driver.mcNumber && (
                          <div className={`text-[10px] truncate ${selected ? 'text-white/80' : 'text-steel'}`}>
                            {driver.mcNumber}
                          </div>
                        )}
                      </div>
                      <Truck size={15} className="shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* My Booked Loads Table */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg shadow-panel p-5 space-y-3">
          <h2 className="text-sm font-semibold">My Booked Loads ({allLoads.length})</h2>
          <LoadTable
            loads={allLoads}
            savedCarriers={savedCarriers ?? []}
            onRemove={id => removeLoad(id).catch(console.error)}
            onUpdate={(id, updates) => updateLoad(id, updates).catch(console.error)}
          />
        </div>
      </main>

      <ManualLoadModal
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        onSubmit={handleManual}
        savedCarriers={savedCarriers ?? []}
        defaultDriverId={activeDriver?.id || ''}
        companyDispatchPct={activeDriver?.dispatchPercentage ?? defaultCompanyPct}
      />
    </div>
  );
}
