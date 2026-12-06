import { Printer, LayoutTemplate, Download, CalendarClock, Truck, DollarSign } from 'lucide-react';
import { InvoiceTemplate } from '../templates/InvoiceTemplate';
import type { Load, CompanySettings, CarrierSettings, SavedCarrier } from '../types';

interface InvoicePageProps {
  loads: Load[];
  company: CompanySettings;
  carrier: CarrierSettings;
  savedCarriers?: SavedCarrier[];
  selectedDriverFilter?: string;
  onDriverFilterChange?: (driverId: string) => void;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string;
  onDueDateChange: (date: string) => void;
  weekLabel: string;
  onPrint: () => void;
  onPhysicalPrint?: () => void;
  onTemplateChange?: (templateId: string) => void;
  pendingAmount?: number;
  onPendingAmountChange?: (amount: number) => void;
}

export function InvoicePage({
  loads,
  company,
  carrier,
  savedCarriers = [],
  selectedDriverFilter = '',
  onDriverFilterChange,
  invoiceNumber,
  invoiceDate,
  dueDate,
  onDueDateChange,
  weekLabel,
  onPrint,
  onPhysicalPrint,
  onTemplateChange,
  pendingAmount = 0,
  onPendingAmountChange,
}: InvoicePageProps) {
  const currentTemplate = company.templateId || 'classic';

  const templates = [
    { id: 'classic', name: 'Corporate Classic' },
    { id: 'modern', name: 'Modern Minimalist' },
    { id: 'cargo', name: 'Executive Cargo' },
    { id: 'teal', name: 'Emerald Steel' },
  ];

  return (
    <div className="space-y-6">
      {/* Action Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4 rounded-lg shadow-card no-print">
        <div>
          <h1 className="text-xl font-bold text-ink">Invoice Statements</h1>
          <p className="text-steel text-xs mt-0.5">Customize, preview, and export invoices per driver.</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Driver Selector (strictly filters loads & fills Bill To) */}
          {savedCarriers.length > 0 && onDriverFilterChange && (
            <div className="flex items-center gap-2 bg-lane dark:bg-gray-800 border border-gray-200 dark:border-gray-700 px-3 py-1.5 rounded-lg">
              <Truck size={16} className="text-signal" />
              <select
                value={selectedDriverFilter}
                onChange={e => onDriverFilterChange(e.target.value)}
                className="bg-transparent text-xs font-semibold text-ink dark:text-gray-200 focus:outline-none cursor-pointer pr-2"
              >
                {savedCarriers.map(d => (
                  <option key={d.id} value={d.id}>
                    {d.carrierName}{d.mcNumber ? ` (${d.mcNumber})` : ''} — {d.dispatchPercentage ?? 10}%
                  </option>
                ))}
                <option value="all">All Open Loads (Combined)</option>
              </select>
            </div>
          )}

          {/* Template Switcher */}
          <div className="flex items-center gap-2 bg-lane dark:bg-gray-800 border border-gray-200 dark:border-gray-700 px-3 py-1.5 rounded-lg">
            <LayoutTemplate size={16} className="text-signal" />
            <select
              value={currentTemplate}
              onChange={e => onTemplateChange?.(e.target.value)}
              className="bg-transparent text-xs font-semibold text-ink dark:text-gray-200 focus:outline-none cursor-pointer pr-2"
            >
              {templates.map(t => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          {/* Pending Balance Input */}
          {onPendingAmountChange && (
            <div className="flex items-center gap-1.5 bg-lane dark:bg-gray-800 border border-gray-200 dark:border-gray-700 px-3 py-1.5 rounded-lg">
              <DollarSign size={14} className="text-amber-600 shrink-0" />
              <span className="text-[10px] font-semibold text-steel whitespace-nowrap">Pending:</span>
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder="0.00"
                value={pendingAmount > 0 ? pendingAmount : ''}
                onChange={e => onPendingAmountChange(Math.max(0, parseFloat(e.target.value) || 0))}
                className="w-20 bg-transparent text-xs font-semibold text-ink dark:text-gray-200 focus:outline-none"
              />
            </div>
          )}

          {/* Due Date Picker */}
          <div className="flex items-center gap-2 bg-lane dark:bg-gray-800 border border-gray-200 dark:border-gray-700 px-3 py-1.5 rounded-lg">
            <CalendarClock size={16} className="text-signal shrink-0" />
            <span className="text-[10px] font-semibold text-steel whitespace-nowrap">Due:</span>
            <input
              type="date"
              value={dueDate}
              onChange={e => onDueDateChange(e.target.value)}
              className="bg-transparent text-xs font-semibold text-ink dark:text-gray-200 focus:outline-none cursor-pointer"
            />
          </div>

          {/* Save PDF — auto-downloads as INV-xxx.pdf */}
          <button
            onClick={onPrint}
            className="flex items-center gap-2 bg-signal text-white px-5 py-2.5 rounded-xl font-semibold hover:bg-signal/90 shadow-sm transition-colors text-xs"
          >
            <Download size={15} />
            Save PDF
          </button>

          {/* Physical Print */}
          <button
            onClick={onPhysicalPrint || onPrint}
            title="Save & print to physical printer"
            className="flex items-center gap-2 px-4 py-2.5 bg-ink text-white rounded-xl font-semibold text-xs hover:bg-road transition-all shadow-sm no-print"
          >
            <Printer size={15} /> Print
          </button>
        </div>
      </div>

      {/* Invoice Container — mobile: horizontal scroll inside card, not whole page */}
      <div className="bg-white dark:bg-gray-900 rounded-lg shadow-panel border border-gray-200 dark:border-gray-800">
        <div
          className="overflow-x-auto"
          style={{ WebkitOverflowScrolling: 'touch' as any }}
        >
          <div style={{ minWidth: '820px', display: 'flex', justifyContent: 'center', padding: '24px' }}>
            <div className="shadow-lg border border-gray-200 dark:border-gray-700 rounded-sm bg-white overflow-hidden" style={{ width: '820px' }}>
              <InvoiceTemplate
                loads={loads}
                company={company}
                carrier={carrier}
                invoiceNumber={invoiceNumber}
                invoiceDate={invoiceDate}
                dueDate={dueDate}
                weekLabel={weekLabel}
                pendingAmount={pendingAmount}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
