import { useState, useMemo } from 'react';
import { LogOut, Truck, Plus, CheckCircle, AlertTriangle, Package, DollarSign, Percent, Edit2, Trash2, Check, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useAppLoads, useAppSettings } from '../contexts/DataContext';
import { UploadZone } from '../components/UploadZone';
import { ManualLoadModal } from '../components/loads/ManualLoadModal';
import { ConfirmModal } from '../components/ConfirmModal';
import { MonthFilterBar, getLoadMonthKey } from '../components/MonthFilterBar';
import { calcDispatcherCommission, formatCurrency, formatDateWithDay, formatCarrierDriverLabel, generateId } from '../lib/calc';
import type { Load, SavedCarrier } from '../types';

export function DispatcherPortalPage() {
  const navigate = useNavigate();
  const { profile, signOut, canUploadFile, refreshProfile } = useAuth();
  const { allLoads, addLoad, updateLoad, removeLoad } = useAppLoads();
  const { company, savedCarriers, savedDispatchers } = useAppSettings();

  const myDispatcher = useMemo(
    () => (savedDispatchers ?? []).find(d => d.id === profile?.dispatcher_id),
    [savedDispatchers, profile?.dispatcher_id]
  );

  const [selectedDriverId, setSelectedDriverId] = useState<string>('');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<'date_desc' | 'date_asc'>('date_desc');
  const [selectedLoadIds, setSelectedLoadIds] = useState<Set<string>>(new Set());
  const [manualOpen, setManualOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [editingLoadId, setEditingLoadId] = useState<string | null>(null);
  const [editLoadForm, setEditLoadForm] = useState<Partial<Load>>({});
  const [deleteTarget, setDeleteTarget] = useState<Load | null>(null);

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
            driverName: formatCarrierDriverLabel(drv),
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

  const visibleLoads = useMemo(() => {
    const filtered = selectedMonth === 'all'
      ? allLoads
      : allLoads.filter(l => getLoadMonthKey(l) === selectedMonth);
    return [...filtered].sort((a, b) => {
      const da = (a.pickupDate || a.createdAt || '').slice(0, 10);
      const db = (b.pickupDate || b.createdAt || '').slice(0, 10);
      return sortOrder === 'date_desc' ? db.localeCompare(da) : da.localeCompare(db);
    });
  }, [allLoads, selectedMonth, sortOrder]);

  const selectedSummary = useMemo(() => {
    let count = 0;
    let gross = 0;
    let dispatcherPay = 0;
    for (const l of visibleLoads) {
      if (!selectedLoadIds.has(l.id)) continue;
      count += 1;
      gross += Number(l.grossAmount) || 0;
      if (!isSalary) {
        const compPct = l.companyDispatchPct ?? defaultCompanyPct;
        const dispPct = l.dispatcherCommissionPct ?? myPct;
        dispatcherPay += calcDispatcherCommission(l.grossAmount, compPct, dispPct).dispatcherPay;
      }
    }
    return { count, gross, dispatcherPay };
  }, [visibleLoads, selectedLoadIds, isSalary, defaultCompanyPct, myPct]);

  const allVisibleSelected = visibleLoads.length > 0 && visibleLoads.every(l => selectedLoadIds.has(l.id));
  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedLoadIds(new Set());
    } else {
      setSelectedLoadIds(new Set(visibleLoads.map(l => l.id)));
    }
  };
  const toggleSelectOne = (id: string) => {
    setSelectedLoadIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const summary = useMemo(() => {
    let gross = 0;
    let earned = 0;
    let paid = 0;
    let unpaid = 0;
    for (const l of visibleLoads) {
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
    return { count: visibleLoads.length, gross, earned, paid, unpaid };
  }, [visibleLoads, isSalary, defaultCompanyPct, myPct]);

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

        {/* Month Filter + Monthly Sort */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <MonthFilterBar
            loads={allLoads}
            selectedMonth={selectedMonth}
            onSelectMonth={month => {
              setSelectedMonth(month);
              setSelectedLoadIds(new Set());
            }}
          />
          {allLoads.length > 0 && (
            <div className="flex items-center gap-2 text-xs">
              <span className="font-bold uppercase tracking-wider text-steel">Sort:</span>
              <select
                value={sortOrder}
                onChange={e => setSortOrder(e.target.value as 'date_desc' | 'date_asc')}
                className="border border-gray-200 dark:border-gray-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-gray-900 text-ink dark:text-gray-200 focus:outline-none focus:ring-2 focus:ring-signal/20"
              >
                <option value="date_desc">Newest Month First</option>
                <option value="date_asc">Oldest Month First</option>
              </select>
            </div>
          )}
        </div>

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

          <UploadZone
            onLoadExtracted={async load => {
              await handleExtracted(load);
              refreshProfile().catch(() => {});
            }}
            disabled={!canUploadFile}
            disabledMessage={`File upload limit reached (${profile?.file_uploads_used ?? 0}/${profile?.file_upload_limit ?? 20}). Contact admin to increase your limit.`}
          />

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
                        <div className="text-xs font-bold truncate">{formatCarrierDriverLabel(driver)}</div>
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

        {/* My Booked Loads Excel-Style Table */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg shadow-panel overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">My Booked Loads ({visibleLoads.length})</h2>
              <p className="text-xs text-steel mt-0.5">
                Green rows are Paid by company; Red rows are Unpaid. Select rows to calculate your total commission.
              </p>
            </div>
            {selectedSummary.count > 0 && (
              <div className="flex flex-wrap items-center gap-3 bg-signal/5 border border-signal/25 rounded-lg px-3.5 py-2 text-xs">
                <span className="font-bold text-signal">
                  {selectedSummary.count} load{selectedSummary.count !== 1 ? 's' : ''} selected
                </span>
                <span className="text-steel">
                  Gross: <strong className="text-ink dark:text-gray-100">{formatCurrency(selectedSummary.gross)}</strong>
                </span>
                <span className="text-steel">
                  My Commission:{' '}
                  <strong className="text-emerald-600">
                    {isSalary ? 'Salary' : formatCurrency(selectedSummary.dispatcherPay)}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedLoadIds(new Set())}
                  className="text-steel hover:text-ink font-semibold underline ml-1"
                >
                  Clear
                </button>
              </div>
            )}
          </div>

          {visibleLoads.length === 0 ? (
            <div className="text-center py-12 text-steel text-sm">
              {allLoads.length === 0
                ? 'No booked loads yet. Upload a rate confirmation or add a load manually above.'
                : 'No loads in the selected month.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse border border-gray-200 dark:border-gray-700">
                <thead>
                  <tr className="text-[11px] font-semibold uppercase tracking-wider text-steel bg-lane dark:bg-gray-800 border-b-2 border-gray-300 dark:border-gray-700 divide-x divide-gray-200 dark:divide-gray-700">
                    <th className="px-3 py-3 text-center w-10">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAll}
                        title="Select all visible loads"
                        className="rounded border-gray-300 text-signal focus:ring-signal cursor-pointer"
                      />
                    </th>
                    <th className="px-4 py-3 text-left">Load # / Date &amp; Day</th>
                    <th className="px-4 py-3 text-left">Driver</th>
                    <th className="px-4 py-3 text-left">Broker &amp; Route</th>
                    <th className="px-4 py-3 text-right">Gross</th>
                    <th className="px-4 py-3 text-right">Co. Fee</th>
                    <th className="px-4 py-3 text-center">My %</th>
                    <th className="px-4 py-3 text-right">My Pay</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                  {visibleLoads.map(load => {
                    const isEditingRow = editingLoadId === load.id;
                    const activeObj = isEditingRow ? { ...load, ...editLoadForm } : load;
                    const drv = (savedCarriers ?? []).find(
                      c => c.id === activeObj.driverId || c.carrierName === activeObj.driverName
                    );
                    const compPct = activeObj.companyDispatchPct ?? drv?.dispatchPercentage ?? defaultCompanyPct;
                    const dispPct = isSalary ? 0 : (activeObj.dispatcherCommissionPct ?? myPct);
                    const { companyFee, dispatcherPay } = isSalary
                      ? { companyFee: +(Math.max(0, Number(activeObj.grossAmount) || 0) * (compPct / 100)).toFixed(2), dispatcherPay: 0 }
                      : calcDispatcherCommission(activeObj.grossAmount, compPct, dispPct);
                    const route =
                      load.originCity && load.destinationCity
                        ? `${load.originCity}, ${load.originState} → ${load.destinationCity}, ${load.destinationState}`
                        : '—';

                    if (isEditingRow) {
                      return (
                        <tr key={load.id} className="bg-blue-50/60 dark:bg-gray-800/60 divide-x divide-gray-200/80 dark:divide-gray-700">
                          <td className="px-3 py-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={selectedLoadIds.has(load.id)}
                              onChange={() => toggleSelectOne(load.id)}
                              className="rounded border-gray-300 text-signal focus:ring-signal cursor-pointer"
                            />
                          </td>
                          <td className="px-3 py-2.5 space-y-1">
                            <input
                              type="text"
                              value={editLoadForm.loadNumber || ''}
                              onChange={e => setEditLoadForm(p => ({ ...p, loadNumber: e.target.value }))}
                              className="w-24 bg-white dark:bg-gray-900 border border-signal/40 rounded px-2 py-1 text-xs font-mono"
                              placeholder="Load #"
                            />
                            <input
                              type="date"
                              value={editLoadForm.pickupDate || ''}
                              onChange={e => setEditLoadForm(p => ({ ...p, pickupDate: e.target.value }))}
                              className="w-32 block bg-white dark:bg-gray-900 border border-signal/40 rounded px-2 py-1 text-[11px]"
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <select
                              value={editLoadForm.driverId || ''}
                              onChange={e => {
                                const d = (savedCarriers ?? []).find(c => c.id === e.target.value);
                                setEditLoadForm(p => ({
                                  ...p,
                                  driverId: d?.id,
                                  driverName: d?.carrierName,
                                  companyDispatchPct: d?.dispatchPercentage ?? p.companyDispatchPct,
                                }));
                              }}
                              className="text-xs bg-white dark:bg-gray-900 border border-signal/40 rounded px-2 py-1 max-w-[160px]"
                            >
                              <option value="">No Driver</option>
                              {(savedCarriers ?? []).map(c => (
                                <option key={c.id} value={c.id}>{c.carrierName}</option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2.5 space-y-1">
                            <input
                              type="text"
                              value={editLoadForm.brokerName || ''}
                              onChange={e => setEditLoadForm(p => ({ ...p, brokerName: e.target.value }))}
                              className="w-full bg-white dark:bg-gray-900 border border-signal/40 rounded px-2 py-1 text-xs"
                              placeholder="Broker"
                            />
                            <div className="grid grid-cols-4 gap-1">
                              <input type="text" placeholder="Orig" value={editLoadForm.originCity || ''} onChange={e => setEditLoadForm(p => ({ ...p, originCity: e.target.value }))} className="bg-white dark:bg-gray-900 border border-signal/40 rounded px-1.5 py-0.5 text-[10px]" />
                              <input type="text" placeholder="ST" value={editLoadForm.originState || ''} onChange={e => setEditLoadForm(p => ({ ...p, originState: e.target.value.toUpperCase() }))} className="bg-white dark:bg-gray-900 border border-signal/40 rounded px-1.5 py-0.5 text-[10px] uppercase" />
                              <input type="text" placeholder="Dest" value={editLoadForm.destinationCity || ''} onChange={e => setEditLoadForm(p => ({ ...p, destinationCity: e.target.value }))} className="bg-white dark:bg-gray-900 border border-signal/40 rounded px-1.5 py-0.5 text-[10px]" />
                              <input type="text" placeholder="ST" value={editLoadForm.destinationState || ''} onChange={e => setEditLoadForm(p => ({ ...p, destinationState: e.target.value.toUpperCase() }))} className="bg-white dark:bg-gray-900 border border-signal/40 rounded px-1.5 py-0.5 text-[10px] uppercase" />
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <input
                              type="number"
                              step="0.01"
                              value={editLoadForm.grossAmount ?? 0}
                              onChange={e => setEditLoadForm(p => ({ ...p, grossAmount: Number(e.target.value) || 0 }))}
                              className="w-24 text-right bg-white dark:bg-gray-900 border border-signal/40 rounded px-2 py-1 text-xs font-mono font-bold"
                            />
                          </td>
                          <td className="px-3 py-2.5 text-right text-xs text-steel">
                            <div>{formatCurrency(companyFee)}</div>
                            <div className="text-[10px]">({compPct}%)</div>
                          </td>
                          <td className="px-3 py-2.5 text-center text-xs font-semibold">
                            {isSalary ? '—' : `${dispPct}%`}
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold text-emerald-600">
                            {isSalary ? '—' : formatCurrency(dispatcherPay)}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${load.dispatcherPaid ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                              {load.dispatcherPaid ? 'Paid' : 'Unpaid'}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={async () => {
                                  await updateLoad(load.id, editLoadForm);
                                  setEditingLoadId(null);
                                  setEditLoadForm({});
                                }}
                                className="p-1.5 rounded bg-emerald-600 text-white hover:bg-emerald-700"
                                title="Save"
                              >
                                <Check size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => { setEditingLoadId(null); setEditLoadForm({}); }}
                                className="p-1.5 rounded bg-gray-200 text-gray-700 hover:bg-gray-300"
                                title="Cancel"
                              >
                                <X size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    return (
                      <tr
                        key={load.id}
                        className={`divide-x divide-gray-200/70 dark:divide-gray-700/70 transition-colors border-l-4 ${
                          load.dispatcherPaid
                            ? 'bg-emerald-50/90 hover:bg-emerald-100/80 dark:bg-emerald-950/35 border-l-emerald-500'
                            : 'bg-red-50/80 hover:bg-red-100/70 dark:bg-red-950/30 border-l-red-500'
                        }`}
                      >
                        <td className="px-3 py-3 text-center">
                          <input
                            type="checkbox"
                            checked={selectedLoadIds.has(load.id)}
                            onChange={() => toggleSelectOne(load.id)}
                            className="rounded border-gray-300 text-signal focus:ring-signal cursor-pointer"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-mono font-semibold text-xs">#{load.loadNumber || '—'}</div>
                          <div className="text-[11px] text-ink dark:text-gray-300">
                            {formatDateWithDay(load.pickupDate) || '—'}
                          </div>
                          {load.createdAt && (
                            <div className="text-[10px] text-steel mt-0.5">
                              Added: {formatDateWithDay(load.createdAt)}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                            <Truck size={12} className="text-steel shrink-0" />
                            {load.driverName || '—'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-xs font-medium">{load.brokerName || '—'}</div>
                          <div className="text-[11px] text-steel">{route}</div>
                        </td>
                        <td className="px-4 py-3 text-right font-medium">
                          {formatCurrency(load.grossAmount)}
                        </td>
                        <td className="px-4 py-3 text-right text-xs text-steel">
                          <div>{formatCurrency(companyFee)}</div>
                          <div className="text-[10px]">({compPct}%)</div>
                        </td>
                        <td className="px-4 py-3 text-center text-xs font-semibold">
                          {isSalary ? <span className="text-steel font-normal">—</span> : `${dispPct}%`}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-emerald-600">
                          {isSalary ? <span className="text-steel font-normal">—</span> : formatCurrency(dispatcherPay)}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${load.dispatcherPaid ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                            {load.dispatcherPaid ? 'Paid' : 'Unpaid'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => { setEditingLoadId(load.id); setEditLoadForm({ ...load }); }}
                              title="Edit load"
                              className="p-1.5 text-steel hover:text-signal rounded-md hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors"
                            >
                              <Edit2 size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(load)}
                              title="Delete load"
                              className="p-1.5 text-steel hover:text-red-600 rounded-md hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Load?"
        message={`Are you sure you want to delete Load #${deleteTarget?.loadNumber || 'this load'} from your record?`}
        confirmLabel="Yes, Delete Load"
        onConfirm={async () => {
          if (deleteTarget) await removeLoad(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />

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
