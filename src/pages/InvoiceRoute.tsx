import { useMemo, useState, useEffect } from 'react';
import { flushSync } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useAppLoads, useAppSettings } from '../contexts/DataContext';
import { InvoicePage } from './InvoicePage';
import { generateInvoiceNumber, getCurrentWeekLabel, doesLoadMatchDriver, formatCarrierDriverLabel } from '../lib/calc';
import { saveInvoice } from '../lib/invoices';
import { printInvoice, downloadInvoicePDF } from '../lib/pdf';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, DollarSign, X } from 'lucide-react';

export function InvoiceRoute() {
  const { user } = useAuth();
  const { loads, markLoadsInvoiced } = useAppLoads();
  const { company, carrier, savedCarriers, saveCompany, loadSavedCarrier } = useAppSettings();
  const [searchParams] = useSearchParams();
  const driverParam = searchParams.get('driver');
  const loadsParam = searchParams.get('loads');
  const selectedLoadIdSet = useMemo(
    () => (loadsParam ? new Set(loadsParam.split(',').filter(Boolean)) : null),
    [loadsParam]
  );

  // Resolve default driver ID cleanly so we never mix multiple drivers' loads by accident
  const activeSavedDriver = useMemo(() => {
    const list = savedCarriers ?? [];
    if (driverParam) {
      const byParam = list.find(d => d.id === driverParam);
      if (byParam) return byParam;
    }
    if (carrier.carrierName) {
      const byActive = list.find(
        d => d.carrierName === carrier.carrierName && (d.mcNumber || '') === (carrier.mcNumber || '')
      );
      if (byActive) return byActive;
    }
    // Fallback to first driver that actually has open loads, else first saved driver
    const withLoads = list.find(d =>
      loads.some(l => l.driverId === d.id || (!l.driverId && l.driverName === d.carrierName))
    );
    return withLoads || list[0];
  }, [driverParam, savedCarriers, carrier, loads]);

  const [selectedDriverFilter, setSelectedDriverFilter] = useState<string>(
    driverParam || activeSavedDriver?.id || 'all'
  );

  useEffect(() => {
    if (driverParam) {
      setSelectedDriverFilter(driverParam);
    } else if (
      (!selectedDriverFilter || selectedDriverFilter === 'all') &&
      activeSavedDriver?.id
    ) {
      setSelectedDriverFilter(activeSavedDriver.id);
    }
  }, [driverParam, activeSavedDriver?.id]);

  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [showSaveConfirm, setShowSaveConfirm] = useState(false);
  const [pendingSaveResolve, setPendingSaveResolve] = useState<((v: boolean) => void) | null>(null);
  const [pendingAmount, setPendingAmount] = useState<number>(0);
  const [showPendingModal, setShowPendingModal] = useState(false);
  const [pendingInput, setPendingInput] = useState('');
  const [pendingModalResolve, setPendingModalResolve] = useState<((val: number) => void) | null>(null);

  const [invoiceNumber, setInvoiceNumber] = useState(() => generateInvoiceNumber());
  const invoiceDate = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const weekLabel = useMemo(() => getCurrentWeekLabel(), []);

  const activeDriver = useMemo(() => {
    if (selectedDriverFilter && selectedDriverFilter !== 'all') {
      const found = (savedCarriers ?? []).find(d => d.id === selectedDriverFilter);
      if (found) {
        return {
          carrierName: formatCarrierDriverLabel(found),
          carrierAddress: found.carrierAddress,
          mcNumber: found.mcNumber,
          carrierPhone: found.carrierPhone,
          dispatchPercentage: found.dispatchPercentage ?? company.dispatchPercentage ?? 10,
        };
      }
    }
    const matchingSaved = (savedCarriers ?? []).find(
      d => carrier.carrierName && d.carrierName === carrier.carrierName && (d.mcNumber || '') === (carrier.mcNumber || '')
    );
    return {
      ...carrier,
      dispatchPercentage: matchingSaved?.dispatchPercentage ?? carrier.dispatchPercentage ?? company.dispatchPercentage ?? 10,
    };
  }, [selectedDriverFilter, savedCarriers, carrier, company.dispatchPercentage]);

  const effectiveCompany = useMemo(
    () => ({
      ...company,
      dispatchPercentage: activeDriver.dispatchPercentage ?? company.dispatchPercentage ?? 10,
    }),
    [company, activeDriver.dispatchPercentage]
  );

  // Strictly filter loads belonging to the selected driver (and optional selected load IDs)
  const filteredLoads = useMemo(() => {
    let base = loads;
    if (selectedDriverFilter === 'all') {
      if ((savedCarriers ?? []).length === 0 && activeDriver.carrierName) {
        base = loads.filter(l => !l.driverName || l.driverName === activeDriver.carrierName);
      }
    } else {
      const target = (savedCarriers ?? []).find(d => d.id === selectedDriverFilter);
      if (target) {
        base = loads.filter(l => doesLoadMatchDriver(l, target, savedCarriers ?? []));
      }
    }
    if (selectedLoadIdSet && selectedLoadIdSet.size > 0) {
      base = base.filter(l => selectedLoadIdSet.has(l.id));
    }
    return base;
  }, [loads, selectedDriverFilter, savedCarriers, activeDriver.carrierName, selectedLoadIdSet]);

  const handleDriverFilterChange = async (driverId: string) => {
    setSelectedDriverFilter(driverId);
    if (driverId && driverId !== 'all') {
      await loadSavedCarrier(driverId);
    }
  };

  const askSaveConfirm = (): Promise<boolean> =>
    new Promise(resolve => {
      setPendingSaveResolve(() => resolve);
      setShowSaveConfirm(true);
    });

  const handleSaveYes = () => { setShowSaveConfirm(false); pendingSaveResolve?.(true);  setPendingSaveResolve(null); };
  const handleSaveNo  = () => { setShowSaveConfirm(false); pendingSaveResolve?.(false); setPendingSaveResolve(null); };

  const handleExport = async (mode: 'pdf' | 'print') => {
    // If user didn't already enter a pending amount in the toolbar, offer the modal
    let resolvedPending = pendingAmount;
    if (resolvedPending <= 0) {
      resolvedPending = await new Promise<number>(resolve => {
        setPendingInput('');
        setPendingModalResolve(() => resolve);
        setShowPendingModal(true);
      });
    }

    flushSync(() => {
      setPendingAmount(resolvedPending);
    });

    let savedInvoiceId: string | null = null;
    if (user && filteredLoads.length > 0) {
      const shouldSave = await askSaveConfirm();
      if (shouldSave) {
        setSaveStatus('saving');
        try {
          const savedInv = await saveInvoice(
            user.id,
            filteredLoads,
            effectiveCompany,
            activeDriver,
            invoiceNumber,
            invoiceDate,
            weekLabel,
            resolvedPending
          );
          savedInvoiceId = savedInv.id;
          setSaveStatus('saved');
          setTimeout(() => setSaveStatus('idle'), 4000);
        } catch {
          setSaveStatus('error');
          setTimeout(() => setSaveStatus('idle'), 4000);
        }
      }
    }

    // Export BEFORE clearing open loads from DOM so PDF/Print captures every load & pending balance
    if (mode === 'pdf') {
      await downloadInvoicePDF(invoiceNumber);
    } else {
      printInvoice(invoiceNumber);
    }

    if (savedInvoiceId) {
      await markLoadsInvoiced(filteredLoads.map(l => l.id), savedInvoiceId);
      setPendingAmount(0);
      setInvoiceNumber(generateInvoiceNumber());
    }
  };

  const handlePendingConfirm = () => {
    const val = Math.max(0, parseFloat(pendingInput) || 0);
    setShowPendingModal(false);
    if (pendingModalResolve) pendingModalResolve(val);
    setPendingModalResolve(null);
  };

  const handlePendingSkip = () => {
    setShowPendingModal(false);
    if (pendingModalResolve) pendingModalResolve(0);
    setPendingModalResolve(null);
  };

  const handleTemplateChange = async (templateId: string) => {
    await saveCompany({ ...company, templateId });
  };

  return (
    <>
      <InvoicePage
        loads={filteredLoads}
        company={effectiveCompany}
        carrier={activeDriver}
        savedCarriers={savedCarriers ?? []}
        selectedDriverFilter={selectedDriverFilter}
        onDriverFilterChange={handleDriverFilterChange}
        invoiceNumber={invoiceNumber}
        invoiceDate={invoiceDate}
        dueDate={dueDate}
        onDueDateChange={setDueDate}
        weekLabel={weekLabel}
        onPrint={() => handleExport('pdf')}
        onPhysicalPrint={() => handleExport('print')}
        onTemplateChange={handleTemplateChange}
        pendingAmount={pendingAmount}
        onPendingAmountChange={setPendingAmount}
      />

      {/* ── Save to History Confirmation Modal ── */}
      <AnimatePresence>
        {showSaveConfirm && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[1000] flex items-center justify-center p-4 no-print"
            style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(6px)' }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 20 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-md rounded-2xl overflow-hidden shadow-2xl"
              style={{ background: '#0d1f3c', border: '1px solid rgba(29,85,176,0.35)' }}
            >
              <div className="px-6 py-5">
                <div className="font-bold text-white text-base mb-1">Save to Carrier History?</div>
                <p className="text-sm mb-5" style={{ color: 'rgba(255,255,255,0.5)', lineHeight: 1.6 }}>
                  Save this invoice and <strong className="text-white">{filteredLoads.length} load{filteredLoads.length !== 1 ? 's' : ''}</strong> to{' '}
                  <strong className="text-white">{activeDriver.carrierName || 'carrier'}</strong> history so you can track them later.
                </p>
                <div className="flex gap-3">
                  <button onClick={handleSaveNo}
                    className="flex-1 py-2.5 rounded-xl text-sm font-semibold transition-all hover:bg-white/10"
                    style={{ color: 'rgba(255,255,255,0.5)', border: '1px solid rgba(255,255,255,0.1)' }}>
                    Export Only
                  </button>
                  <button onClick={handleSaveYes}
                    className="flex-1 py-2.5 rounded-xl text-sm font-bold text-white transition-all hover:opacity-90"
                    style={{ background: 'linear-gradient(135deg, #1d55b0, #2563eb)', boxShadow: '0 4px 16px rgba(29,85,176,0.4)' }}>
                    Save &amp; Export ✓
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Pending Amount Modal ── */}
      <AnimatePresence>
        {showPendingModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[999] flex items-center justify-center p-4 no-print"
            style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(6px)' }}
            onClick={handlePendingSkip}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 20 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              onClick={e => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl overflow-hidden shadow-2xl"
              style={{ background: '#0d1f3c', border: '1px solid rgba(29,85,176,0.35)' }}
            >
              {/* Modal header */}
              <div className="flex items-center justify-between px-6 py-4 border-b" style={{ borderColor: 'rgba(29,85,176,0.25)' }}>
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: 'rgba(245,158,11,0.15)', border: '1px solid rgba(245,158,11,0.3)' }}>
                    <AlertCircle size={18} style={{ color: '#f59e0b' }} />
                  </div>
                  <div>
                    <div className="font-bold text-white text-sm">Any Pending Amount?</div>
                    <div className="text-[11px]" style={{ color: 'rgba(255,255,255,0.4)' }}>For {activeDriver.carrierName || 'this carrier'}</div>
                  </div>
                </div>
                <button onClick={handlePendingSkip} className="text-white/40 hover:text-white/80 transition-colors">
                  <X size={18} />
                </button>
              </div>

              {/* Modal body */}
              <div className="px-6 py-5 space-y-4">
                <p className="text-sm" style={{ color: 'rgba(255,255,255,0.55)', lineHeight: 1.6 }}>
                  Does <strong className="text-white">{activeDriver.carrierName || 'this carrier'}</strong> have any previous unpaid balance that should appear on this invoice?
                </p>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-widest mb-1.5" style={{ color: 'rgba(255,255,255,0.4)' }}>Pending Amount ($)</label>
                  <div className="relative">
                    <DollarSign size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'rgba(255,255,255,0.3)' }} />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0.00 — leave empty if none"
                      value={pendingInput}
                      onChange={e => setPendingInput(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && handlePendingConfirm()}
                      autoFocus
                      className="w-full pl-8 pr-4 py-3 rounded-xl text-sm text-white font-medium focus:outline-none transition-all"
                      style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(29,85,176,0.4)' }}
                    />
                  </div>
                </div>

                {parseFloat(pendingInput) > 0 && (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium" style={{ background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.25)', color: '#fcd34d' }}>
                    <AlertCircle size={12} />
                    ${parseFloat(pendingInput).toFixed(2)} will be added to the invoice total due
                  </div>
                )}
              </div>

              {/* Modal footer */}
              <div className="flex items-center gap-3 px-6 pb-5">
                <button
                  onClick={handlePendingSkip}
                  className="flex-1 py-2.5 rounded-xl text-sm font-semibold transition-all hover:bg-white/10"
                  style={{ color: 'rgba(255,255,255,0.5)', border: '1px solid rgba(255,255,255,0.1)' }}
                >
                  No Pending — Skip
                </button>
                <button
                  onClick={handlePendingConfirm}
                  className="flex-1 py-2.5 rounded-xl text-sm font-bold text-white transition-all hover:opacity-90"
                  style={{ background: 'linear-gradient(135deg, #1d55b0, #2563eb)', boxShadow: '0 4px 16px rgba(29,85,176,0.4)' }}
                >
                  {parseFloat(pendingInput) > 0 ? `Add $${parseFloat(pendingInput).toFixed(2)} & Continue` : 'Continue Without Pending'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Save Confirmation Toast */}
      {saveStatus !== 'idle' && (
        <div className="fixed bottom-6 right-6 z-50 no-print animate-fade-in">
          {saveStatus === 'saving' && (
            <div className="bg-ink text-white px-5 py-3 rounded-xl shadow-panel flex items-center gap-3 text-sm font-medium">
              <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              Saving to {activeDriver.carrierName || 'carrier'} history...
            </div>
          )}
          {saveStatus === 'saved' && (
            <div className="bg-emerald-600 text-white px-5 py-3 rounded-xl shadow-panel flex items-center gap-3 text-sm font-medium">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" /></svg>
              {filteredLoads.length} load(s) saved to {activeDriver.carrierName || 'carrier'} history!
            </div>
          )}
          {saveStatus === 'error' && (
            <div className="bg-red-600 text-white px-5 py-3 rounded-xl shadow-panel flex items-center gap-3 text-sm font-medium">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" /></svg>
              Failed to save — check console for details
            </div>
          )}
        </div>
      )}
    </>
  );
}
