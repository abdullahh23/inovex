import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import type { Load, SavedCarrier, Dispatcher } from '../../types';

interface ManualLoadModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (load: Omit<Load, 'id'>) => Promise<unknown> | void;
  savedCarriers?: SavedCarrier[];
  savedDispatchers?: Dispatcher[];
  defaultDriverId?: string;
  defaultDispatcherId?: string;
  companyDispatchPct?: number;
}

const empty = {
  loadNumber: '',
  brokerName: '',
  pickupDate: '',
  grossAmount: 0,
  originCity: '',
  originState: '',
  destinationCity: '',
  destinationState: '',
};

export function ManualLoadModal({
  open,
  onClose,
  onSubmit,
  savedCarriers = [],
  savedDispatchers = [],
  defaultDriverId = '',
  defaultDispatcherId = '',
  companyDispatchPct = 10,
}: ManualLoadModalProps) {
  const [form, setForm] = useState(empty);
  const [driverId, setDriverId] = useState(defaultDriverId);
  const [dispatcherId, setDispatcherId] = useState(defaultDispatcherId);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDriverId(defaultDriverId);
      setDispatcherId(defaultDispatcherId);
      setError(null);
    }
  }, [open, defaultDriverId, defaultDispatcherId]);

  const set = (k: keyof typeof empty) => (v: string) => {
    setForm(prev => ({ ...prev, [k]: k === 'grossAmount' ? Number(v) || 0 : v }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.loadNumber.trim()) {
      setError('Load number is required.');
      return;
    }
    const driver = savedCarriers.find(d => d.id === driverId);
    const dispatcher = savedDispatchers.find(d => d.id === dispatcherId);
    const driverPct = driver?.dispatchPercentage ?? companyDispatchPct;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({
        ...form,
        ...(driver ? { driverId: driver.id, driverName: driver.carrierName, companyDispatchPct: driverPct } : {}),
        ...(dispatcher
          ? {
              dispatcherId: dispatcher.id,
              dispatcherName: dispatcher.name,
              dispatcherCommissionPct: dispatcher.commissionPercentage,
              companyDispatchPct: driverPct,
            }
          : {}),
      });
      setForm(empty);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save load. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const field = (label: string, key: keyof typeof empty, type = 'text', placeholder = '') => (
    <div>
      <label className="block text-xxs font-bold text-steel uppercase tracking-widest mb-1.5">{label}</label>
      <input
        type={type}
        value={key === 'grossAmount' ? (form.grossAmount || '') : form[key]}
        onChange={e => set(key)(e.target.value)}
        placeholder={placeholder}
        className="w-full border border-steel/20 rounded-xl px-4 py-2.5 text-sm text-ink bg-white focus:outline-none focus:ring-4 focus:ring-signal/10 focus:border-signal/70 transition-all placeholder:text-steel/45"
      />
    </div>
  );

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.4 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-slate-900 z-40"
            onClick={onClose}
          />

          {/* Modal Card */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{ duration: 0.25 }}
            className="bg-white rounded-2xl shadow-panel w-full max-w-lg p-6 relative z-50 border border-steel/10"
            onClick={e => e.stopPropagation()}
          >
            {/* Close Button */}
            <button
              onClick={onClose}
              className="absolute right-4 top-4 text-steel hover:text-ink w-8 h-8 rounded-full flex items-center justify-center hover:bg-lane transition-all"
            >
              <X size={16} />
            </button>

            <h2 className="text-lg font-bold text-ink">Manual Load Entry</h2>
            <p className="text-steel text-xs mt-1 mb-5">Enter billing details to record the completed weekly load.</p>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                {field('Load #', 'loadNumber', 'text', 'e.g. 500392')}
                {field('Broker Name', 'brokerName', 'text', 'e.g. C.H. Robinson')}
                {field('Pickup Date', 'pickupDate', 'date')}
                {field('Gross Amount', 'grossAmount', 'number', 'e.g. 2400')}
                {field('Origin City', 'originCity', 'text', 'Chicago')}
                {field('Origin State', 'originState', 'text', 'IL')}
                {field('Destination City', 'destinationCity', 'text', 'Miami')}
                {field('Destination State', 'destinationState', 'text', 'FL')}

                {savedCarriers.length > 0 && (
                  <div>
                    <label className="block text-xxs font-bold text-steel uppercase tracking-widest mb-1.5">Driver</label>
                    <select
                      value={driverId}
                      onChange={e => setDriverId(e.target.value)}
                      className="w-full border border-steel/20 rounded-xl px-3 py-2.5 text-sm text-ink bg-white focus:outline-none focus:border-signal/70"
                    >
                      <option value="">Select Driver</option>
                      {savedCarriers.map(d => (
                        <option key={d.id} value={d.id}>{d.carrierName}</option>
                      ))}
                    </select>
                  </div>
                )}

                {savedDispatchers.length > 0 && (
                  <div>
                    <label className="block text-xxs font-bold text-steel uppercase tracking-widest mb-1.5">Dispatcher</label>
                    <select
                      value={dispatcherId}
                      onChange={e => setDispatcherId(e.target.value)}
                      className="w-full border border-steel/20 rounded-xl px-3 py-2.5 text-sm text-ink bg-white focus:outline-none focus:border-signal/70"
                    >
                      <option value="">Select Dispatcher</option>
                      {savedDispatchers.map(d => (
                        <option key={d.id} value={d.id}>{d.name} ({d.commissionPercentage}%)</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {error && (
                <p className="text-red-600 text-xs font-semibold bg-red-50 p-2.5 rounded-lg border border-red-200 animate-fade-in">
                  {error}
                </p>
              )}

              <div className="flex gap-3 justify-end pt-4 border-t border-steel/10">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 text-xs font-semibold text-steel hover:text-ink hover:bg-lane rounded-xl transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 bg-signal text-white rounded-xl text-xs font-bold hover:bg-signal/90 disabled:opacity-50 shadow-sm transition-all"
                >
                  {submitting ? 'Saving...' : 'Add Load Item'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
