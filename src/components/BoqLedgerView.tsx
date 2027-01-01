import React, { useMemo, useState } from 'react';
import { Download, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useTenant } from '../context/TenantContext';
import { formatNaira, exportToCsv } from '../utils/calculations';
import {
  computeBoqTotals,
  loadEnterpriseRegisters,
  saveEnterpriseRegisters,
  type BoqItem,
  type BoqUnit,
} from '../services/enterpriseRegistersStore';

const BOQ_UNITS: BoqUnit[] = ['m³', 'm²', 'lm', 'no.', 'ton', 'kg', 'sum', 'ls'];

export function BoqLedgerView() {
  const { projects, notify } = useApp();
  const { activeTenantId } = useTenant();

  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id || 'all');
  const [bundle, setBundle] = useState(() =>
    loadEnterpriseRegisters(activeTenantId, projects[0]?.id || 'proj-1')
  );
  const [showAddForm, setShowAddForm] = useState(false);

  const [itemCode, setItemCode] = useState('');
  const [section, setSection] = useState('Substructure');
  const [description, setDescription] = useState('');
  const [unit, setUnit] = useState<BoqUnit>('m³');
  const [quantity, setQuantity] = useState('100');
  const [unitRate, setUnitRate] = useState('50000');

  const persist = (nextItems: BoqItem[]) => {
    const next = { ...bundle, boqItems: nextItems };
    setBundle(next);
    saveEnterpriseRegisters(activeTenantId, next);
  };

  const visibleItems = useMemo(() => {
    if (selectedProjectId === 'all' || !selectedProjectId) return bundle.boqItems;
    return bundle.boqItems.filter((i) => i.projectId === selectedProjectId);
  }, [bundle.boqItems, selectedProjectId]);

  const totals = useMemo(() => computeBoqTotals(visibleItems), [visibleItems]);

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemCode.trim() || !description.trim()) {
      notify('error', 'Item code and description are required.');
      return;
    }
    const targetProject =
      selectedProjectId !== 'all' ? selectedProjectId : projects[0]?.id || 'proj-1';
    const nextItem: BoqItem = {
      id: `boq-${Date.now()}`,
      tenantId: activeTenantId,
      projectId: targetProject,
      itemCode: itemCode.trim(),
      section: section.trim() || 'General',
      description: description.trim(),
      unit,
      quantity: Math.max(0, Number(quantity) || 0),
      unitRate: Math.max(0, Number(unitRate) || 0),
      previousPct: 0,
      currentPct: 0,
      updatedAt: new Date().toISOString(),
    };
    persist([...bundle.boqItems, nextItem]);
    setItemCode('');
    setDescription('');
    setShowAddForm(false);
    notify('success', `Added BOQ line ${nextItem.itemCode}.`);
  };

  const handleUpdateCurrentPct = (id: string, value: number) => {
    const clamped = Math.max(0, Math.min(100, value));
    persist(
      bundle.boqItems.map((i) =>
        i.id === id ? { ...i, currentPct: clamped, updatedAt: new Date().toISOString() } : i
      )
    );
  };

  const handleDelete = (id: string) => {
    persist(bundle.boqItems.filter((i) => i.id !== id));
    notify('info', 'Removed BOQ line item.');
  };

  const handleExportCsv = () => {
    const headers = [
      'ItemCode',
      'Section',
      'Description',
      'Unit',
      'Quantity',
      'UnitRateNGN',
      'ContractAmountNGN',
      'PreviousPct',
      'CurrentPct',
      'CertifiedValueNGN',
      'BalanceNGN',
    ];
    const rows = visibleItems.map((item) => {
      const amount = item.quantity * item.unitRate;
      const certified = amount * (item.currentPct / 100);
      return [
        item.itemCode,
        item.section,
        item.description,
        item.unit,
        item.quantity,
        item.unitRate,
        amount,
        item.previousPct,
        item.currentPct,
        Math.round(certified),
        Math.round(amount - certified),
      ];
    });
    exportToCsv(`ng3gridx-boq-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
    notify('success', 'Exported BOQ register CSV.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-950 tracking-tight">
            Line-Item BOQ Ledger
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Structured Bill of Quantities with live unit-rate valuations, certified progress, and remaining contract balances.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Filter BOQ by project"
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            className="h-9 px-3 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
          >
            <option value="all">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleExportCsv}
            className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-semibold bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold bg-slate-950 hover:bg-slate-800 text-white rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Line Item
          </button>
        </div>
      </div>

      {/* Rollup KPI Strip (single elevation, hairline divided) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 overflow-hidden">
        <div className="p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Contract BOQ Total
          </div>
          <div className="text-lg font-display font-bold text-slate-950 mt-1 tabular-nums">
            {formatNaira(totals.contractTotal)}
          </div>
        </div>
        <div className="p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Certified to Date
          </div>
          <div className="text-lg font-display font-bold text-emerald-800 mt-1 tabular-nums">
            {formatNaira(totals.currentCertified)}
          </div>
        </div>
        <div className="p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Balance Remaining
          </div>
          <div className="text-lg font-display font-bold text-slate-900 mt-1 tabular-nums">
            {formatNaira(totals.balanceRemaining)}
          </div>
        </div>
        <div className="p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Financial Completion
          </div>
          <div className="text-lg font-display font-bold text-amber-800 mt-1 tabular-nums">
            {totals.certifiedPct}%
          </div>
        </div>
      </div>

      {/* Add Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddItem}
          className="bg-white border border-slate-300 rounded-xl p-5 grid sm:grid-cols-6 gap-3"
        >
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Item Code</label>
            <input
              type="text"
              required
              value={itemCode}
              onChange={(e) => setItemCode(e.target.value)}
              placeholder="6.01"
              className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Section</label>
            <input
              type="text"
              value={section}
              onChange={(e) => setSection(e.target.value)}
              placeholder="Finishes"
              className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Description</label>
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Work description"
              className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Unit</label>
            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value as BoqUnit)}
              className="w-full h-9 px-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              {BOQ_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Qty</label>
            <input
              type="number"
              min="0"
              step="any"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg tabular-nums font-mono"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Unit Rate (NGN)</label>
            <input
              type="number"
              min="0"
              step="any"
              value={unitRate}
              onChange={(e) => setUnitRate(e.target.value)}
              className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg tabular-nums font-mono"
            />
          </div>
          <div className="sm:col-span-4 flex items-end justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="h-9 px-3 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 px-4 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg cursor-pointer"
            >
              Save BOQ Line
            </button>
          </div>
        </form>
      )}

      {/* High-density BOQ Grid */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse min-w-[820px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-600 text-left">
                <th className="py-3 px-3 w-16">Code</th>
                <th className="py-3 px-3">Section &amp; Work Item</th>
                <th className="py-3 px-3 w-14">Unit</th>
                <th className="py-3 px-3 text-right w-20">Qty</th>
                <th className="py-3 px-3 text-right w-28">Rate</th>
                <th className="py-3 px-3 text-right w-32">Contract Sum</th>
                <th className="py-3 px-3 text-right w-28">% Certified</th>
                <th className="py-3 px-3 text-right w-32">Certified Value</th>
                <th className="py-3 px-3 w-10" aria-label="Actions" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleItems.map((item) => {
                const lineTotal = item.quantity * item.unitRate;
                const certifiedVal = lineTotal * (item.currentPct / 100);
                return (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-700">
                      {item.itemCode}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900">{item.description}</div>
                      <div className="text-[11px] text-slate-500">{item.section}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600">{item.unit}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                      {item.quantity.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatNaira(item.unitRate)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {formatNaira(lineTotal)}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={item.currentPct}
                        aria-label={`Certified percentage for ${item.itemCode}`}
                        onChange={(e) => handleUpdateCurrentPct(item.id, Number(e.target.value))}
                        className="w-16 h-7 px-1.5 text-right font-mono tabular-nums text-xs border border-slate-300 rounded focus:outline-none focus:border-slate-900"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-emerald-800">
                      {formatNaira(certifiedVal)}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(item.id)}
                        aria-label={`Delete ${item.itemCode}`}
                        className="p-1 text-slate-400 hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {visibleItems.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    No BOQ line items yet. Click &ldquo;Add Line Item&rdquo; to start structuring quantities.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
