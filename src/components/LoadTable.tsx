import { useState } from 'react';
import { Trash2, Edit2, Check, X, Sparkles, FileInput, Truck, UserCheck, ArrowUp, ArrowDown, BookmarkCheck, FileText } from 'lucide-react';
import type { Load, SavedCarrier, Dispatcher } from '../types';
import { formatCurrency, formatDate, formatCarrierDriverLabel } from '../lib/calc';
import { ConfirmModal } from './ConfirmModal';

interface LoadTableProps {
  loads: Load[];
  savedCarriers?: SavedCarrier[];
  savedDispatchers?: Dispatcher[];
  companyDispatchPct?: number;
  onRemove: (id: string) => void;
  onUpdate?: (id: string, updates: Partial<Load>) => void;
  onMoveUp?: (id: string) => void;
  onMoveDown?: (id: string) => void;
  onSaveToRecord?: (load: Load) => void;
  onGenerateInvoice?: (load: Load) => void;
  selectedLoadIds?: Set<string>;
  onToggleSelectLoad?: (id: string) => void;
  onToggleSelectAll?: () => void;
}

export function LoadTable({
  loads,
  savedCarriers = [],
  savedDispatchers = [],
  companyDispatchPct = 10,
  onRemove,
  onUpdate,
  onMoveUp,
  onMoveDown,
  onSaveToRecord,
  onGenerateInvoice,
  selectedLoadIds,
  onToggleSelectLoad,
  onToggleSelectAll,
}: LoadTableProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<Load>>({});
  const [deleteTarget, setDeleteTarget] = useState<Load | null>(null);

  const startEditing = (load: Load) => {
    setEditingId(load.id);
    setEditForm({ ...load });
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditForm({});
  };

  const saveEditing = (id: string) => {
    if (onUpdate) {
      onUpdate(id, editForm);
    }
    setEditingId(null);
    setEditForm({});
  };

  if (loads.length === 0) {
    return (
      <div className="text-center py-14 text-steel text-sm bg-lane/60 rounded-lg border border-dashed border-steel/20">
        <div className="text-base mb-1">No active loads</div>
        <div className="text-xs text-steel/60">Upload a rate confirmation or enter a load manually to get started.</div>
      </div>
    );
  }

  return (
    <>
      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="text-[11px] font-semibold uppercase tracking-wider text-steel bg-lane border-b border-gray-200">
              {onToggleSelectLoad && (
                <th className="px-3 py-3.5 text-center w-10">
                  <input
                    type="checkbox"
                    checked={Boolean(loads.length > 0 && selectedLoadIds && loads.every(l => selectedLoadIds.has(l.id)))}
                    onChange={() => onToggleSelectAll?.()}
                    title="Select all loads"
                    className="rounded border-gray-300 text-signal focus:ring-signal cursor-pointer"
                  />
                </th>
              )}
              <th className="px-4 py-3.5 text-left">Load Info</th>
              <th className="px-4 py-3.5 text-left">Broker</th>
              <th className="px-4 py-3.5 text-left">Driver / Disp.</th>
              <th className="px-4 py-3.5 text-left">Pickup Date</th>
              <th className="px-4 py-3.5 text-left">Route</th>
              <th className="px-4 py-3.5 text-right">Gross Pay</th>
              <th className="px-4 py-3.5 text-right w-24">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loads.map((load, idx) => {
              const isEditing = editingId === load.id;
              const isExtracted = load.source === 'extract';
              const canReorder = Boolean(onMoveUp && onMoveDown) && loads.length > 1;
              const route = load.originCity && load.destinationCity
                ? `${load.originCity}, ${load.originState} → ${load.destinationCity}, ${load.destinationState}`
                : '—';

              if (isEditing) {
                return (
                  <tr key={load.id} className="bg-blue-50/50">
                    {onToggleSelectLoad && (
                      <td className="px-3 py-2 text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedLoadIds?.has(load.id))}
                          onChange={() => onToggleSelectLoad(load.id)}
                          className="rounded border-gray-300 text-signal focus:ring-signal cursor-pointer"
                        />
                      </td>
                    )}
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        value={editForm.loadNumber || ''}
                        onChange={(e) => setEditForm(prev => ({ ...prev, loadNumber: e.target.value }))}
                        className="w-full bg-white border border-signal/40 rounded-lg px-2.5 py-1.5 text-xs text-ink font-mono focus:outline-none focus:ring-2 focus:ring-signal/30"
                        placeholder="Load #"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        value={editForm.brokerName || ''}
                        onChange={(e) => setEditForm(prev => ({ ...prev, brokerName: e.target.value }))}
                        className="w-full bg-white border border-signal/40 rounded-lg px-2.5 py-1.5 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-signal/30"
                        placeholder="Broker Name"
                      />
                    </td>
                    <td className="px-3 py-2 space-y-1">
                      <select
                        value={editForm.driverId || ''}
                        onChange={(e) => {
                          const d = savedCarriers.find(c => c.id === e.target.value);
                          setEditForm(prev => ({
                            ...prev,
                            driverId: d?.id,
                            driverName: d ? formatCarrierDriverLabel(d) : undefined,
                            companyDispatchPct: d?.dispatchPercentage ?? prev.companyDispatchPct ?? companyDispatchPct,
                          }));
                        }}
                        className="w-full bg-white border border-signal/40 rounded-lg px-2 py-1 text-[11px] text-ink"
                      >
                        <option value="">Driver (None)</option>
                        {savedCarriers.map(c => (
                          <option key={c.id} value={c.id}>{formatCarrierDriverLabel(c)}</option>
                        ))}
                      </select>
                      <select
                        value={editForm.dispatcherId || ''}
                        onChange={(e) => {
                          const d = savedDispatchers.find(x => x.id === e.target.value);
                          setEditForm(prev => ({
                            ...prev,
                            dispatcherId: d?.id,
                            dispatcherName: d?.name,
                            dispatcherCommissionPct: d?.commissionPercentage,
                            companyDispatchPct: prev.companyDispatchPct ?? companyDispatchPct,
                          }));
                        }}
                        className="w-full bg-white border border-signal/40 rounded-lg px-2 py-1 text-[11px] text-ink"
                      >
                        <option value="">Dispatcher (None)</option>
                        {savedDispatchers.map(d => (
                          <option key={d.id} value={d.id}>{d.name} ({d.commissionPercentage}%)</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="date"
                        value={editForm.pickupDate || ''}
                        onChange={(e) => setEditForm(prev => ({ ...prev, pickupDate: e.target.value }))}
                        className="w-full bg-white border border-signal/40 rounded-lg px-2.5 py-1.5 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-signal/30"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <div className="grid grid-cols-4 gap-1">
                        <input
                          type="text"
                          placeholder="Orig City"
                          value={editForm.originCity || ''}
                          onChange={(e) => setEditForm(prev => ({ ...prev, originCity: e.target.value }))}
                          className="bg-white border border-signal/40 rounded-lg px-2 py-1.5 text-[11px] text-ink focus:outline-none focus:ring-2 focus:ring-signal/30"
                        />
                        <input
                          type="text"
                          placeholder="ST"
                          value={editForm.originState || ''}
                          onChange={(e) => setEditForm(prev => ({ ...prev, originState: e.target.value.toUpperCase() }))}
                          className="bg-white border border-signal/40 rounded-lg px-2 py-1.5 text-[11px] text-ink uppercase focus:outline-none focus:ring-2 focus:ring-signal/30"
                        />
                        <input
                          type="text"
                          placeholder="Dest City"
                          value={editForm.destinationCity || ''}
                          onChange={(e) => setEditForm(prev => ({ ...prev, destinationCity: e.target.value }))}
                          className="bg-white border border-signal/40 rounded-lg px-2 py-1.5 text-[11px] text-ink focus:outline-none focus:ring-2 focus:ring-signal/30"
                        />
                        <input
                          type="text"
                          placeholder="ST"
                          value={editForm.destinationState || ''}
                          onChange={(e) => setEditForm(prev => ({ ...prev, destinationState: e.target.value.toUpperCase() }))}
                          className="bg-white border border-signal/40 rounded-lg px-2 py-1.5 text-[11px] text-ink uppercase focus:outline-none focus:ring-2 focus:ring-signal/30"
                        />
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <input
                        type="number"
                        step="0.01"
                        value={editForm.grossAmount ?? ''}
                        onChange={(e) => setEditForm(prev => ({ ...prev, grossAmount: Number(e.target.value) || 0 }))}
                        className="w-28 bg-white border border-signal/40 rounded-lg px-2.5 py-1.5 text-xs text-ink text-right font-mono font-bold focus:outline-none focus:ring-2 focus:ring-signal/30"
                        placeholder="0.00"
                      />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => saveEditing(load.id)}
                          className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition-colors shadow-sm"
                          title="Save Changes"
                        >
                          <Check size={14} />
                        </button>
                        <button
                          onClick={cancelEditing}
                          className="p-1.5 rounded-lg bg-gray-200 text-gray-700 hover:bg-gray-300 transition-colors"
                          title="Cancel Editing"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              }

              return (
                <tr key={load.id} className="hover:bg-blue-50/40 transition-colors duration-100">
                  {onToggleSelectLoad && (
                    <td className="px-3 py-3.5 text-center">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedLoadIds?.has(load.id))}
                        onChange={() => onToggleSelectLoad(load.id)}
                        className="rounded border-gray-300 text-signal focus:ring-signal cursor-pointer"
                      />
                    </td>
                  )}
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-ink text-sm">
                        {load.loadNumber || '—'}
                      </span>
                      {isExtracted ? (
                        <span className="flex items-center gap-0.5 text-[9px] font-bold bg-blue-50 border border-blue-200 text-blue-700 px-1.5 py-0.5 rounded" title="Auto-extracted via AI">
                          <Sparkles size={8} /> AI
                        </span>
                      ) : (
                        <span className="flex items-center gap-0.5 text-[9px] font-bold bg-gray-100 border border-gray-200 text-gray-600 px-1.5 py-0.5 rounded" title="Manually entered">
                          <FileInput size={8} /> Manual
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-ink font-medium">{load.brokerName || '—'}</td>
                  <td className="px-4 py-3.5">
                    <div className="space-y-1 text-xs">
                      {savedCarriers.length > 0 && onUpdate ? (
                        <select
                          value={load.driverId || savedCarriers.find(c => formatCarrierDriverLabel(c) === load.driverName || c.carrierName === load.driverName)?.id || ''}
                          onChange={(e) => {
                            const d = savedCarriers.find(c => c.id === e.target.value);
                            onUpdate(load.id, {
                              driverId: d?.id,
                              driverName: d ? formatCarrierDriverLabel(d) : undefined,
                              companyDispatchPct: d?.dispatchPercentage ?? load.companyDispatchPct ?? companyDispatchPct,
                            });
                          }}
                          title="Reassign driver"
                          className="max-w-[190px] bg-white border border-gray-200 hover:border-signal/60 rounded-md px-2 py-1 text-xs font-medium text-ink focus:outline-none focus:ring-2 focus:ring-signal/20"
                        >
                          <option value="">Unassigned Driver</option>
                          {savedCarriers.map(c => (
                            <option key={c.id} value={c.id}>{formatCarrierDriverLabel(c)}</option>
                          ))}
                        </select>
                      ) : load.driverName ? (
                        <div className="inline-flex items-center gap-1 text-ink font-medium">
                          <Truck size={11} className="text-signal shrink-0" />
                          <span>{load.driverName}</span>
                        </div>
                      ) : (
                        <span className="text-steel/50">No driver</span>
                      )}
                      {load.dispatcherName && (
                        <div className="flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
                          <UserCheck size={11} className="shrink-0" />
                          <span>{load.dispatcherName}</span>
                          {load.dispatcherCommissionPct !== undefined && (
                            <span className="px-1 py-0.2 bg-emerald-50 border border-emerald-200 rounded text-[10px]">
                              {load.dispatcherCommissionPct}%
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-road text-sm">{formatDate(load.pickupDate)}</td>
                  <td className="px-4 py-3.5 text-road text-sm">{route}</td>
                  <td className="px-4 py-3.5 text-right font-mono font-semibold text-ink text-sm">
                    {formatCurrency(load.grossAmount)}
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <div className="flex items-center justify-end gap-1">
                      {canReorder && (
                        <>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => onMoveUp?.(load.id)}
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-steel hover:text-signal hover:bg-blue-50 disabled:opacity-25 disabled:pointer-events-none transition-colors"
                            title="Move up"
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            disabled={idx === loads.length - 1}
                            onClick={() => onMoveDown?.(load.id)}
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-steel hover:text-signal hover:bg-blue-50 disabled:opacity-25 disabled:pointer-events-none transition-colors"
                            title="Move down"
                          >
                            <ArrowDown size={13} />
                          </button>
                        </>
                      )}
                      {onSaveToRecord && (
                        <button
                          type="button"
                          onClick={() => onSaveToRecord(load)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-600 hover:text-white text-[11px] font-semibold transition-colors whitespace-nowrap"
                          title="Save to Driver & Dispatcher record"
                        >
                          <BookmarkCheck size={12} />
                          Save to Record
                        </button>
                      )}
                      {onGenerateInvoice && (
                        <button
                          type="button"
                          onClick={() => onGenerateInvoice(load)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 text-signal border border-blue-200 hover:bg-signal hover:text-white text-[11px] font-semibold transition-colors whitespace-nowrap"
                          title="Generate Invoice directly"
                        >
                          <FileText size={12} />
                          Generate Invoice
                        </button>
                      )}
                      {onUpdate && (
                        <button
                          onClick={() => startEditing(load)}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-steel hover:text-signal hover:bg-blue-50 transition-colors"
                          title="Edit load details"
                        >
                          <Edit2 size={13} />
                        </button>
                      )}
                      <button
                        onClick={() => setDeleteTarget(load)}
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-steel hover:text-red-600 hover:bg-red-50 transition-colors"
                        title="Remove load"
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

      {/* Mobile Card Layout */}
      <div className="md:hidden space-y-2.5">
        {loads.map((load, idx) => {
          const isEditing = editingId === load.id;
          const isExtracted = load.source === 'extract';
          const canReorder = Boolean(onMoveUp && onMoveDown) && loads.length > 1;
          const route = load.originCity && load.destinationCity
            ? `${load.originCity}, ${load.originState} → ${load.destinationCity}, ${load.destinationState}`
            : '—';

          if (isEditing) {
            return (
              <div key={load.id} className="bg-blue-50/50 border border-signal/30 rounded-lg p-4 shadow-card space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-signal">Editing Load Details</span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => saveEditing(load.id)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold flex items-center gap-1"
                    >
                      <Check size={12} /> Save
                    </button>
                    <button
                      onClick={cancelEditing}
                      className="px-2.5 py-1 rounded-lg bg-gray-200 text-gray-700 text-xs font-bold flex items-center gap-1"
                    >
                      <X size={12} /> Cancel
                    </button>
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <div>
                    <label className="block text-[10px] font-bold text-steel uppercase mb-0.5">Load #</label>
                    <input
                      type="text"
                      value={editForm.loadNumber || ''}
                      onChange={(e) => setEditForm(prev => ({ ...prev, loadNumber: e.target.value }))}
                      className="w-full bg-white border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs text-ink font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-steel uppercase mb-0.5">Broker Name</label>
                    <input
                      type="text"
                      value={editForm.brokerName || ''}
                      onChange={(e) => setEditForm(prev => ({ ...prev, brokerName: e.target.value }))}
                      className="w-full bg-white border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs text-ink"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-steel uppercase mb-0.5">Pickup Date</label>
                      <input
                        type="date"
                        value={editForm.pickupDate || ''}
                        onChange={(e) => setEditForm(prev => ({ ...prev, pickupDate: e.target.value }))}
                        className="w-full bg-white border border-gray-300 rounded-lg px-2 py-1.5 text-xs text-ink"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-steel uppercase mb-0.5">Gross Pay ($)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={editForm.grossAmount ?? ''}
                        onChange={(e) => setEditForm(prev => ({ ...prev, grossAmount: Number(e.target.value) || 0 }))}
                        className="w-full bg-white border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-ink"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-steel uppercase mb-0.5">Route (Origin → Destination)</label>
                    <div className="grid grid-cols-4 gap-1">
                      <input
                        type="text"
                        placeholder="Orig City"
                        value={editForm.originCity || ''}
                        onChange={(e) => setEditForm(prev => ({ ...prev, originCity: e.target.value }))}
                        className="bg-white border border-gray-300 rounded-lg px-2 py-1 text-[11px]"
                      />
                      <input
                        type="text"
                        placeholder="ST"
                        value={editForm.originState || ''}
                        onChange={(e) => setEditForm(prev => ({ ...prev, originState: e.target.value.toUpperCase() }))}
                        className="bg-white border border-gray-300 rounded-lg px-2 py-1 text-[11px] uppercase"
                      />
                      <input
                        type="text"
                        placeholder="Dest City"
                        value={editForm.destinationCity || ''}
                        onChange={(e) => setEditForm(prev => ({ ...prev, destinationCity: e.target.value }))}
                        className="bg-white border border-gray-300 rounded-lg px-2 py-1 text-[11px]"
                      />
                      <input
                        type="text"
                        placeholder="ST"
                        value={editForm.destinationState || ''}
                        onChange={(e) => setEditForm(prev => ({ ...prev, destinationState: e.target.value.toUpperCase() }))}
                        className="bg-white border border-gray-300 rounded-lg px-2 py-1 text-[11px] uppercase"
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          }

          return (
            <div key={load.id} className="bg-white border border-gray-200 rounded-lg p-4 shadow-card space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-ink text-sm">
                    {load.loadNumber || '—'}
                  </span>
                  {isExtracted ? (
                    <span className="flex items-center gap-0.5 text-[9px] font-bold bg-blue-50 border border-blue-200 text-blue-700 px-1.5 py-0.5 rounded">
                      <Sparkles size={8} /> AI
                    </span>
                  ) : (
                    <span className="flex items-center gap-0.5 text-[9px] font-bold bg-gray-100 border border-gray-200 text-gray-600 px-1.5 py-0.5 rounded">
                      <FileInput size={8} /> Manual
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  {canReorder && (
                    <>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onMoveUp?.(load.id)}
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-steel hover:text-signal hover:bg-blue-50 disabled:opacity-25 disabled:pointer-events-none transition-colors"
                        title="Move up"
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        disabled={idx === loads.length - 1}
                        onClick={() => onMoveDown?.(load.id)}
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-steel hover:text-signal hover:bg-blue-50 disabled:opacity-25 disabled:pointer-events-none transition-colors"
                        title="Move down"
                      >
                        <ArrowDown size={13} />
                      </button>
                    </>
                  )}
                  {onUpdate && (
                    <button
                      onClick={() => startEditing(load)}
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-steel hover:text-signal hover:bg-blue-50 transition-colors"
                      title="Edit load"
                    >
                      <Edit2 size={13} />
                    </button>
                  )}
                  <button
                    onClick={() => setDeleteTarget(load)}
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-steel hover:text-red-600 hover:bg-red-50 transition-colors"
                    title="Remove load"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-y-2 text-xs">
                <div>
                  <div className="text-[10px] font-semibold text-steel uppercase tracking-wider mb-0.5">Broker</div>
                  <div className="text-ink font-medium">{load.brokerName || '—'}</div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-semibold text-steel uppercase tracking-wider mb-0.5">Gross Pay</div>
                  <div className="text-ink font-semibold font-mono">{formatCurrency(load.grossAmount)}</div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold text-steel uppercase tracking-wider mb-0.5">Pickup</div>
                  <div className="text-road">{formatDate(load.pickupDate)}</div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-semibold text-steel uppercase tracking-wider mb-0.5">Route</div>
                  <div className="text-road truncate">{route}</div>
                </div>
                {(load.driverName || load.dispatcherName) && (
                  <div className="col-span-2 flex flex-wrap items-center gap-2 pt-1 border-t border-gray-100">
                    {load.driverName && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink">
                        <Truck size={11} className="text-signal" /> {load.driverName}
                      </span>
                    )}
                    {load.dispatcherName && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                        <UserCheck size={11} /> {load.dispatcherName}
                        {load.dispatcherCommissionPct !== undefined ? ` (${load.dispatcherCommissionPct}%)` : ''}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {(onSaveToRecord || onGenerateInvoice) && (
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-100">
                  {onSaveToRecord && (
                    <button
                      type="button"
                      onClick={() => onSaveToRecord(load)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-600 hover:text-white text-xs font-semibold transition-colors"
                    >
                      <BookmarkCheck size={13} />
                      Save to Record
                    </button>
                  )}
                  {onGenerateInvoice && (
                    <button
                      type="button"
                      onClick={() => onGenerateInvoice(load)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 text-signal border border-blue-200 hover:bg-signal hover:text-white text-xs font-semibold transition-colors"
                    >
                      <FileText size={13} />
                      Generate Invoice
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Load?"
        message={`Are you sure you want to delete Load #${deleteTarget?.loadNumber || 'this load'}? This will remove it from your records.`}
        confirmLabel="Yes, Delete Load"
        onConfirm={() => {
          if (deleteTarget) onRemove(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </>
  );
}
