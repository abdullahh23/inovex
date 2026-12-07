import { useState, useMemo } from 'react';
import { UserCheck, Plus, Edit2, Trash2, CheckCircle, X, Percent, DollarSign, Truck, Package, Check } from 'lucide-react';
import type { Dispatcher, Load, CompanySettings, SavedCarrier } from '../types';
import { calcDispatcherCommission, formatCurrency, formatDate } from '../lib/calc';
import { supabase } from '../lib/supabase';
import { ConfirmModal } from '../components/ConfirmModal';
import { MonthFilterBar, getLoadMonthKey } from '../components/MonthFilterBar';

interface DispatchersPageProps {
  dispatchers: Dispatcher[];
  savedCarriers?: SavedCarrier[];
  allLoads: Load[];
  company: CompanySettings;
  onAddDispatcher: (disp: Omit<Dispatcher, 'id'>) => Promise<Dispatcher>;
  onUpdateDispatcher: (id: string, updates: Partial<Omit<Dispatcher, 'id'>>) => Promise<void>;
  onRemoveDispatcher: (id: string) => Promise<void>;
  onUpdateLoad: (id: string, updates: Partial<Load>) => Promise<void>;
  onRemoveLoad: (id: string) => Promise<void>;
}

export function DispatchersPage({
  dispatchers,
  savedCarriers = [],
  allLoads,
  company,
  onAddDispatcher,
  onUpdateDispatcher,
  onRemoveDispatcher,
  onUpdateLoad,
  onRemoveLoad,
}: DispatchersPageProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [payType, setPayType] = useState<'commission' | 'salary'>('commission');
  const [commissionPct, setCommissionPct] = useState('20');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedDispatcherId, setSelectedDispatcherId] = useState<string>('all');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [showUnassigned, setShowUnassigned] = useState(false);
  const [deleteDispTarget, setDeleteDispTarget] = useState<Dispatcher | null>(null);
  const [editingLoadId, setEditingLoadId] = useState<string | null>(null);
  const [editLoadForm, setEditLoadForm] = useState<Partial<Load>>({});
  const [deleteLoadTarget, setDeleteLoadTarget] = useState<Load | null>(null);
  const [selectedLoadIds, setSelectedLoadIds] = useState<Set<string>>(new Set());
  const [selectedMonth, setSelectedMonth] = useState<string>('all');

  const defaultCompanyPct = Number(company.dispatchPercentage) || 10;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const pct = payType === 'salary' ? 0 : Math.max(0, Math.min(100, Number(commissionPct) || 0));
    setSaving(true);
    setLoginError(null);
    try {
      let targetDispId = editingId;
      if (editingId) {
        await onUpdateDispatcher(editingId, {
          name: name.trim(),
          phone: phone.trim(),
          payType,
          commissionPercentage: pct,
          ...(loginEmail.trim() ? { loginEmail: loginEmail.trim().toLowerCase() } : {}),
        });
        setStatusMsg('Dispatcher updated.');
      } else {
        const created = await onAddDispatcher({
          name: name.trim(),
          phone: phone.trim(),
          payType,
          commissionPercentage: pct,
          ...(loginEmail.trim() ? { loginEmail: loginEmail.trim().toLowerCase() } : {}),
        });
        targetDispId = created.id;
        setStatusMsg('Dispatcher added.');
      }

      const cleanEmail = loginEmail.trim().toLowerCase();
      const cleanPassword = loginPassword.trim();
      const editingDisp = editingId ? dispatchers.find(d => d.id === editingId) : undefined;
      const shouldSyncLogin =
        Boolean(targetDispId) &&
        ((!editingId && Boolean(cleanEmail && cleanPassword)) ||
          (Boolean(editingId) &&
            (Boolean(cleanPassword) ||
              (Boolean(cleanEmail) && cleanEmail !== (editingDisp?.loginEmail || '').toLowerCase()))));

      if (shouldSyncLogin && targetDispId) {
        const { data: { session } } = await supabase.auth.getSession();
        const apiBase = import.meta.env.VITE_API_URL || '';
        const res = await fetch(`${apiBase}/api/dispatchers/create-login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
          },
          body: JSON.stringify({
            ...(cleanEmail ? { email: cleanEmail } : {}),
            ...(cleanPassword ? { password: cleanPassword } : {}),
            dispatcherId: targetDispId,
            dispatcherName: name.trim(),
          }),
        });
        const json = await res.json().catch(() => ({ success: false, error: 'Failed to update login' }));
        if (!json.success) {
          setLoginError(json.error || 'Dispatcher saved, but login update failed.');
        } else {
          setStatusMsg(editingId ? 'Dispatcher & login credentials updated!' : 'Dispatcher & login account created!');
        }
      }

      setName('');
      setPhone('');
      setPayType('commission');
      setCommissionPct('20');
      setLoginEmail('');
      setLoginPassword('');
      setEditingId(null);
      setTimeout(() => setStatusMsg(null), 3500);
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (d: Dispatcher) => {
    setEditingId(d.id);
    setName(d.name);
    setPhone(d.phone || '');
    setPayType(d.payType || 'commission');
    setCommissionPct(String(d.commissionPercentage));
    setLoginEmail(d.loginEmail || '');
    setLoginPassword('');
    setLoginError(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setName('');
    setPhone('');
    setPayType('commission');
    setCommissionPct('20');
    setLoginEmail('');
    setLoginPassword('');
    setLoginError(null);
  };

  const dispatcherById = useMemo(() => {
    const map = new Map<string, Dispatcher>();
    for (const d of dispatchers) map.set(d.id, d);
    return map;
  }, [dispatchers]);

  const driverById = useMemo(() => {
    const map = new Map<string, SavedCarrier>();
    for (const c of savedCarriers) map.set(c.id, c);
    return map;
  }, [savedCarriers]);

  // Helper to resolve effective dispatcher % & driver/company % for a load
  const getLoadMetrics = (load: Load) => {
    const disp = load.dispatcherId ? dispatcherById.get(load.dispatcherId) : undefined;
    const isSalary = disp?.payType === 'salary';
    const drv = load.driverId
      ? driverById.get(load.driverId)
      : savedCarriers.find(c => c.carrierName === load.driverName);
    const compPct = load.companyDispatchPct ?? drv?.dispatchPercentage ?? defaultCompanyPct;
    const dispPct = isSalary ? 0 : (load.dispatcherCommissionPct ?? disp?.commissionPercentage ?? 0);
    const { companyFee, dispatcherPay } = isSalary
      ? { companyFee: +(Math.max(0, Number(load.grossAmount) || 0) * (compPct / 100)).toFixed(2), dispatcherPay: 0 }
      : calcDispatcherCommission(load.grossAmount, compPct, dispPct);
    return { compPct, dispPct, companyFee, dispatcherPay, isSalary };
  };

  const monthFilteredLoads = useMemo(
    () => (selectedMonth === 'all' ? allLoads : allLoads.filter(l => getLoadMonthKey(l) === selectedMonth)),
    [allLoads, selectedMonth]
  );

  // Loads belonging to dispatchers (within selected month)
  const assignedLoads = useMemo(
    () => monthFilteredLoads.filter(l => Boolean(l.dispatcherId || l.dispatcherName)),
    [monthFilteredLoads]
  );

  const unassignedLoads = useMemo(
    () => monthFilteredLoads.filter(l => !l.dispatcherId && !l.dispatcherName),
    [monthFilteredLoads]
  );

  const visibleLoads = useMemo(() => {
    if (showUnassigned) return unassignedLoads;
    if (selectedDispatcherId === 'all') return assignedLoads;
    const targetDisp = dispatcherById.get(selectedDispatcherId);
    return assignedLoads.filter(
      l => l.dispatcherId === selectedDispatcherId || (targetDisp && l.dispatcherName === targetDisp.name)
    );
  }, [showUnassigned, unassignedLoads, assignedLoads, selectedDispatcherId, dispatcherById]);

  // Per-dispatcher summary stats
  const statsByDispatcher = useMemo(() => {
    const map = new Map<string, { count: number; gross: number; companyFee: number; dispatcherPay: number }>();
    for (const d of dispatchers) {
      map.set(d.id, { count: 0, gross: 0, companyFee: 0, dispatcherPay: 0 });
    }
    for (const load of assignedLoads) {
      const key = load.dispatcherId || dispatchers.find(d => d.name === load.dispatcherName)?.id;
      if (!key) continue;
      const entry = map.get(key) || { count: 0, gross: 0, companyFee: 0, dispatcherPay: 0 };
      const { companyFee, dispatcherPay } = getLoadMetrics(load);
      entry.count += 1;
      entry.gross += Number(load.grossAmount) || 0;
      entry.companyFee += companyFee;
      entry.dispatcherPay += dispatcherPay;
      map.set(key, entry);
    }
    return map;
  }, [dispatchers, assignedLoads, defaultCompanyPct]);

  const sheetTotals = useMemo(() => {
    let gross = 0;
    let companyFee = 0;
    let dispatcherPay = 0;
    for (const l of visibleLoads) {
      const m = getLoadMetrics(l);
      gross += Number(l.grossAmount) || 0;
      companyFee += m.companyFee;
      dispatcherPay += m.dispatcherPay;
    }
    return { count: visibleLoads.length, gross, companyFee, dispatcherPay };
  }, [visibleLoads, defaultCompanyPct, dispatcherById]);

  const selectedSummary = useMemo(() => {
    let count = 0;
    let gross = 0;
    let dispatcherPay = 0;
    for (const l of visibleLoads) {
      if (!selectedLoadIds.has(l.id)) continue;
      count += 1;
      gross += Number(l.grossAmount) || 0;
      dispatcherPay += getLoadMetrics(l).dispatcherPay;
    }
    return { count, gross, dispatcherPay };
  }, [visibleLoads, selectedLoadIds, defaultCompanyPct, dispatcherById, driverById]);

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

  const handleBulkMarkPaid = async (paid: boolean) => {
    const ids = [...selectedLoadIds];
    for (const id of ids) {
      await onUpdateLoad(id, { dispatcherPaid: paid });
    }
    setSelectedLoadIds(new Set());
  };

  const handleLoadDispatcherPctChange = async (load: Load, rawVal: string) => {
    const pct = Math.max(0, Math.min(100, Number(rawVal) || 0));
    await onUpdateLoad(load.id, { dispatcherCommissionPct: pct });
  };

  const handleReassignDispatcher = async (load: Load, newDispatcherId: string) => {
    if (!newDispatcherId) {
      await onUpdateLoad(load.id, {
        dispatcherId: undefined,
        dispatcherName: undefined,
        dispatcherCommissionPct: undefined,
      });
      return;
    }
    const disp = dispatcherById.get(newDispatcherId);
    if (!disp) return;
    await onUpdateLoad(load.id, {
      dispatcherId: disp.id,
      dispatcherName: disp.name,
      dispatcherCommissionPct: disp.commissionPercentage,
      companyDispatchPct: load.companyDispatchPct ?? defaultCompanyPct,
    });
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-xl md:text-2xl font-bold text-ink tracking-tight">Dispatchers</h1>
        <p className="text-steel text-sm mt-0.5">
          Manage your company dispatchers, set their commission %, and track which dispatcher booked which driver&apos;s load.
        </p>
      </div>

      {/* Add / Edit Dispatcher Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-gray-900 rounded-lg shadow-panel border border-gray-200 dark:border-gray-800 p-6 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/30 text-signal flex items-center justify-center border border-blue-100 dark:border-blue-900/40">
              <UserCheck size={16} />
            </div>
            <h2 className="text-sm font-semibold text-ink dark:text-gray-200">
              {editingId ? 'Edit Dispatcher' : 'Add Company Dispatcher'}
            </h2>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={cancelEdit}
              className="flex items-center gap-1 text-xs font-semibold text-steel hover:text-ink"
            >
              <X size={14} /> Cancel
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xxs font-bold text-steel uppercase tracking-widest mb-1.5">
              Dispatcher Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. Ali Khan"
              className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-4 py-2.5 text-sm text-ink dark:text-gray-200 bg-white dark:bg-gray-900 focus:outline-none focus:ring-2 focus:ring-signal/20 focus:border-signal"
            />
          </div>
          <div>
            <label className="block text-xxs font-bold text-steel uppercase tracking-widest mb-1.5">
              Phone / Contact (Optional)
            </label>
            <input
              type="text"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              placeholder="(555) 123-4567"
              className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-4 py-2.5 text-sm text-ink dark:text-gray-200 bg-white dark:bg-gray-900 focus:outline-none focus:ring-2 focus:ring-signal/20 focus:border-signal"
            />
          </div>
          <div>
            <label className="block text-xxs font-bold text-steel uppercase tracking-widest mb-1.5">
              Pay Type *
            </label>
            <select
              value={payType}
              onChange={e => setPayType(e.target.value as 'commission' | 'salary')}
              className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-4 py-2.5 text-sm text-ink dark:text-gray-200 bg-white dark:bg-gray-900 focus:outline-none focus:ring-2 focus:ring-signal/20 focus:border-signal"
            >
              <option value="commission">Commission Based (%)</option>
              <option value="salary">Salary Based (No %)</option>
            </select>
          </div>
          {payType === 'commission' && (
            <div>
              <label className="block text-xxs font-bold text-steel uppercase tracking-widest mb-1.5">
                Commission % (of Company Fee)
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={commissionPct}
                  onChange={e => setCommissionPct(e.target.value)}
                  className="w-full border border-gray-200 dark:border-gray-700 rounded-lg pl-4 pr-9 py-2.5 text-sm text-ink dark:text-gray-200 bg-white dark:bg-gray-900 focus:outline-none focus:ring-2 focus:ring-signal/20 focus:border-signal"
                />
                <Percent size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-steel" />
              </div>
              <p className="text-[11px] text-steel mt-1">
                Example: $1,000 load × {defaultCompanyPct}% = {formatCurrency(1000 * (defaultCompanyPct / 100))} → {commissionPct || 0}% ={' '}
                {formatCurrency(calcDispatcherCommission(1000, defaultCompanyPct, Number(commissionPct) || 0).dispatcherPay)}
              </p>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-gray-100 dark:border-gray-800">
          <div>
            <label className="block text-xxs font-bold text-steel uppercase tracking-widest mb-1.5">
              Login Email (Optional — for Dispatcher Portal)
            </label>
            <input
              type="email"
              value={loginEmail}
              onChange={e => setLoginEmail(e.target.value)}
              placeholder="dispatcher@company.com"
              className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-4 py-2 text-sm text-ink dark:text-gray-200 bg-white dark:bg-gray-900 focus:outline-none focus:ring-2 focus:ring-signal/20 focus:border-signal"
            />
          </div>
          <div>
            <label className="block text-xxs font-bold text-steel uppercase tracking-widest mb-1.5">
              {editingId ? 'New Password (Optional — leave blank to keep current)' : 'Login Password (Min 6 chars)'}
            </label>
            <input
              type="password"
              value={loginPassword}
              onChange={e => setLoginPassword(e.target.value)}
              placeholder={editingId ? 'Enter new password to reset' : 'Assign password'}
              className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-4 py-2 text-sm text-ink dark:text-gray-200 bg-white dark:bg-gray-900 focus:outline-none focus:ring-2 focus:ring-signal/20 focus:border-signal"
            />
          </div>
        </div>

        {loginError && (
          <div className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {loginError}
          </div>
        )}

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={saving || !name.trim()}
            className="flex items-center gap-2 px-5 py-2.5 bg-signal text-white rounded-lg font-semibold text-sm hover:bg-signal/90 disabled:opacity-50 shadow-sm transition-colors"
          >
            <Plus size={16} />
            {editingId ? 'Update Dispatcher' : 'Add Dispatcher'}
          </button>
          {statusMsg && (
            <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
              <CheckCircle size={14} /> {statusMsg}
            </span>
          )}
        </div>
      </form>

      {/* Dispatcher Cards */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink dark:text-gray-200">
            Team Dispatchers ({dispatchers.length})
          </h2>
          {unassignedLoads.length > 0 && (
            <button
              type="button"
              onClick={() => setShowUnassigned(!showUnassigned)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                showUnassigned
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 text-steel hover:text-ink'
              }`}
            >
              {showUnassigned ? 'Showing Unassigned Loads' : `Unassigned Loads (${unassignedLoads.length})`}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* All Dispatchers Card */}
          <div
            onClick={() => { setShowUnassigned(false); setSelectedDispatcherId('all'); }}
            className={`cursor-pointer rounded-lg p-4 border transition-all shadow-card bg-white dark:bg-gray-900 ${
              !showUnassigned && selectedDispatcherId === 'all'
                ? 'border-signal ring-2 ring-signal/15'
                : 'border-gray-200 dark:border-gray-800 hover:border-gray-300'
            }`}
          >
            <div className="text-xs font-bold uppercase tracking-wider text-steel">All Dispatchers</div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-2xl font-bold text-ink dark:text-gray-100">{assignedLoads.length}</span>
              <span className="text-xs font-semibold text-signal">Booked Loads</span>
            </div>
            <div className="mt-2 text-xs text-steel">Click to view combined dispatcher record</div>
          </div>

          {dispatchers.map(disp => {
            const stats = statsByDispatcher.get(disp.id) || { count: 0, gross: 0, companyFee: 0, dispatcherPay: 0 };
            const isSelected = !showUnassigned && selectedDispatcherId === disp.id;
            return (
              <div
                key={disp.id}
                onClick={() => { setShowUnassigned(false); setSelectedDispatcherId(disp.id); }}
                className={`cursor-pointer rounded-lg p-4 border transition-all shadow-card bg-white dark:bg-gray-900 ${
                  isSelected
                    ? 'border-signal ring-2 ring-signal/15'
                    : 'border-gray-200 dark:border-gray-800 hover:border-gray-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-ink dark:text-gray-100 text-sm">{disp.name}</h3>
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                        disp.payType === 'salary'
                          ? 'bg-gray-100 text-steel border-gray-200'
                          : 'bg-blue-50 text-signal border-blue-100'
                      }`}>
                        {disp.payType === 'salary' ? 'Salary' : `${disp.commissionPercentage}%`}
                      </span>
                    </div>
                    {disp.phone && <div className="text-xs text-steel mt-0.5">{disp.phone}</div>}
                    {disp.loginEmail && (
                      <div className="text-[11px] text-signal font-medium mt-0.5 truncate max-w-[200px]" title={disp.loginEmail}>
                        {disp.loginEmail}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => startEdit(disp)}
                      title="Edit dispatcher & %"
                      className="p-1.5 text-steel hover:text-signal rounded-md hover:bg-blue-50"
                    >
                      <Edit2 size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteDispTarget(disp)}
                      title="Remove dispatcher"
                      className="p-1.5 text-steel hover:text-red-600 rounded-md hover:bg-red-50"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                <div className="mt-3 pt-3 border-t border-gray-100 dark:border-gray-800 grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <div className="text-[10px] text-steel uppercase">Loads</div>
                    <div className="font-bold text-ink dark:text-gray-100">{stats.count}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-steel uppercase">Co. Fee</div>
                    <div className="font-semibold text-ink dark:text-gray-200">{formatCurrency(stats.companyFee)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-steel uppercase">Earned</div>
                    <div className="font-bold text-emerald-600">
                      {disp.payType === 'salary' ? '—' : formatCurrency(stats.dispatcherPay)}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Month Filter */}
      <MonthFilterBar
        loads={allLoads}
        selectedMonth={selectedMonth}
        onSelectMonth={month => {
          setSelectedMonth(month);
          setSelectedLoadIds(new Set());
        }}
      />

      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-gray-900 rounded-lg p-4 border border-gray-200 dark:border-gray-800 shadow-card">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-steel">
            <span>Loads in Sheet</span>
            <Package size={14} className="text-signal" />
          </div>
          <div className="mt-1.5 text-xl font-bold text-ink dark:text-gray-100">{sheetTotals.count}</div>
        </div>
        <div className="bg-white dark:bg-gray-900 rounded-lg p-4 border border-gray-200 dark:border-gray-800 shadow-card">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-steel">
            <span>Total Gross</span>
            <Truck size={14} className="text-signal" />
          </div>
          <div className="mt-1.5 text-xl font-bold text-ink dark:text-gray-100">{formatCurrency(sheetTotals.gross)}</div>
        </div>
        <div className="bg-white dark:bg-gray-900 rounded-lg p-4 border border-gray-200 dark:border-gray-800 shadow-card">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-steel">
            <span>Company Dispatch Fee</span>
            <DollarSign size={14} className="text-signal" />
          </div>
          <div className="mt-1.5 text-xl font-bold text-ink dark:text-gray-100">{formatCurrency(sheetTotals.companyFee)}</div>
        </div>
        <div className="bg-white dark:bg-gray-900 rounded-lg p-4 border border-gray-200 dark:border-gray-800 shadow-card">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-steel">
            <span>Dispatcher Commission</span>
            <Percent size={14} className="text-emerald-600" />
          </div>
          <div className="mt-1.5 text-xl font-bold text-emerald-600">{formatCurrency(sheetTotals.dispatcherPay)}</div>
        </div>
      </div>

      {/* Dispatcher Load Sheet / Record Table */}
      <section className="bg-white dark:bg-gray-900 rounded-lg shadow-panel border border-gray-200 dark:border-gray-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-ink dark:text-gray-200">
              {showUnassigned
                ? 'Unassigned Loads (Assign a Dispatcher)'
                : selectedDispatcherId === 'all'
                  ? 'Dispatcher Sheet & Load Record'
                  : `${dispatcherById.get(selectedDispatcherId)?.name || 'Dispatcher'} — Load Record`}
            </h2>
            <p className="text-xs text-steel mt-0.5">
              You can adjust each load&apos;s dispatcher % directly in the table.
            </p>
          </div>
        </div>

        {selectedSummary.count > 0 && (
          <div className="px-5 py-3 bg-blue-50/80 dark:bg-blue-950/30 border-b border-blue-200 dark:border-blue-900 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <span className="font-bold text-ink dark:text-gray-100">
                {selectedSummary.count} load{selectedSummary.count !== 1 ? 's' : ''} selected
              </span>
              <span className="text-steel">
                Gross Sum: <strong className="text-ink dark:text-gray-100">{formatCurrency(selectedSummary.gross)}</strong>
              </span>
              <span className="text-steel">
                Dispatcher Pay Sum: <strong className="text-emerald-600">{formatCurrency(selectedSummary.dispatcherPay)}</strong>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleBulkMarkPaid(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors"
              >
                <CheckCircle size={13} />
                Mark Selected as Paid
              </button>
              <button
                type="button"
                onClick={() => handleBulkMarkPaid(false)}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-xs font-semibold text-steel hover:text-ink transition-colors"
              >
                Mark Unpaid
              </button>
              <button
                type="button"
                onClick={() => setSelectedLoadIds(new Set())}
                className="px-2.5 py-1.5 text-xs font-medium text-steel hover:text-ink"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {visibleLoads.length === 0 ? (
          <div className="text-center py-12 text-steel text-sm">
            {showUnassigned
              ? 'All loads have a dispatcher assigned.'
              : 'No booked loads recorded for this dispatcher yet. Select a dispatcher below the Upload RC box on Weekly Loads.'}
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
                      title="Select all"
                      className="rounded border-gray-300 text-signal focus:ring-signal cursor-pointer"
                    />
                  </th>
                  <th className="px-4 py-3 text-left">Load # / Date</th>
                  <th className="px-4 py-3 text-left">Dispatcher</th>
                  <th className="px-4 py-3 text-left">Driver</th>
                  <th className="px-4 py-3 text-left">Broker &amp; Route</th>
                  <th className="px-4 py-3 text-right">Gross</th>
                  <th className="px-4 py-3 text-right">Co. Fee</th>
                  <th className="px-4 py-3 text-center">Disp. %</th>
                  <th className="px-4 py-3 text-right">Disp. Pay</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                {visibleLoads.map(load => {
                  const isEditingRow = editingLoadId === load.id;
                  const { compPct, dispPct, companyFee, dispatcherPay, isSalary } = getLoadMetrics(
                    isEditingRow ? { ...load, ...editLoadForm } : load
                  );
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
                            value={editLoadForm.dispatcherId || ''}
                            onChange={e => {
                              const d = dispatcherById.get(e.target.value);
                              setEditLoadForm(p => ({
                                ...p,
                                dispatcherId: d?.id,
                                dispatcherName: d?.name,
                                dispatcherCommissionPct: d?.commissionPercentage ?? p.dispatcherCommissionPct,
                              }));
                            }}
                            className="text-xs bg-white dark:bg-gray-900 border border-signal/40 rounded px-2 py-1"
                          >
                            <option value="">Unassigned</option>
                            {dispatchers.map(d => (
                              <option key={d.id} value={d.id}>{d.name} ({d.commissionPercentage}%)</option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2.5">
                          <select
                            value={editLoadForm.driverId || ''}
                            onChange={e => {
                              const drv = driverById.get(e.target.value);
                              setEditLoadForm(p => ({
                                ...p,
                                driverId: drv?.id,
                                driverName: drv?.carrierName,
                                companyDispatchPct: drv?.dispatchPercentage ?? p.companyDispatchPct,
                              }));
                            }}
                            className="text-xs bg-white dark:bg-gray-900 border border-signal/40 rounded px-2 py-1 max-w-[160px]"
                          >
                            <option value="">No Driver</option>
                            {savedCarriers.map(c => (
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
                        <td className="px-3 py-2.5 text-center">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.5"
                            value={editLoadForm.dispatcherCommissionPct ?? dispPct}
                            onChange={e => setEditLoadForm(p => ({ ...p, dispatcherCommissionPct: Math.max(0, Math.min(100, Number(e.target.value) || 0)) }))}
                            className="w-16 text-center bg-white dark:bg-gray-900 border border-signal/40 rounded px-1.5 py-1 text-xs font-semibold"
                          />
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold text-emerald-600">
                          {formatCurrency(dispatcherPay)}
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
                                await onUpdateLoad(load.id, editLoadForm);
                                setEditingLoadId(null);
                                setEditLoadForm({});
                              }}
                              className="p-1.5 rounded bg-emerald-600 text-white hover:bg-emerald-700"
                              title="Save load"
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
                      } ${selectedLoadIds.has(load.id) ? 'ring-2 ring-inset ring-signal/50' : ''}`}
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
                        <div className="font-mono font-semibold text-ink dark:text-gray-100 text-xs">
                          #{load.loadNumber || '—'}
                        </div>
                        <div className="text-[11px] text-steel">{formatDate(load.pickupDate) || '—'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={load.dispatcherId || ''}
                          onChange={e => handleReassignDispatcher(load, e.target.value)}
                          className="text-xs font-medium bg-lane dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-md px-2 py-1 text-ink dark:text-gray-200 focus:outline-none focus:border-signal"
                        >
                          <option value="">Unassigned</option>
                          {dispatchers.map(d => (
                            <option key={d.id} value={d.id}>
                              {d.name} ({d.commissionPercentage}%)
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink dark:text-gray-200">
                          <Truck size={12} className="text-steel" />
                          {load.driverName || '—'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-xs font-medium text-ink dark:text-gray-200">{load.brokerName || '—'}</div>
                        <div className="text-[11px] text-steel">{route}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-ink dark:text-gray-200">
                        {formatCurrency(load.grossAmount)}
                      </td>
                      <td className="px-4 py-3 text-right text-xs text-steel">
                        <div>{formatCurrency(companyFee)}</div>
                        <div className="text-[10px]">({compPct}%)</div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {isSalary ? (
                          <span className="text-xs text-steel">—</span>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.5"
                              value={dispPct}
                              onChange={e => handleLoadDispatcherPctChange(load, e.target.value)}
                              className="w-16 text-center text-xs font-semibold bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-md py-1 px-1.5 text-ink dark:text-gray-200 focus:outline-none focus:border-signal"
                            />
                            <span className="text-xs text-steel">%</span>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-emerald-600">
                        {isSalary ? <span className="text-steel font-normal">—</span> : formatCurrency(dispatcherPay)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => onUpdateLoad(load.id, { dispatcherPaid: !load.dispatcherPaid })}
                          title="Click to toggle Paid / Unpaid"
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold transition-colors ${
                            load.dispatcherPaid
                              ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                              : 'bg-amber-100 text-amber-700 hover:bg-amber-200'
                          }`}
                        >
                          {load.dispatcherPaid ? 'Paid' : 'Unpaid'}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingLoadId(load.id);
                              setEditLoadForm({ ...load });
                            }}
                            title="Edit load details"
                            className="p-1.5 text-steel hover:text-signal rounded-md hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors"
                          >
                            <Edit2 size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteLoadTarget(load)}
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
      </section>

      <ConfirmModal
        open={Boolean(deleteDispTarget)}
        title="Delete Dispatcher?"
        message={`Are you sure you want to delete dispatcher "${deleteDispTarget?.name || ''}"? Their historical booked loads will remain in records.`}
        confirmLabel="Yes, Delete Dispatcher"
        onConfirm={() => {
          if (deleteDispTarget) {
            if (selectedDispatcherId === deleteDispTarget.id) setSelectedDispatcherId('all');
            onRemoveDispatcher(deleteDispTarget.id);
          }
          setDeleteDispTarget(null);
        }}
        onCancel={() => setDeleteDispTarget(null)}
      />

      <ConfirmModal
        open={Boolean(deleteLoadTarget)}
        title="Delete Load Record?"
        message={`Are you sure you want to permanently delete Load #${deleteLoadTarget?.loadNumber || 'this load'} from dispatcher & driver records?`}
        confirmLabel="Yes, Delete Load"
        onConfirm={async () => {
          if (deleteLoadTarget) await onRemoveLoad(deleteLoadTarget.id);
          setDeleteLoadTarget(null);
        }}
        onCancel={() => setDeleteLoadTarget(null)}
      />
    </div>
  );
}
