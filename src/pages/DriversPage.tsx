import { useState, useMemo, useEffect } from 'react';
import { Truck, Plus, CheckCircle, Edit2, Trash2, History, X, FileText, ArrowUpDown, Percent, UserPlus } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import type { CarrierSettings, SavedCarrier, Dispatcher, Load } from '../types';
import { formatCurrency, formatCarrierDriverLabel, doesLoadMatchDriver } from '../lib/calc';
import { LoadTable } from '../components/LoadTable';
import { ConfirmModal } from '../components/ConfirmModal';

interface DriversPageProps {
  carrier: CarrierSettings;
  savedCarriers: SavedCarrier[];
  savedDispatchers: Dispatcher[];
  openLoads: Load[];
  companyDispatchPct: number;
  onAddDriver: (driver: Omit<SavedCarrier, 'id'>) => Promise<SavedCarrier>;
  onUpdateDriver: (id: string, updates: Omit<SavedCarrier, 'id'>) => Promise<void>;
  onRemoveDriver: (id: string) => Promise<void>;
  onSelectActiveDriver: (id: string) => Promise<void>;
  onUpdateLoad: (id: string, updates: Partial<Load>) => void | Promise<void>;
  onRemoveLoad: (id: string) => void;
  onReorderLoads: (orderedIds: string[]) => void | Promise<void>;
}

const emptyForm: Omit<SavedCarrier, 'id'> = {
  carrierName: '',
  driverName: '',
  carrierAddress: '',
  mcNumber: '',
  carrierPhone: '',
  truckNumber: '',
  dispatchPercentage: 10,
};

export function DriversPage({
  carrier,
  savedCarriers,
  savedDispatchers,
  openLoads,
  companyDispatchPct,
  onAddDriver,
  onUpdateDriver,
  onRemoveDriver,
  onSelectActiveDriver,
  onUpdateLoad,
  onRemoveLoad,
  onReorderLoads,
}: DriversPageProps) {
  const navigate = useNavigate();
  const [form, setForm] = useState<Omit<SavedCarrier, 'id'>>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedDriverId, setSelectedDriverId] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [deleteDriverTarget, setDeleteDriverTarget] = useState<SavedCarrier | null>(null);
  const [selectedLoadIds, setSelectedLoadIds] = useState<Set<string>>(new Set());

  // Auto-select active driver or first saved driver for viewing open loads
  useEffect(() => {
    if (selectedDriverId && savedCarriers.some(d => d.id === selectedDriverId)) return;
    const active = savedCarriers.find(
      d => carrier.carrierName && d.carrierName === carrier.carrierName && (d.mcNumber || '') === (carrier.mcNumber || '')
    );
    if (active) setSelectedDriverId(active.id);
    else if (savedCarriers.length > 0) setSelectedDriverId(savedCarriers[0].id);
  }, [savedCarriers, carrier, selectedDriverId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.carrierName.trim()) return;
    setSaving(true);
    try {
      const cleaned: Omit<SavedCarrier, 'id'> = {
        carrierName: form.carrierName.trim(),
        driverName: form.driverName?.trim() || '',
        carrierAddress: form.carrierAddress.trim(),
        mcNumber: form.mcNumber.trim(),
        carrierPhone: form.carrierPhone.trim(),
        truckNumber: form.truckNumber?.trim() || '',
        dispatchPercentage: Math.max(0, Math.min(100, Number(form.dispatchPercentage ?? 10) || 0)),
      };

      if (editingId) {
        await onUpdateDriver(editingId, cleaned);
        setStatusMsg('Driver updated.');
      } else {
        const created = await onAddDriver(cleaned);
        setSelectedDriverId(created.id);
        if (!carrier.carrierName) {
          await onSelectActiveDriver(created.id);
        }
        setStatusMsg('Driver saved.');
      }
      setForm(emptyForm);
      setEditingId(null);
      setTimeout(() => setStatusMsg(null), 2500);
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (driver: SavedCarrier) => {
    setEditingId(driver.id);
    setForm({
      carrierName: driver.carrierName,
      driverName: driver.driverName || '',
      carrierAddress: driver.carrierAddress,
      mcNumber: driver.mcNumber,
      carrierPhone: driver.carrierPhone,
      truckNumber: driver.truckNumber || '',
      dispatchPercentage: driver.dispatchPercentage ?? companyDispatchPct ?? 10,
    });
  };

  const startAddSameCompany = (driver: SavedCarrier) => {
    setEditingId(null);
    setForm({
      carrierName: driver.carrierName,
      driverName: '',
      carrierAddress: driver.carrierAddress,
      mcNumber: driver.mcNumber,
      carrierPhone: driver.carrierPhone,
      truckNumber: '',
      dispatchPercentage: driver.dispatchPercentage ?? companyDispatchPct ?? 10,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setForm(emptyForm);
  };

  const isDriverActive = (d: SavedCarrier) =>
    Boolean(carrier.carrierName) &&
    carrier.carrierName === d.carrierName &&
    (carrier.mcNumber || '') === (d.mcNumber || '');

  const getDriverOpenLoads = (driver: SavedCarrier) =>
    openLoads.filter(l => doesLoadMatchDriver(l, driver, savedCarriers));

  const selectedDriver = savedCarriers.find(d => d.id === selectedDriverId) || null;
  const selectedDriverLoads = useMemo(
    () => (selectedDriver ? getDriverOpenLoads(selectedDriver) : []),
    [selectedDriver, openLoads]
  );
  const selectedDriverGross = useMemo(
    () => selectedDriverLoads.reduce((sum, l) => sum + (l.grossAmount || 0), 0),
    [selectedDriverLoads]
  );

  const handleMoveDriverLoad = async (id: string, dir: -1 | 1) => {
    const idx = selectedDriverLoads.findIndex(l => l.id === id);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= selectedDriverLoads.length) return;
    const reorderedSubset = [...selectedDriverLoads];
    [reorderedSubset[idx], reorderedSubset[swapIdx]] = [reorderedSubset[swapIdx], reorderedSubset[idx]];

    // Rebuild global openLoads order preserving non-selected drivers in place
    const subsetQueue = [...reorderedSubset];
    const subsetIdSet = new Set(selectedDriverLoads.map(l => l.id));
    const mergedOrder = openLoads.map(l => (subsetIdSet.has(l.id) ? subsetQueue.shift()!.id : l.id));
    await onReorderLoads(mergedOrder);
  };

  const handleSortByDate = async () => {
    const sortedSubset = [...selectedDriverLoads].sort((a, b) =>
      (a.pickupDate || '').localeCompare(b.pickupDate || '')
    );
    const subsetQueue = [...sortedSubset];
    const subsetIdSet = new Set(selectedDriverLoads.map(l => l.id));
    const mergedOrder = openLoads.map(l => (subsetIdSet.has(l.id) ? subsetQueue.shift()!.id : l.id));
    await onReorderLoads(mergedOrder);
  };

  const handleGenerateInvoiceForDriver = async (driver: SavedCarrier, onlySelected = false) => {
    await onSelectActiveDriver(driver.id);
    if (onlySelected && selectedLoadIds.size > 0) {
      const ids = Array.from(selectedLoadIds).join(',');
      navigate(`/invoice?driver=${driver.id}&loads=${encodeURIComponent(ids)}`);
      return;
    }
    navigate(`/invoice?driver=${driver.id}`);
  };

  const toggleSelectLoad = (id: string) => {
    setSelectedLoadIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedDriverLoads.length > 0 && selectedDriverLoads.every(l => selectedLoadIds.has(l.id))) {
      setSelectedLoadIds(new Set());
    } else {
      setSelectedLoadIds(new Set(selectedDriverLoads.map(l => l.id)));
    }
  };

  const selectedInvoiceTotal = useMemo(
    () => selectedDriverLoads.filter(l => selectedLoadIds.has(l.id)).reduce((s, l) => s + (l.grossAmount || 0), 0),
    [selectedDriverLoads, selectedLoadIds]
  );

  return (
    <div className="max-w-5xl mx-auto space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-ink tracking-tight">Drivers</h1>
          <p className="text-steel text-sm mt-0.5">
            Manage drivers, review their uninvoiced loads, arrange order, and generate invoices.
          </p>
        </div>
        <Link
          to="/carrier-history"
          className="inline-flex items-center gap-2 px-4 py-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg text-xs font-semibold text-ink dark:text-gray-200 hover:border-signal hover:text-signal transition-colors self-start"
        >
          <History size={14} />
          Carrier History
        </Link>
      </div>

      {/* Add / Edit Driver Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-gray-900 rounded-lg shadow-panel border border-gray-200 dark:border-gray-800 p-6 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/30 text-amberline flex items-center justify-center border border-amber-100 dark:border-amber-900/40">
              <Truck size={16} />
            </div>
            <h2 className="text-sm font-semibold text-ink dark:text-gray-200">
              {editingId ? 'Edit Driver / Carrier Details' : 'Add New Driver'}
            </h2>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={cancelEdit}
              className="flex items-center gap-1 text-xs font-semibold text-steel hover:text-ink transition-colors"
            >
              <X size={14} /> Cancel
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xxs font-bold text-steel uppercase tracking-widest mb-1.5">
              Carrier Company Name *
            </label>
            <input
              type="text"
              required
              value={form.carrierName}
              onChange={e => setForm(p => ({ ...p, carrierName: e.target.value }))}
              placeholder="e.g. Swift Trucking LLC"
              className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-4 py-2.5 text-sm text-ink dark:text-gray-200 bg-white dark:bg-gray-900 focus:outline-none focus:ring-2 focus:ring-signal/20 focus:border-signal"
            />
          </div>
          <div>
            <label className="block text-xxs font-bold text-steel uppercase tracking-widest mb-1.5">
              Driver Name (If multiple drivers in company)
            </label>
            <input
              type="text"
              value={form.driverName || ''}
              onChange={e => setForm(p => ({ ...p, driverName: e.target.value }))}
              placeholder="e.g. Ali Khan (optional)"
              className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-4 py-2.5 text-sm text-ink dark:text-gray-200 bg-white dark:bg-gray-900 focus:outline-none focus:ring-2 focus:ring-signal/20 focus:border-signal"
            />
          </div>
          <div>
            <label className="block text-xxs font-bold text-steel uppercase tracking-widest mb-1.5">
              Dispatch Fee % *
            </label>
            <div className="relative">
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={form.dispatchPercentage ?? 10}
                onChange={e => setForm(p => ({ ...p, dispatchPercentage: Number(e.target.value) || 0 }))}
                placeholder="10"
                className="w-full border border-gray-200 dark:border-gray-700 rounded-lg pl-4 pr-9 py-2.5 text-sm text-ink dark:text-gray-200 bg-white dark:bg-gray-900 focus:outline-none focus:ring-2 focus:ring-signal/20 focus:border-signal"
              />
              <Percent size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-steel" />
            </div>
          </div>
          <div>
            <label className="block text-xxs font-bold text-steel uppercase tracking-widest mb-1.5">
              MC Number
            </label>
            <input
              type="text"
              value={form.mcNumber}
              onChange={e => setForm(p => ({ ...p, mcNumber: e.target.value }))}
              placeholder="MC-123456"
              className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-4 py-2.5 text-sm text-ink dark:text-gray-200 bg-white dark:bg-gray-900 focus:outline-none focus:ring-2 focus:ring-signal/20 focus:border-signal"
            />
          </div>
          <div>
            <label className="block text-xxs font-bold text-steel uppercase tracking-widest mb-1.5">
              Phone
            </label>
            <input
              type="text"
              value={form.carrierPhone}
              onChange={e => setForm(p => ({ ...p, carrierPhone: e.target.value }))}
              placeholder="(555) 987-6543"
              className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-4 py-2.5 text-sm text-ink dark:text-gray-200 bg-white dark:bg-gray-900 focus:outline-none focus:ring-2 focus:ring-signal/20 focus:border-signal"
            />
          </div>
          <div>
            <label className="block text-xxs font-bold text-steel uppercase tracking-widest mb-1.5">
              Address
            </label>
            <input
              type="text"
              value={form.carrierAddress}
              onChange={e => setForm(p => ({ ...p, carrierAddress: e.target.value }))}
              placeholder="Street, City, State ZIP"
              className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-4 py-2.5 text-sm text-ink dark:text-gray-200 bg-white dark:bg-gray-900 focus:outline-none focus:ring-2 focus:ring-signal/20 focus:border-signal"
            />
          </div>
          <div>
            <label className="block text-xxs font-bold text-steel uppercase tracking-widest mb-1.5">
              Truck # (Optional)
            </label>
            <input
              type="text"
              value={form.truckNumber || ''}
              onChange={e => setForm(p => ({ ...p, truckNumber: e.target.value }))}
              placeholder="e.g. Unit 104"
              className="w-full border border-gray-200 dark:border-gray-700 rounded-lg px-4 py-2.5 text-sm text-ink dark:text-gray-200 bg-white dark:bg-gray-900 focus:outline-none focus:ring-2 focus:ring-signal/20 focus:border-signal"
            />
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={saving || !form.carrierName.trim()}
            className="flex items-center gap-2 px-5 py-2.5 bg-signal text-white rounded-lg font-semibold text-sm hover:bg-signal/90 disabled:opacity-50 shadow-sm transition-colors"
          >
            <Plus size={16} />
            {editingId ? 'Update Driver' : 'Add Driver'}
          </button>
          {statusMsg && (
            <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
              <CheckCircle size={14} /> {statusMsg}
            </span>
          )}
        </div>
      </form>

      {/* Saved Drivers Cards */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink dark:text-gray-200">
            Saved Drivers ({savedCarriers.length}) — Click a driver to view &amp; arrange their open loads
          </h2>
        </div>

        {savedCarriers.length === 0 ? (
          <div className="text-center py-12 bg-white dark:bg-gray-900 rounded-lg border border-dashed border-gray-200 dark:border-gray-700 text-steel text-sm">
            No drivers added yet. Add your first driver above so you can select them when uploading rate confirmations.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {savedCarriers.map(driver => {
              const active = isDriverActive(driver);
              const isViewing = selectedDriverId === driver.id;
              const driverLoads = getDriverOpenLoads(driver);
              const driverGross = driverLoads.reduce((s, l) => s + (l.grossAmount || 0), 0);

              return (
                <div
                  key={driver.id}
                  onClick={() => {
                    setSelectedDriverId(driver.id);
                    setSelectedLoadIds(new Set());
                  }}
                  className={`cursor-pointer bg-white dark:bg-gray-900 rounded-xl p-5 border transition-all shadow-card ${
                    isViewing
                      ? 'border-signal ring-2 ring-signal/20'
                      : 'border-gray-200 dark:border-gray-800 hover:border-signal/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-bold text-ink dark:text-gray-100 text-base truncate">
                          {formatCarrierDriverLabel(driver)}
                        </h3>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-signal border border-blue-100">
                          {driver.dispatchPercentage ?? companyDispatchPct ?? 10}% Dispatch
                        </span>
                        {active && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-signal/10 text-signal">
                            <CheckCircle size={10} /> Active on Invoice
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 space-y-0.5 text-xs text-steel">
                        {driver.mcNumber && <div>MC: <span className="font-medium text-ink dark:text-gray-300">{driver.mcNumber}</span></div>}
                        {driver.truckNumber && <div>Truck #: <span className="font-medium text-ink dark:text-gray-300">{driver.truckNumber}</span></div>}
                        {driver.carrierPhone && <div>Phone: {driver.carrierPhone}</div>}
                        {driver.carrierAddress && <div className="truncate">{driver.carrierAddress}</div>}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0" onClick={e => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => startAddSameCompany(driver)}
                        title="Add another driver under this carrier company"
                        className="p-1.5 text-steel hover:text-emerald-600 rounded-md hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-colors"
                      >
                        <UserPlus size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(driver)}
                        title="Edit driver"
                        className="p-1.5 text-steel hover:text-signal rounded-md hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors"
                      >
                        <Edit2 size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteDriverTarget(driver)}
                        title="Delete driver"
                        className="p-1.5 text-steel hover:text-red-600 rounded-md hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Driver Open Loads Summary + Actions */}
                  <div
                    className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-800 flex flex-wrap items-center justify-between gap-2"
                    onClick={e => e.stopPropagation()}
                  >
                    <div className="text-xs">
                      <span className="font-bold text-ink dark:text-gray-100">{driverLoads.length}</span>{' '}
                      <span className="text-steel">open load{driverLoads.length !== 1 ? 's' : ''}</span>
                      {driverLoads.length > 0 && (
                        <span className="ml-2 font-semibold text-emerald-600">
                          ({formatCurrency(driverGross)})
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectActiveDriver(driver.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                          active
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-lane dark:bg-gray-800 text-ink dark:text-gray-200 border border-gray-200 dark:border-gray-700 hover:border-signal hover:text-signal'
                        }`}
                      >
                        {active ? 'Selected' : 'Set Active'}
                      </button>
                      <button
                        type="button"
                        disabled={driverLoads.length === 0}
                        onClick={() => handleGenerateInvoiceForDriver(driver)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold bg-signal text-white hover:bg-signal/90 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      >
                        <FileText size={12} />
                        Generate Invoice
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Selected Driver's Open Loads Table (Edit, Arrange & Generate Invoice) */}
      {selectedDriver && (
        <section className="bg-white dark:bg-gray-900 rounded-lg shadow-panel border border-gray-200 dark:border-gray-800">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-gray-100 dark:border-gray-800">
            <div>
              <h2 className="text-sm font-bold text-ink dark:text-gray-100">
                {formatCarrierDriverLabel(selectedDriver)} — Open Loads ({selectedDriverLoads.length})
              </h2>
              <p className="text-xs text-steel mt-0.5">
                Select specific loads to invoice only those (remaining loads stay here), or reassign a load&apos;s driver directly in the table. Uninvoiced total:{' '}
                <strong className="text-ink dark:text-gray-200">{formatCurrency(selectedDriverGross)}</strong>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {selectedDriverLoads.length > 1 && (
                <button
                  type="button"
                  onClick={handleSortByDate}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-semibold text-ink dark:text-gray-200 hover:border-signal hover:text-signal transition-colors"
                >
                  <ArrowUpDown size={13} />
                  Sort by Date
                </button>
              )}
              <button
                type="button"
                disabled={selectedDriverLoads.length === 0}
                onClick={() => handleGenerateInvoiceForDriver(selectedDriver, true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-signal text-white text-xs font-bold hover:bg-signal/90 disabled:opacity-40 disabled:cursor-not-allowed shadow-sm transition-colors"
              >
                <FileText size={14} />
                {selectedLoadIds.size > 0
                  ? `Generate Invoice (${selectedLoadIds.size} Selected — ${formatCurrency(selectedInvoiceTotal)})`
                  : `Generate Invoice (${selectedDriverLoads.length})`}
              </button>
            </div>
          </div>

          <div className="p-5">
            <LoadTable
              loads={selectedDriverLoads}
              savedCarriers={savedCarriers}
              savedDispatchers={savedDispatchers}
              companyDispatchPct={companyDispatchPct}
              onRemove={onRemoveLoad}
              onUpdate={onUpdateLoad}
              onMoveUp={id => handleMoveDriverLoad(id, -1)}
              onMoveDown={id => handleMoveDriverLoad(id, 1)}
              selectedLoadIds={selectedLoadIds}
              onToggleSelectLoad={toggleSelectLoad}
              onToggleSelectAll={toggleSelectAll}
            />
          </div>
        </section>
      )}

      <ConfirmModal
        open={Boolean(deleteDriverTarget)}
        title="Delete Driver?"
        message={`Are you sure you want to delete "${deleteDriverTarget?.carrierName || ''}" from your saved drivers?`}
        confirmLabel="Yes, Delete Driver"
        onConfirm={() => {
          if (deleteDriverTarget) onRemoveDriver(deleteDriverTarget.id);
          setDeleteDriverTarget(null);
        }}
        onCancel={() => setDeleteDriverTarget(null)}
      />
    </div>
  );
}
