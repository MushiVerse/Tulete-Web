/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  Store,
  Wallet,
  Banknote,
  Smartphone,
  AlertCircle,
  TrendingUp,
  Receipt,
  Settings2,
  Plus,
  Pencil,
  Trash2,
  X,
  Zap,
  ShieldCheck,
  Tag,
  Info,
  Loader2,
  Calendar,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAdminTheme } from '../context/AdminThemeContext';
import {
  adminPosService,
  addCommas,
  BranchExpenseDoc,
  DEFAULT_BRANCHES,
  ExpenseTypeOption,
  formatDisplayDateTime,
  hasCustomInfo,
  parseOrderInt,
  PosOrderDoc,
  stripServiceMarkers,
} from '../services/adminPosService';

type DateFilter = 'Today' | 'Custom Range' | 'This Week' | 'This Month' | 'This Year' | 'All Time';

const DATE_FILTERS: DateFilter[] = [
  'Today',
  'Custom Range',
  'This Week',
  'This Month',
  'This Year',
  'All Time',
];

const getTodayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
};

const parseOrderDate = (raw?: string): Date | null => {
  if (!raw || raw === 'N/A') return null;
  const s = raw.trim();
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T'));
  return isNaN(d.getTime()) ? null : d;
};

export const AdminBranchSalesPage: React.FC = () => {
  const { theme } = useAdminTheme();
  const isDark = theme === 'dark';

  const [branches, setBranches] = useState<string[]>(DEFAULT_BRANCHES);
  const [orders, setOrders] = useState<PosOrderDoc[]>([]);
  const [expenses, setExpenses] = useState<BranchExpenseDoc[]>([]);
  const [expenseTypes, setExpenseTypes] = useState<ExpenseTypeOption[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedFilter, setSelectedFilter] = useState<DateFilter>('Today');
  const [customStart, setCustomStart] = useState(getTodayStr());
  const [customEnd, setCustomEnd] = useState(getTodayStr());
  const [expandedBranch, setExpandedBranch] = useState<string | null>(null);
  const [branchTab, setBranchTab] = useState<Record<string, 'orders' | 'expenses'>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Manage Expense Types Modal
  const [showExpenseTypesModal, setShowExpenseTypesModal] = useState(false);
  const [newTypeName, setNewTypeName] = useState('');
  const [editingType, setEditingType] = useState<ExpenseTypeOption | null>(null);
  const [editingTypeName, setEditingTypeName] = useState('');

  useEffect(() => {
    const unsubBranches = adminPosService.subscribeBranches(setBranches);
    const unsubOrders = adminPosService.subscribeLaundryOrders(
      (list) => {
        setOrders(list);
        setLoading(false);
      },
      () => {
        setLoading(false);
        toast.error('Failed to load laundry orders');
      }
    );
    const unsubExpenses = adminPosService.subscribeExpenses(setExpenses);
    const unsubTypes = adminPosService.subscribeExpenseTypes(setExpenseTypes);

    return () => {
      unsubBranches();
      unsubOrders();
      unsubExpenses();
      unsubTypes();
    };
  }, []);

  const isWithinFilter = (raw?: string): boolean => {
    if (selectedFilter === 'All Time') return true;
    const date = parseOrderDate(raw);
    if (!date) return false;
    const now = new Date();

    if (selectedFilter === 'Today') {
      return (
        date.getFullYear() === now.getFullYear() &&
        date.getMonth() === now.getMonth() &&
        date.getDate() === now.getDate()
      );
    }
    if (selectedFilter === 'This Week') {
      const day = now.getDay() === 0 ? 7 : now.getDay(); // Mon=1..Sun=7
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (day - 1), 0, 0, 0);
      return date >= start;
    }
    if (selectedFilter === 'This Month') {
      return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
    }
    if (selectedFilter === 'This Year') {
      return date.getFullYear() === now.getFullYear();
    }
    if (selectedFilter === 'Custom Range') {
      const s = new Date(`${customStart}T00:00:00`);
      const e = new Date(`${customEnd}T23:59:59`);
      return date >= s && date <= e;
    }
    return true;
  };

  const filteredOrders = useMemo(
    () => orders.filter((o) => isWithinFilter(o.time)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [orders, selectedFilter, customStart, customEnd]
  );

  const filteredExpenses = useMemo(
    () => expenses.filter((ex) => isWithinFilter(ex.time)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [expenses, selectedFilter, customStart, customEnd]
  );

  const aggregates = useMemo(() => {
    const perBranch: Record<
      string,
      {
        count: number;
        revenue: number;
        cash: number;
        mobile: number;
        debts: number;
        unpaidCount: number;
        expenses: number;
        discountExpenses: number;
        expectedRevenue: number;
        netProfit: number;
      }
    > = {};

    branches.forEach((b) => {
      perBranch[b] = {
        count: 0,
        revenue: 0,
        cash: 0,
        mobile: 0,
        debts: 0,
        unpaidCount: 0,
        expenses: 0,
        discountExpenses: 0,
        expectedRevenue: 0,
        netProfit: 0,
      };
    });

    filteredOrders.forEach((o) => {
      const status = String(o.status || '').toLowerCase();
      if (o.cancel === true || status === 'cancelled' || status === 'canceled') return;
      if (!perBranch[o.branch]) return;

      const price = parseOrderInt(o.price);
      perBranch[o.branch].count += 1;
      if (o.paid) {
        const method = String(o.paymentMethod || 'cash').toLowerCase();
        if (method === 'mobile') perBranch[o.branch].mobile += price;
        else perBranch[o.branch].cash += price;
        perBranch[o.branch].revenue += price;
      } else {
        perBranch[o.branch].debts += price;
        perBranch[o.branch].unpaidCount += 1;
      }
    });

    filteredExpenses.forEach((ex) => {
      if (!perBranch[ex.branch]) return;
      perBranch[ex.branch].expenses += ex.amount;
      if (ex.isDiscount) perBranch[ex.branch].discountExpenses += ex.amount;
    });

    let totalOrders = 0;
    let totalRevenue = 0;
    let totalCash = 0;
    let totalMobile = 0;
    let totalDebts = 0;
    let totalUnpaidCount = 0;
    let totalExpenses = 0;
    let totalDiscountExpenses = 0;

    branches.forEach((b) => {
      const row = perBranch[b];
      row.expectedRevenue = row.revenue + row.debts;
      // Order price already reflects discounts, so subtract only operational expenses
      row.netProfit = row.revenue - (row.expenses - row.discountExpenses);

      totalOrders += row.count;
      totalRevenue += row.revenue;
      totalCash += row.cash;
      totalMobile += row.mobile;
      totalDebts += row.debts;
      totalUnpaidCount += row.unpaidCount;
      totalExpenses += row.expenses;
      totalDiscountExpenses += row.discountExpenses;
    });

    return {
      perBranch,
      totalOrders,
      totalRevenue,
      totalCash,
      totalMobile,
      totalDebts,
      totalUnpaidCount,
      totalExpenses,
      totalDiscountExpenses,
      totalExpectedRevenue: totalRevenue + totalDebts,
      netProfit: totalRevenue - (totalExpenses - totalDiscountExpenses),
    };
  }, [branches, filteredOrders, filteredExpenses]);

  const handleCopy = (id: string) => {
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    toast.success('Order ID copied!');
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleAddType = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTypeName.trim()) return;
    await adminPosService.addExpenseType(newTypeName);
    setNewTypeName('');
    toast.success('Expense type added!');
  };

  const handleSaveEditType = async () => {
    if (!editingType || !editingTypeName.trim()) return;
    await adminPosService.updateExpenseType(editingType.id, editingTypeName);
    setEditingType(null);
    setEditingTypeName('');
    toast.success('Expense type updated!');
  };

  const handleDeleteType = async (id: string) => {
    await adminPosService.deleteExpenseType(id);
    toast.success('Expense type deleted');
  };

  const handleDeleteExpense = async (id: string) => {
    if (!confirm('Delete this expense entry?')) return;
    await adminPosService.deleteExpense(id);
    toast.success('Expense deleted');
  };

  const cardBg = isDark
    ? 'bg-zinc-900/80 border-zinc-800/80 backdrop-blur-xl'
    : 'bg-white border-slate-200/80 shadow-xs';
  const textPrimary = isDark ? 'text-white' : 'text-slate-900';
  const textMuted = isDark ? 'text-zinc-400' : 'text-slate-500';
  const redText = isDark ? 'text-[#db4e4e]' : 'text-[#811c0a]';
  const greenText = isDark ? 'text-[#43c452]' : 'text-[#147507]';
  const inputBg = isDark
    ? 'bg-zinc-950 border-zinc-800 text-white'
    : 'bg-white border-slate-300 text-slate-900';

  return (
    <div className="space-y-5 animate-in fade-in duration-300 pb-16">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-white shadow-md shadow-emerald-500/20">
            <BarChart3 className="w-6 h-6" />
          </div>
          <div>
            <h1 className={`text-xl sm:text-2xl font-black tracking-tight ${textPrimary}`}>
              Branch Sales &amp; Expenses
            </h1>
            <p className={`text-xs sm:text-sm font-medium ${textMuted}`}>
              Real-time revenue, cash/mobile breakdown, unpaid debts, discounts &amp; net profit per branch
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/admin/pos"
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black shadow-md shadow-blue-600/20"
          >
            <Receipt className="w-4 h-4" />
            <span>POS Recorder</span>
          </Link>
          <button
            type="button"
            onClick={() => setShowExpenseTypesModal(true)}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-extrabold cursor-pointer ${
              isDark
                ? 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-200'
                : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700 shadow-xs'
            }`}
          >
            <Settings2 className="w-4 h-4 text-amber-500" />
            <span>Manage Expense Types</span>
          </button>
        </div>
      </div>

      {/* Date Filters */}
      <div className={`p-3 rounded-2xl border flex flex-wrap items-center gap-2 ${cardBg}`}>
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
          {DATE_FILTERS.map((f) => {
            const active = selectedFilter === f;
            return (
              <button
                key={f}
                type="button"
                onClick={() => setSelectedFilter(f)}
                className={`px-3 py-1.5 rounded-full text-xs font-black whitespace-nowrap cursor-pointer border transition-all ${
                  active
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                    : isDark
                      ? 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900'
                }`}
              >
                {f}
              </button>
            );
          })}
        </div>

        {selectedFilter === 'Custom Range' && (
          <div className="flex flex-wrap items-center gap-2 ml-auto text-xs">
            <Calendar className="w-4 h-4 text-emerald-500" />
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className={`px-2.5 py-1.5 rounded-xl border font-bold ${inputBg}`}
            />
            <span className={textMuted}>to</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className={`px-2.5 py-1.5 rounded-xl border font-bold ${inputBg}`}
            />
          </div>
        )}
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2.5">
        {[
          { label: 'Total Orders', val: String(aggregates.totalOrders), icon: Receipt, color: 'text-blue-500' },
          { label: 'Paid Revenue', val: `TZS ${addCommas(aggregates.totalRevenue)}`, icon: TrendingUp, color: greenText },
          { label: 'Cash Paid', val: `TZS ${addCommas(aggregates.totalCash)}`, icon: Banknote, color: greenText },
          { label: 'Mobile Paid', val: `TZS ${addCommas(aggregates.totalMobile)}`, icon: Smartphone, color: 'text-blue-500' },
          { label: `Debts (${aggregates.totalUnpaidCount})`, val: `TZS ${addCommas(aggregates.totalDebts)}`, icon: AlertCircle, color: redText },
          { label: 'Expected Rev', val: `TZS ${addCommas(aggregates.totalExpectedRevenue)}`, icon: Store, color: 'text-cyan-400' },
          {
            label: aggregates.totalDiscountExpenses > 0 ? `Expenses (incl. ${addCommas(aggregates.totalDiscountExpenses)} disc)` : 'Expenses',
            val: `TZS ${addCommas(aggregates.totalExpenses)}`,
            icon: Wallet,
            color: redText,
          },
          { label: 'Net Profit', val: `TZS ${addCommas(aggregates.netProfit)}`, icon: BarChart3, color: aggregates.netProfit >= 0 ? greenText : redText },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className={`p-3 rounded-2xl border ${cardBg}`}>
              <div className="flex items-center justify-between gap-1">
                <span className={`text-[10px] font-bold truncate ${textMuted}`}>{kpi.label}</span>
                <Icon className={`w-3.5 h-3.5 shrink-0 ${kpi.color}`} />
              </div>
              <p className={`text-sm font-black mt-1.5 truncate ${kpi.color}`}>{kpi.val}</p>
            </div>
          );
        })}
      </div>

      {/* Branches Accordion List */}
      {loading ? (
        <div className={`p-16 rounded-2xl border flex flex-col items-center gap-2 ${cardBg}`}>
          <Loader2 className="w-7 h-7 animate-spin text-emerald-500" />
          <p className={`text-xs ${textMuted}`}>Loading branch sales data...</p>
        </div>
      ) : (
        <div className="space-y-3">
          {branches.map((branch) => {
            const stats = aggregates.perBranch[branch];
            const isExpanded = expandedBranch === branch;
            const activeTab = branchTab[branch] || 'orders';

            const bOrders = filteredOrders
              .filter((o) => o.branch === branch)
              .sort((a, b) => b.time.localeCompare(a.time));
            const bExpenses = filteredExpenses
              .filter((ex) => ex.branch === branch)
              .sort((a, b) => b.time.localeCompare(a.time));

            return (
              <div key={branch} className={`rounded-2xl border overflow-hidden ${cardBg}`}>
                <button
                  type="button"
                  onClick={() => setExpandedBranch(isExpanded ? null : branch)}
                  className={`w-full p-4 text-left flex flex-col md:flex-row md:items-center justify-between gap-3 cursor-pointer transition-colors ${
                    isDark ? 'hover:bg-zinc-800/50' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Store className="w-4 h-4 text-emerald-500" />
                      <h3 className={`text-base font-black ${textPrimary}`}>{branch}</h3>
                      <span className="px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-500 text-[10px] font-black">
                        {stats.count} orders
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-bold">
                      <span className={greenText}>Paid: TZS {addCommas(stats.revenue)}</span>
                      <span className={textMuted}>Cash: {addCommas(stats.cash)}</span>
                      <span className="text-blue-500">Mobile: {addCommas(stats.mobile)}</span>
                      <span className={redText}>
                        Debts ({stats.unpaidCount}): {addCommas(stats.debts)}
                      </span>
                      <span className="text-cyan-400">
                        Expected: TZS {addCommas(stats.expectedRevenue)}
                      </span>
                      <span className={redText}>Exp: TZS {addCommas(stats.expenses)}</span>
                      <span className={stats.netProfit >= 0 ? greenText : redText}>
                        Net: TZS {addCommas(stats.netProfit)}
                      </span>
                    </div>
                  </div>
                  {isExpanded ? (
                    <ChevronUp className={`w-5 h-5 shrink-0 ${textMuted}`} />
                  ) : (
                    <ChevronDown className={`w-5 h-5 shrink-0 ${textMuted}`} />
                  )}
                </button>

                {isExpanded && (
                  <div className={`border-t p-4 space-y-3 ${isDark ? 'border-zinc-800' : 'border-slate-200'}`}>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setBranchTab((p) => ({ ...p, [branch]: 'orders' }))}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-black cursor-pointer ${
                          activeTab === 'orders'
                            ? 'bg-blue-600 text-white'
                            : isDark
                              ? 'bg-zinc-800 text-zinc-400'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        Orders ({bOrders.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setBranchTab((p) => ({ ...p, [branch]: 'expenses' }))}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-black cursor-pointer ${
                          activeTab === 'expenses'
                            ? 'bg-amber-500 text-slate-950'
                            : isDark
                              ? 'bg-zinc-800 text-zinc-400'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        Expenses Log ({bExpenses.length})
                      </button>
                    </div>

                    {activeTab === 'orders' ? (
                      bOrders.length === 0 ? (
                        <p className={`py-6 text-center text-xs ${textMuted}`}>
                          No orders for {branch} in this period.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                          {bOrders.map((o) => {
                            const isExpress = o.name.includes('[EXPRESS SERVICE]');
                            const isExtraCare =
                              o.name.includes('[EXTRA CARE]') || o.extraCare === true;
                            const discountVal = parseOrderInt(o.discount);
                            const method =
                              String(o.paymentMethod || 'cash').toLowerCase() === 'mobile'
                                ? 'MOBILE'
                                : 'CASH';

                            return (
                              <div
                                key={o.id}
                                className={`p-3 rounded-xl border space-y-1.5 text-xs ${
                                  isDark
                                    ? 'bg-zinc-950/60 border-zinc-800'
                                    : 'bg-slate-50 border-slate-200'
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <button
                                    type="button"
                                    onClick={() => handleCopy(o.Oid)}
                                    className="inline-flex items-center gap-1 font-mono font-black text-blue-500 cursor-pointer"
                                  >
                                    <span>{o.Oid}</span>
                                    {copiedId === o.Oid ? (
                                      <Check className="w-3 h-3 text-emerald-500" />
                                    ) : (
                                      <Copy className="w-3 h-3 opacity-70" />
                                    )}
                                  </button>

                                  <div className="flex flex-wrap items-center gap-1">
                                    {isExpress && (
                                      <span className="px-1.5 py-0.5 rounded bg-[#db4e4e] text-white text-[9px] font-black inline-flex items-center gap-0.5">
                                        <Zap className="w-2.5 h-2.5" /> Express
                                      </span>
                                    )}
                                    {!o.paid ? (
                                      <span className="px-1.5 py-0.5 rounded bg-[#db4e4e] text-white text-[9px] font-black">
                                        UNPAID
                                      </span>
                                    ) : (
                                      <span
                                        className={`px-1.5 py-0.5 rounded text-white text-[9px] font-black ${
                                          method === 'MOBILE' ? 'bg-blue-600' : 'bg-emerald-600'
                                        }`}
                                      >
                                        {method}
                                      </span>
                                    )}
                                    <span className={`px-1.5 py-0.5 rounded border text-[9px] font-black uppercase ${isDark ? 'border-zinc-700 text-zinc-300' : 'border-slate-300 text-slate-700'}`}>
                                      {o.cancel ? 'CANCELLED' : o.status}
                                    </span>
                                  </div>
                                </div>

                                <p className={`font-extrabold ${textPrimary}`}>
                                  {o.uname} ({o.no})
                                </p>
                                <p className={`text-[11px] ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                                  {stripServiceMarkers(o.name)}
                                </p>

                                {(isExtraCare || discountVal > 0) && (
                                  <div className="flex flex-wrap gap-1.5">
                                    {isExtraCare && (
                                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-teal-500/15 border border-teal-500/40 text-teal-400 text-[9px] font-black">
                                        <ShieldCheck className="w-2.5 h-2.5" /> EXTRA CARE
                                      </span>
                                    )}
                                    {discountVal > 0 && (
                                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-orange-500/15 border border-orange-500/40 text-orange-400 text-[9px] font-black">
                                        <Tag className="w-2.5 h-2.5" /> Discount: -TZS {addCommas(discountVal)}
                                      </span>
                                    )}
                                  </div>
                                )}

                                {hasCustomInfo(o.instructions) && (
                                  <div className="px-2 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-start gap-1 text-[11px]">
                                    <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                    <span>{o.instructions}</span>
                                  </div>
                                )}

                                <div className="flex items-center justify-between pt-1.5 border-t border-inherit">
                                  <span className={`text-[10px] ${textMuted}`}>
                                    Seller: {o.seller || o.email || 'Unknown'} • {formatDisplayDateTime(o.time)}
                                  </span>
                                  <span className="font-black text-blue-500">
                                    TZS {addCommas(o.price)}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )
                    ) : bExpenses.length === 0 ? (
                      <p className={`py-6 text-center text-xs ${textMuted}`}>
                        No expenses recorded for {branch} in this period.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {bExpenses.map((ex) => (
                          <div
                            key={ex.id}
                            className={`p-3 rounded-xl border space-y-1.5 text-xs ${
                              isDark ? 'bg-zinc-950/60 border-zinc-800' : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                                <span className={`font-extrabold ${textPrimary}`}>
                                  {ex.description}
                                </span>
                                {ex.isDiscount && (
                                  <span className="px-1.5 py-0.5 rounded bg-orange-500/15 border border-orange-500/40 text-orange-400 text-[9px] font-black">
                                    DISCOUNT
                                  </span>
                                )}
                              </div>
                              <span className={`font-black shrink-0 ${redText}`}>
                                TZS {addCommas(ex.amount)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between pt-1 border-t border-inherit">
                              <span className={`text-[10px] ${textMuted}`}>
                                By: {ex.seller || ex.email || 'Unknown'} • {formatDisplayDateTime(ex.time)}
                                {ex.recordedAt ? ' (backdated)' : ''}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleDeleteExpense(ex.id)}
                                className="p-1 text-rose-500 hover:bg-rose-500/15 rounded cursor-pointer"
                                title="Delete expense"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Manage Expense Types Modal */}
      {showExpenseTypesModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            className={`w-full max-w-md rounded-2xl border overflow-hidden shadow-2xl ${
              isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
            }`}
          >
            <div className={`px-5 py-4 border-b flex items-center justify-between ${isDark ? 'border-zinc-800' : 'border-slate-200'}`}>
              <h3 className={`text-base font-black ${textPrimary}`}>Manage Expense Types</h3>
              <button
                type="button"
                onClick={() => setShowExpenseTypesModal(false)}
                className={`p-1 cursor-pointer ${textMuted}`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <form onSubmit={handleAddType} className="flex gap-2">
                <input
                  type="text"
                  value={newTypeName}
                  onChange={(e) => setNewTypeName(e.target.value)}
                  placeholder="Enter new expense type..."
                  className={`flex-1 px-3 py-2 rounded-xl border ${inputBg}`}
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white font-black inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> Add
                </button>
              </form>

              <div className="max-h-72 overflow-y-auto space-y-1.5">
                {expenseTypes.map((et) => (
                  <div
                    key={et.id}
                    className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                      isDark ? 'bg-zinc-950/60 border-zinc-800' : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    {editingType?.id === et.id ? (
                      <div className="flex-1 flex gap-1.5">
                        <input
                          type="text"
                          value={editingTypeName}
                          onChange={(e) => setEditingTypeName(e.target.value)}
                          className={`flex-1 px-2 py-1 rounded border ${inputBg}`}
                        />
                        <button
                          type="button"
                          onClick={handleSaveEditType}
                          className="px-2.5 py-1 rounded bg-blue-600 text-white font-black cursor-pointer"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingType(null)}
                          className={`px-2 py-1 rounded border cursor-pointer ${textMuted}`}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className={`font-bold ${textPrimary}`}>{et.name}</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingType(et);
                              setEditingTypeName(et.name);
                            }}
                            className="p-1 text-blue-500 hover:bg-blue-500/15 rounded cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteType(et.id)}
                            className="p-1 text-rose-500 hover:bg-rose-500/15 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
