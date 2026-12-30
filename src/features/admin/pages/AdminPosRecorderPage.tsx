/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  X,
  Store,
  Wallet,
  ShoppingCart,
  Send,
  Zap,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Calendar,
  User,
  Phone,
  MapPin,
  FileText,
  Smartphone,
  Banknote,
  Languages,
  Copy,
  Check,
  Receipt,
  Sparkles,
  ChevronDown,
  Shirt,
  Tag,
  PanelLeftOpen,
  BarChart3,
} from 'lucide-react';
import { toast } from 'sonner';
import { auth } from '../../../core/firebase/config';
import { useAdminTheme } from '../context/AdminThemeContext';
import { PosOrdersPanel } from '../components/PosOrdersPanel';
import {
  adminPosService,
  addCommas,
  ClothItem,
  computeLineUnitPrice,
  computeMarkedUpPrice,
  DEFAULT_BRANCHES,
  DEFAULT_SERVICE_CONFIG,
  ExpenseTypeOption,
  fuzzyMatch,
  getCompoundKey,
  LaundryServiceConfig,
  LaundrySubService,
  PosCartLine,
  PosCustomer,
} from '../services/adminPosService';

const SUB_SERVICE_OPTIONS: {
  id: LaundrySubService;
  en: string;
  sw: string;
  shortEn: string;
  badgeCls: string;
}[] = [
  { id: 'wash', en: 'Wash', sw: 'Kufua', shortEn: 'WASH', badgeCls: 'bg-blue-500/15 text-blue-500 border-blue-500/30' },
  { id: 'iron', en: 'Iron', sw: 'Piga Pasi', shortEn: 'IRON', badgeCls: 'bg-orange-500/15 text-orange-500 border-orange-500/30' },
  { id: 'packaging', en: 'Packaging', sw: 'Kufungasha', shortEn: 'PACK', badgeCls: 'bg-teal-500/15 text-teal-500 border-teal-500/30' },
  { id: 'vip', en: 'VIP', sw: 'VIP', shortEn: 'VIP', badgeCls: 'bg-purple-500/15 text-purple-500 border-purple-500/30' },
  { id: 'care', en: 'Care', sw: 'Uangalifu', shortEn: 'CARE', badgeCls: 'bg-cyan-500/15 text-cyan-500 border-cyan-500/30' },
];

const getTodayDateStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
};

export const AdminPosRecorderPage: React.FC = () => {
  const { theme } = useAdminTheme();
  const isDark = theme === 'dark';

  const [lang, setLang] = useState<'en' | 'sw'>('en');
  const t = (en: string, sw: string) => (lang === 'en' ? en : sw);

  // Left Recorded Orders Panel — OPEN by default unless user closes it
  const [ordersPanelOpen, setOrdersPanelOpen] = useState(true);
  const [mobileOrdersDrawerOpen, setMobileOrdersDrawerOpen] = useState(false);

  // Live Firestore data
  const [branches, setBranches] = useState<string[]>(DEFAULT_BRANCHES);
  const [selectedBranch, setSelectedBranch] = useState<string>(DEFAULT_BRANCHES[0]);
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);
  const branchMenuRef = useRef<HTMLDivElement>(null);

  const [serviceConfig, setServiceConfig] = useState<LaundryServiceConfig>(DEFAULT_SERVICE_CONFIG);
  const [cloths, setCloths] = useState<ClothItem[]>([]);
  const [isLoadingCloths, setIsLoadingCloths] = useState(true);
  const [customers, setCustomers] = useState<PosCustomer[]>([]);
  const [expenseTypes, setExpenseTypes] = useState<ExpenseTypeOption[]>([]);

  // Catalog search & sub-services
  const [catalogSearch, setCatalogSearch] = useState('');
  const [openSubPanels, setOpenSubPanels] = useState<Record<string, boolean>>({});
  const [cardSubServices, setCardSubServices] = useState<Record<string, LaundrySubService[]>>({});

  // Cart state
  const [cartLines, setCartLines] = useState<Record<string, PosCartLine>>({});
  const [selectionOrder, setSelectionOrder] = useState<string[]>([]);
  const [isExpress, setIsExpress] = useState(false);
  const [discountInput, setDiscountInput] = useState('');
  const [isPaid, setIsPaid] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'mobile'>('cash');

  // Inline searchable customer fields (NO standalone search bar above)
  const [activeCustomerField, setActiveCustomerField] = useState<'name' | 'phone' | ''>('');
  const [customerSearchQuery, setCustomerSearchQuery] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [instructions, setInstructions] = useState('');
  const [formErrors, setFormErrors] = useState<{
    name?: string;
    phone?: string;
    address?: string;
    discount?: string;
  }>({});
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);

  // Mobile cart drawer
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  // Order confirmation modal
  const [confirmation, setConfirmation] = useState<{
    orderNumber: string;
    totalItems: number;
    subtotalCost: number;
    appliedDiscount: number;
    totalCost: number;
    phone: string;
    branch: string;
    smsSent: boolean;
    smsError?: string;
  } | null>(null);
  const [copiedOid, setCopiedOid] = useState(false);

  // Record Expense Modal (Admin backdated date picker)
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseSearch, setExpenseSearch] = useState('');
  const [selectedExpenseType, setSelectedExpenseType] = useState('');
  const [expenseDateStr, setExpenseDateStr] = useState(getTodayDateStr());
  const [isSavingExpense, setIsSavingExpense] = useState(false);
  const [expenseError, setExpenseError] = useState<string | null>(null);

  const sellerName =
    auth.currentUser?.displayName?.trim() ||
    auth.currentUser?.email?.split('@')[0] ||
    'Admin';

  useEffect(() => {
    adminPosService.loadServiceConfig().then(setServiceConfig);

    const unsubBranches = adminPosService.subscribeBranches((list) => {
      setBranches(list);
      setSelectedBranch((prev) => (prev && list.includes(prev) ? prev : list[0]));
    });
    const unsubCloths = adminPosService.subscribeCloths(
      (items) => {
        setCloths(items);
        setIsLoadingCloths(false);
      },
      () => {
        setIsLoadingCloths(false);
        toast.error('Failed to load laundry items from Firestore.');
      }
    );
    const unsubCustomers = adminPosService.subscribeCustomers(setCustomers);
    const unsubExpenseTypes = adminPosService.subscribeExpenseTypes(setExpenseTypes);

    return () => {
      unsubBranches();
      unsubCloths();
      unsubCustomers();
      unsubExpenseTypes();
    };
  }, []);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (branchMenuRef.current && !branchMenuRef.current.contains(e.target as Node)) {
        setBranchMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const markedUpPrices = useMemo(() => {
    const map: Record<string, number> = {};
    cloths.forEach((item) => {
      map[item.id] = computeMarkedUpPrice(item.basePrice, serviceConfig.laundryMarkup);
    });
    return map;
  }, [cloths, serviceConfig.laundryMarkup]);

  const getTotalQtyForItem = (itemId: string): number =>
    Object.values(cartLines).reduce((sum, l) => (l.itemId === itemId ? sum + l.quantity : sum), 0);

  const displayedCloths = useMemo(() => {
    const filtered = cloths.filter((c) => fuzzyMatch(c.name, catalogSearch));
    const selected = filtered.filter((c) => getTotalQtyForItem(c.id) > 0);
    selected.sort((a, b) => {
      const idxA = selectionOrder.findIndex((k) => k.startsWith(`${a.id}#`));
      const idxB = selectionOrder.findIndex((k) => k.startsWith(`${b.id}#`));
      if (idxA === -1 && idxB === -1) return 0;
      if (idxA === -1) return 1;
      if (idxB === -1) return -1;
      return idxA - idxB;
    });
    const unselected = filtered.filter((c) => getTotalQtyForItem(c.id) <= 0);
    return [...selected, ...unselected];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloths, catalogSearch, cartLines, selectionOrder]);

  const matchingCustomers = useMemo(() => {
    const q = customerSearchQuery.trim();
    if (!q || !activeCustomerField) return [];
    const isNumeric = activeCustomerField === 'phone' || /^[0-9]+$/.test(q);
    return customers
      .filter((c) => (isNumeric ? c.phone.includes(q) : fuzzyMatch(c.name, q)))
      .slice(0, 8);
  }, [customers, customerSearchQuery, activeCustomerField]);

  const matchingExpenseTypes = useMemo(
    () => expenseTypes.filter((et) => fuzzyMatch(et.name, expenseSearch)),
    [expenseTypes, expenseSearch]
  );

  const orderedCartLines = useMemo(
    () => selectionOrder.map((k) => cartLines[k]).filter(Boolean),
    [selectionOrder, cartLines]
  );

  const totalItems = useMemo(
    () => orderedCartLines.reduce((sum, l) => sum + l.quantity, 0),
    [orderedCartLines]
  );

  const itemsBaseTotal = useMemo(
    () =>
      orderedCartLines.reduce((sum, line) => {
        const unitBase = markedUpPrices[line.itemId] ?? line.unitBasePrice;
        const unitTotal = computeLineUnitPrice(unitBase, line.subServices, serviceConfig);
        return sum + unitTotal * line.quantity;
      }, 0),
    [orderedCartLines, markedUpPrices, serviceConfig]
  );

  const subtotalCost =
    itemsBaseTotal + (isExpress ? serviceConfig.express : 0);

  const parsedDiscountRaw = parseInt(discountInput.replace(/\D/g, ''), 10) || 0;
  const appliedDiscount = Math.max(0, Math.min(parsedDiscountRaw, subtotalCost));
  const totalCost = subtotalCost - appliedDiscount;

  // Cart Handlers
  const handleCardTap = (itemId: string) => {
    if (getTotalQtyForItem(itemId) > 0) return;
    setOpenSubPanels((prev) => {
      const isOpen = Boolean(prev[itemId]);
      if (!isOpen) {
        setCardSubServices((sPrev) => ({
          ...sPrev,
          [itemId]: sPrev[itemId]?.length ? sPrev[itemId] : ['wash'],
        }));
        return { ...prev, [itemId]: true };
      }
      setCardSubServices((sPrev) => {
        const next = { ...sPrev };
        delete next[itemId];
        return next;
      });
      return { ...prev, [itemId]: false };
    });
  };

  const handleToggleSubService = (itemId: string, sub: LaundrySubService) => {
    const current: LaundrySubService[] = cardSubServices[itemId]?.length
      ? [...cardSubServices[itemId]]
      : ['wash'];
    const idx = current.indexOf(sub);
    if (idx >= 0) current.splice(idx, 1);
    else current.push(sub);

    if (current.length === 0) {
      setCartLines((prev) => {
        const next: Record<string, PosCartLine> = {};
        Object.entries(prev).forEach(([k, v]) => {
          if (v.itemId !== itemId) next[k] = v;
        });
        return next;
      });
      setSelectionOrder((prev) => prev.filter((k) => !k.startsWith(`${itemId}#`)));
      setOpenSubPanels((prev) => ({ ...prev, [itemId]: false }));
      setCardSubServices((prev) => {
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
      return;
    }
    setCardSubServices((prev) => ({ ...prev, [itemId]: current }));
  };

  const handleAddItem = (item: ClothItem) => {
    const isFirstTap = !openSubPanels[item.id] && getTotalQtyForItem(item.id) === 0;
    if (isFirstTap) {
      setOpenSubPanels((prev) => ({ ...prev, [item.id]: true }));
      setCardSubServices((prev) => ({
        ...prev,
        [item.id]: prev[item.id]?.length ? prev[item.id] : ['wash'],
      }));
      return;
    }

    const subs: LaundrySubService[] = cardSubServices[item.id]?.length
      ? cardSubServices[item.id]
      : ['wash'];
    const compoundKey = getCompoundKey(item.id, subs);
    const unitBase =
      markedUpPrices[item.id] ?? computeMarkedUpPrice(item.basePrice, serviceConfig.laundryMarkup);

    setOpenSubPanels((prev) => ({ ...prev, [item.id]: true }));
    setCardSubServices((prev) => ({ ...prev, [item.id]: subs }));

    setCartLines((prev) => {
      const existing = prev[compoundKey];
      return {
        ...prev,
        [compoundKey]: existing
          ? { ...existing, quantity: existing.quantity + 1, unitBasePrice: unitBase }
          : {
              compoundKey,
              itemId: item.id,
              name: item.name,
              unitBasePrice: unitBase,
              subServices: [...subs].sort(),
              quantity: 1,
            },
      };
    });
    setSelectionOrder((prev) => (prev.includes(compoundKey) ? prev : [...prev, compoundKey]));
  };

  const handleDecrementLine = (compoundKey: string, itemId: string) => {
    setCartLines((prev) => {
      const existing = prev[compoundKey];
      if (!existing) return prev;
      const next = { ...prev };
      if (existing.quantity <= 1) delete next[compoundKey];
      else next[compoundKey] = { ...existing, quantity: existing.quantity - 1 };
      if (!Object.values(next).some((l) => l.itemId === itemId)) {
        setOpenSubPanels((p) => ({ ...p, [itemId]: false }));
      }
      return next;
    });
    setSelectionOrder((prev) => {
      const existing = cartLines[compoundKey];
      return existing && existing.quantity <= 1 ? prev.filter((k) => k !== compoundKey) : prev;
    });
  };

  const handleIncrementLine = (compoundKey: string) => {
    setCartLines((prev) => {
      const existing = prev[compoundKey];
      if (!existing) return prev;
      return { ...prev, [compoundKey]: { ...existing, quantity: existing.quantity + 1 } };
    });
  };

  const handleRemoveLine = (compoundKey: string, itemId: string) => {
    setCartLines((prev) => {
      const next = { ...prev };
      delete next[compoundKey];
      if (!Object.values(next).some((l) => l.itemId === itemId)) {
        setOpenSubPanels((p) => ({ ...p, [itemId]: false }));
      }
      return next;
    });
    setSelectionOrder((prev) => prev.filter((k) => k !== compoundKey));
  };

  const handleClearCart = () => {
    setCartLines({});
    setSelectionOrder([]);
    setOpenSubPanels({});
    setCardSubServices({});
    setIsExpress(false);
    setDiscountInput('');
    setIsPaid(true);
    setPaymentMethod('cash');
  };

  const handleClearCartAndInputs = () => {
    handleClearCart();
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress('');
    setCustomerSearchQuery('');
    setActiveCustomerField('');
    setInstructions('');
    setCatalogSearch('');
    setFormErrors({});
  };

  const handleSelectCustomer = (c: PosCustomer) => {
    setCustomerName(c.name || '');
    setCustomerPhone(c.phone.replace(/\D/g, '').slice(0, 10));
    setCustomerAddress(c.address || '');
    setCustomerSearchQuery('');
    setActiveCustomerField('');
    setFormErrors({});
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPlacingOrder) return;

    const errs: typeof formErrors = {};
    if (!customerName.trim()) errs.name = t('Enter customer name', 'Ingiza jina la mteja');
    const cleanPhone = customerPhone.trim();
    if (!cleanPhone) {
      errs.phone = t('Enter phone number', 'Ingiza namba ya simu');
    } else if (cleanPhone.length !== 10) {
      errs.phone = t('Phone number must be 10 digits', 'Namba ya simu lazima iwe na tarakimu 10');
    }
    if (!customerAddress.trim()) {
      errs.address = t('Enter customer address', 'Ingiza anwani ya mteja');
    }
    if (discountInput.trim() && parsedDiscountRaw > subtotalCost && subtotalCost > 0) {
      errs.discount = t(
        `Discount cannot exceed TZS ${addCommas(subtotalCost)}`,
        `Punguzo haliwezi kuzidi TZS ${addCommas(subtotalCost)}`
      );
    }
    setFormErrors(errs);
    if (Object.keys(errs).length > 0) return;

    if (totalItems <= 0) {
      toast.error(
        t('Please select at least 1 laundry item!', 'Tafadhali chagua angalau nguo 1 ya udobi!')
      );
      return;
    }

    setIsPlacingOrder(true);
    try {
      const res = await adminPosService.placePosOrder({
        branch: selectedBranch,
        sellerName,
        customerName,
        customerPhone: cleanPhone,
        customerAddress,
        instructions,
        lines: orderedCartLines.map((l) => ({
          ...l,
          unitBasePrice: markedUpPrices[l.itemId] ?? l.unitBasePrice,
        })),
        isExpress,
        discount: parsedDiscountRaw,
        isPaid,
        paymentMethod,
        serviceConfig,
      });

      setMobileCartOpen(false);
      setConfirmation({
        orderNumber: res.orderNumber,
        totalItems: res.totalItems,
        subtotalCost: res.subtotalCost,
        appliedDiscount: res.appliedDiscount,
        totalCost: res.totalCost,
        phone: cleanPhone,
        branch: selectedBranch,
        smsSent: res.smsSent,
        smsError: res.smsError,
      });

      if (res.smsSent) {
        toast.success(`Order ${res.orderNumber} placed & SMS sent!`);
      } else {
        toast.warning(`Order ${res.orderNumber} saved, but SMS delivery failed.`);
      }
    } catch (err: any) {
      console.error('POS order placement failed:', err);
      toast.error(
        `${t('Failed to place order: ', 'Imeshindwa kuweka oda: ')}${err?.message || 'Unknown error'}`
      );
    } finally {
      setIsPlacingOrder(false);
    }
  };

  const handleOpenExpenseModal = () => {
    setExpenseAmount('');
    setExpenseSearch('');
    setSelectedExpenseType('');
    setExpenseDateStr(getTodayDateStr());
    setExpenseError(null);
    setExpenseOpen(true);
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setExpenseError(null);

    const parsedAmount = parseInt(expenseAmount, 10);
    if (!expenseAmount || isNaN(parsedAmount) || parsedAmount <= 0) {
      setExpenseError(t('Enter a valid positive amount (TZS).', 'Ingiza kiasi halali chanya (TZS).'));
      return;
    }
    if (!selectedExpenseType.trim()) {
      setExpenseError(
        t('Please select an expense type from the list.', 'Tafadhali chagua aina ya matumizi.')
      );
      return;
    }

    setIsSavingExpense(true);
    try {
      await adminPosService.recordExpense({
        branch: selectedBranch,
        amount: parsedAmount,
        description: selectedExpenseType,
        sellerName,
        expenseDateStr,
      });
      toast.success(
        t(
          `Expense of TZS ${addCommas(parsedAmount)} recorded for ${selectedBranch}!`,
          `Matumizi ya TZS ${addCommas(parsedAmount)} yamerekodiwa kwa ${selectedBranch}!`
        )
      );
      setExpenseOpen(false);
    } catch (err: any) {
      setExpenseError(err?.message || 'Failed to save expense.');
    } finally {
      setIsSavingExpense(false);
    }
  };

  const cardBg = isDark
    ? 'bg-zinc-900/80 border-zinc-800/80 backdrop-blur-xl'
    : 'bg-white border-slate-200/80 shadow-xs';
  const textPrimary = isDark ? 'text-white' : 'text-slate-900';
  const textMuted = isDark ? 'text-zinc-400' : 'text-slate-500';
  const inputBg = isDark
    ? 'bg-zinc-950 border-zinc-800 text-white placeholder:text-zinc-500'
    : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400';

  const todayStr = getTodayDateStr();
  const isBackdatedExpense = expenseDateStr !== todayStr;

  const renderSuggestionsDropdown = () => (
    <div
      className={`mt-1.5 rounded-xl border shadow-xl max-h-48 overflow-y-auto z-30 relative ${
        isDark ? 'bg-zinc-950 border-blue-500/45' : 'bg-white border-blue-300'
      }`}
    >
      {matchingCustomers.length === 0 ? (
        <p className={`p-2.5 text-center text-[11px] ${textMuted}`}>
          {t('No matching existing customers', 'Hakuna wateja waliopatikana')}
        </p>
      ) : (
        matchingCustomers.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => handleSelectCustomer(c)}
            className={`w-full text-left px-3 py-2 border-b last:border-b-0 transition-colors cursor-pointer ${
              isDark
                ? 'border-zinc-800 hover:bg-blue-500/15'
                : 'border-slate-100 hover:bg-blue-50'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className={`font-extrabold truncate ${textPrimary}`}>{c.name}</span>
              <span className="font-mono text-[10px] font-bold text-blue-500 shrink-0">
                {c.phone}
              </span>
            </div>
            {c.address && (
              <p className={`text-[10px] truncate mt-0.5 ${textMuted}`}>
                {c.address}
                {c.officeAttended ? ` • ${c.officeAttended}` : ''}
              </p>
            )}
          </button>
        ))
      )}
    </div>
  );

  const renderOrderPanel = () => (
    <form onSubmit={handleSubmitOrder} className="flex flex-col h-full">
      <div
        className={`p-3.5 border-b flex items-center justify-between gap-2 shrink-0 ${
          isDark ? 'border-zinc-800' : 'border-slate-200'
        }`}
      >
        <div className="min-w-0">
          <h2 className={`text-sm font-black ${isDark ? 'text-blue-400' : 'text-blue-700'}`}>
            {t('Customer Information', 'Taarifa za Mteja')}
          </h2>
          <div className="flex items-center gap-1 mt-0.5">
            <Store className="w-3 h-3 text-amber-500 shrink-0" />
            <span className={`text-[10px] font-bold truncate ${textMuted}`}>
              {selectedBranch}
            </span>
          </div>
        </div>
        {mobileCartOpen && (
          <button
            type="button"
            onClick={() => setMobileCartOpen(false)}
            className={`lg:hidden p-1.5 rounded-lg cursor-pointer ${textMuted}`}
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
        {/* Inline Searchable Customer Name */}
        <div>
          <label className={`flex items-center gap-1.5 font-bold mb-1 ${textPrimary}`}>
            <User className="w-3.5 h-3.5 text-blue-500" />
            <span>{t('Customer Name', 'Jina la Mteja')} *</span>
          </label>
          <div className="relative">
            <input
              type="text"
              value={customerName}
              onChange={(e) => {
                const v = e.target.value;
                setCustomerName(v);
                setActiveCustomerField(v.trim() ? 'name' : '');
                setCustomerSearchQuery(v.trim());
                if (formErrors.name) setFormErrors((p) => ({ ...p, name: undefined }));
              }}
              placeholder={t('Type to search or add new customer', 'Andika kutafuta au kuongeza mteja')}
              className={`w-full px-3 pr-8 py-2 rounded-xl border font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${inputBg}`}
            />
            {customerName && (
              <button
                type="button"
                onClick={() => {
                  setCustomerName('');
                  setCustomerSearchQuery('');
                  setActiveCustomerField('');
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-blue-500 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          {activeCustomerField === 'name' && customerSearchQuery && renderSuggestionsDropdown()}
          {formErrors.name && (
            <p className="text-[10px] text-rose-500 font-bold mt-1">{formErrors.name}</p>
          )}
        </div>

        {/* Inline Searchable Phone Number */}
        <div>
          <label className={`flex items-center gap-1.5 font-bold mb-1 ${textPrimary}`}>
            <Phone className="w-3.5 h-3.5 text-blue-500" />
            <span>{t('Phone Number (10 digits)', 'Namba ya Simu (tarakimu 10)')} *</span>
          </label>
          <div className="relative">
            <input
              type="tel"
              inputMode="numeric"
              maxLength={10}
              value={customerPhone}
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, '').slice(0, 10);
                setCustomerPhone(v);
                setActiveCustomerField(v ? 'phone' : '');
                setCustomerSearchQuery(v);
                if (formErrors.phone) setFormErrors((p) => ({ ...p, phone: undefined }));
              }}
              placeholder={t('Type phone to search or add new', 'Andika namba kutafuta au kuongeza')}
              className={`w-full px-3 pr-8 py-2 rounded-xl border font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${inputBg}`}
            />
            {customerPhone && (
              <button
                type="button"
                onClick={() => {
                  setCustomerPhone('');
                  setCustomerSearchQuery('');
                  setActiveCustomerField('');
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-blue-500 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          {activeCustomerField === 'phone' && customerSearchQuery && renderSuggestionsDropdown()}
          {formErrors.phone && (
            <p className="text-[10px] text-rose-500 font-bold mt-1">{formErrors.phone}</p>
          )}
        </div>

        {/* Address */}
        <div>
          <label className={`flex items-center gap-1.5 font-bold mb-1 ${textPrimary}`}>
            <MapPin className="w-3.5 h-3.5 text-blue-500" />
            <span>{t('Customer Address', 'Anwani ya Mteja')} *</span>
          </label>
          <input
            type="text"
            value={customerAddress}
            onChange={(e) => {
              setCustomerAddress(e.target.value);
              if (formErrors.address) setFormErrors((p) => ({ ...p, address: undefined }));
            }}
            placeholder="e.g. Makole, Dodoma"
            className={`w-full px-3 py-2 rounded-xl border font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${inputBg}`}
          />
          {formErrors.address && (
            <p className="text-[10px] text-rose-500 font-bold mt-1">{formErrors.address}</p>
          )}
        </div>

        {/* Optional Instructions */}
        <div>
          <label className={`flex items-center gap-1.5 font-bold mb-1 ${textPrimary}`}>
            <FileText className="w-3.5 h-3.5 text-blue-500" />
            <span>{t('Add Important Information (Optional)', 'Weka Taarifa Muhimu (Sio Lazima)')}</span>
          </label>
          <textarea
            rows={2}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder={t('e.g. left change, partial payment note...', 'mf. ameacha chenchi...')}
            className={`w-full px-3 py-2 rounded-xl border font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/30 resize-none ${inputBg}`}
          />
        </div>

        {/* Optional Discount Field (recorded as Expense) */}
        <div>
          <label className={`flex items-center gap-1.5 font-bold mb-1 ${textPrimary}`}>
            <Tag className="w-3.5 h-3.5 text-amber-500" />
            <span>{t('Discount Amount (TZS, Optional)', 'Punguzo la Bei (TZS, Sio Lazima)')}</span>
          </label>
          <div className="relative">
            <input
              type="text"
              inputMode="numeric"
              value={discountInput}
              onChange={(e) => {
                setDiscountInput(e.target.value.replace(/\D/g, ''));
                if (formErrors.discount) setFormErrors((p) => ({ ...p, discount: undefined }));
              }}
              placeholder={t('e.g. 2000 (recorded as expense)', 'mf. 2000 (itarekodiwa kama matumizi)')}
              className={`w-full px-3 pr-8 py-2 rounded-xl border font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/30 ${inputBg}`}
            />
            {discountInput && (
              <button
                type="button"
                onClick={() => setDiscountInput('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-amber-500 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          {formErrors.discount && (
            <p className="text-[10px] text-rose-500 font-bold mt-1">{formErrors.discount}</p>
          )}
        </div>

        {/* Order Cart Lines */}
        <div className={`pt-2.5 border-t space-y-2 ${isDark ? 'border-zinc-800' : 'border-slate-200'}`}>
          <div className="flex items-center justify-between gap-2">
            <h3 className={`text-xs font-black ${isDark ? 'text-blue-400' : 'text-blue-700'}`}>
              {t('Current Order Summary', 'Muhtasari wa Oda ya Sasa')}
            </h3>
            {totalItems > 0 && (
              <button
                type="button"
                onClick={handleClearCart}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-500 text-[10px] font-extrabold cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>{t('Clear All', 'Futa Yote')}</span>
              </button>
            )}
          </div>

          {orderedCartLines.length === 0 ? (
            <div
              className={`p-3 rounded-xl border border-dashed text-center ${
                isDark ? 'border-zinc-800 text-zinc-500' : 'border-slate-300 text-slate-400'
              }`}
            >
              <Shirt className="w-5 h-5 mx-auto mb-1 opacity-50" />
              <p className="font-semibold text-[11px]">
                {t('No items added yet.', 'Hakuna nguo zilizoongezwa.')}
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {orderedCartLines.map((line) => {
                const unitBase = markedUpPrices[line.itemId] ?? line.unitBasePrice;
                const unitTotal = computeLineUnitPrice(unitBase, line.subServices, serviceConfig);
                const lineTotal = unitTotal * line.quantity;

                return (
                  <div
                    key={line.compoundKey}
                    className={`p-2 rounded-xl border ${
                      isDark ? 'bg-zinc-950/70 border-zinc-800' : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className={`font-extrabold truncate ${textPrimary}`}>{line.name}</p>
                        <div className="flex flex-wrap gap-1 mt-0.5">
                          {line.subServices.map((s) => {
                            const meta = SUB_SERVICE_OPTIONS.find((o) => o.id === s);
                            return (
                              <span
                                key={s}
                                className={`px-1.5 py-0.5 rounded text-[8px] font-black border ${
                                  meta?.badgeCls || ''
                                }`}
                              >
                                {lang === 'en' ? meta?.shortEn : meta?.sw.toUpperCase()}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveLine(line.compoundKey, line.itemId)}
                        className="p-0.5 text-rose-500 hover:bg-rose-500/15 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between mt-1.5">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDecrementLine(line.compoundKey, line.itemId)}
                          className="w-6 h-6 rounded-lg border border-zinc-700/50 flex items-center justify-center text-rose-400 cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className={`w-5 text-center font-black ${textPrimary}`}>
                          {line.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleIncrementLine(line.compoundKey)}
                          className="w-6 h-6 rounded-lg border border-zinc-700/50 flex items-center justify-center text-blue-400 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      <span className="font-black text-blue-500">TZS {addCommas(lineTotal)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Express Service Toggle */}
        <label
          className={`flex items-center justify-between gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-all ${
            isExpress
              ? isDark
                ? 'border-amber-500/60 bg-amber-500/10'
                : 'border-amber-400 bg-amber-50'
              : isDark
                ? 'border-zinc-800 bg-zinc-950/60'
                : 'border-slate-200 bg-slate-50'
          }`}
        >
          <div className="flex items-start gap-2 min-w-0">
            <Zap className={`w-4 h-4 shrink-0 mt-0.5 ${isExpress ? 'text-amber-500' : textMuted}`} />
            <div>
              <p className={`font-extrabold ${textPrimary}`}>
                {t('Express Service', 'Huduma ya Haraka (Express)')}
              </p>
              <p className={`text-[10px] ${textMuted}`}>
                +TZS {addCommas(serviceConfig.express)} ({t('once per order', 'mara moja')})
              </p>
            </div>
          </div>
          <input
            type="checkbox"
            checked={isExpress}
            onChange={(e) => setIsExpress(e.target.checked)}
            className="w-4 h-4 accent-amber-500 cursor-pointer shrink-0"
          />
        </label>

        {/* Paid / Unpaid + Cash / Mobile */}
        <div
          className={`rounded-xl border-2 overflow-hidden ${
            isPaid
              ? isDark
                ? 'border-[#43c452]/70 bg-[#43c452]/5'
                : 'border-[#147507]/70 bg-emerald-50/40'
              : isDark
                ? 'border-[#db4e4e]/75 bg-[#db4e4e]/10'
                : 'border-[#811c0a]/70 bg-rose-50/50'
          }`}
        >
          <label className="flex items-center justify-between gap-2 p-2.5 cursor-pointer">
            <div className="flex items-start gap-2 min-w-0">
              {isPaid ? (
                <CheckCircle2 className={`w-4 h-4 shrink-0 mt-0.5 ${isDark ? 'text-[#43c452]' : 'text-[#147507]'}`} />
              ) : (
                <AlertCircle className={`w-4 h-4 shrink-0 mt-0.5 ${isDark ? 'text-[#db4e4e]' : 'text-[#811c0a]'}`} />
              )}
              <div>
                <p className={`font-extrabold ${textPrimary}`}>{t('Customer Paid', 'Mteja Amelipa')}</p>
                <p className={`text-[10px] font-bold ${isPaid ? (isDark ? 'text-[#43c452]' : 'text-[#147507]') : (isDark ? 'text-[#db4e4e]' : 'text-[#811c0a]')}`}>
                  {isPaid
                    ? t(`Paid (${paymentMethod === 'mobile' ? 'Mobile' : 'Cash'})`, `Amelipa (${paymentMethod === 'mobile' ? 'Simu' : 'Taslimu'})`)
                    : t('Unpaid (Recorded as Debt)', 'Hajalipa (Deni)')}
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={isPaid}
              onChange={(e) => {
                setIsPaid(e.target.checked);
                if (e.target.checked && paymentMethod !== 'cash' && paymentMethod !== 'mobile') {
                  setPaymentMethod('cash');
                }
              }}
              className="w-4 h-4 accent-emerald-500 cursor-pointer shrink-0"
            />
          </label>

          {isPaid && (
            <div className="px-2.5 pb-2.5 pt-2 border-t border-inherit grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setPaymentMethod('cash')}
                className={`flex items-center justify-center gap-1 py-1.5 rounded-lg border text-[11px] font-black cursor-pointer ${
                  paymentMethod === 'cash'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : isDark
                      ? 'bg-zinc-900 border-zinc-700 text-zinc-300'
                      : 'bg-white border-slate-300 text-slate-700'
                }`}
              >
                <Banknote className="w-3.5 h-3.5" />
                <span>{t('Cash', 'Taslimu')}</span>
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('mobile')}
                className={`flex items-center justify-center gap-1 py-1.5 rounded-lg border text-[11px] font-black cursor-pointer ${
                  paymentMethod === 'mobile'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : isDark
                      ? 'bg-zinc-900 border-zinc-700 text-zinc-300'
                      : 'bg-white border-slate-300 text-slate-700'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>{t('Mobile', 'Simu')}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Footer Totals & Submit */}
      <div
        className={`p-3.5 border-t space-y-1.5 text-xs shrink-0 ${
          isDark ? 'border-zinc-800 bg-zinc-950/60' : 'border-slate-200 bg-slate-50/80'
        }`}
      >
        <div className="flex justify-between">
          <span className={textMuted}>{t('Items:', 'Nguo:')}</span>
          <span className={`font-black ${textPrimary}`}>{totalItems}</span>
        </div>
        <div className="flex justify-between">
          <span className={textMuted}>{t('Items Base Total:', 'Jumla ya Nguo:')}</span>
          <span className={`font-semibold ${textPrimary}`}>TZS {addCommas(itemsBaseTotal)}</span>
        </div>
        {isExpress && (
          <div className="flex justify-between text-amber-500 font-semibold">
            <span>{t('Express Fee:', 'Express:')}</span>
            <span>+TZS {addCommas(serviceConfig.express)}</span>
          </div>
        )}
        {appliedDiscount > 0 && (
          <div className="flex justify-between text-orange-400 font-bold">
            <span>{t('Discount (Expense):', 'Punguzo (Matumizi):')}</span>
            <span>-TZS {addCommas(appliedDiscount)}</span>
          </div>
        )}
        <div className="flex justify-between pt-1.5 border-t border-inherit text-sm font-black">
          <span className={isDark ? 'text-blue-400' : 'text-blue-700'}>
            {t('Total Cost:', 'Jumla:')}
          </span>
          <span className="text-blue-500">TZS {addCommas(totalCost)}</span>
        </div>

        <button
          type="submit"
          disabled={isPlacingOrder}
          className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-blue-600/20 cursor-pointer disabled:opacity-60 mt-1"
        >
          {isPlacingOrder ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{t('Placing Order...', 'Inaweka Oda...')}</span>
            </>
          ) : (
            <>
              <Send className="w-4 h-4" />
              <span>{t('Place Order & Send SMS', 'Weka Oda na Tuma SMS')}</span>
            </>
          )}
        </button>
      </div>
    </form>
  );

  return (
    <div className="space-y-4 animate-in fade-in duration-300 pb-24 lg:pb-6">
      {/* Header Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {!ordersPanelOpen && (
            <button
              type="button"
              onClick={() => setOrdersPanelOpen(true)}
              className={`hidden xl:flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-black cursor-pointer ${
                isDark
                  ? 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-blue-400'
                  : 'bg-white hover:bg-blue-50 border-slate-300 text-blue-700 shadow-xs'
              }`}
              title={t('Open Recorded Orders', 'Fungua Oda Zilizorekodiwa')}
            >
              <PanelLeftOpen className="w-4 h-4" />
              <span>{t('Orders', 'Oda')}</span>
            </button>
          )}
          <div className="p-2.5 rounded-2xl bg-gradient-to-tr from-blue-600 to-cyan-500 text-white shadow-md shadow-blue-500/25">
            <Receipt className="w-5 h-5" />
          </div>
          <div>
            <h1 className={`text-lg sm:text-2xl font-black tracking-tight ${textPrimary}`}>
              {t('POS Order & Expense Recorder', 'Kurekodi Oda na Matumizi (POS)')}
            </h1>
            <p className={`text-xs font-medium ${textMuted}`}>
              {t(
                'Live orders panel, catalog, Extra Care, discounts & backdated expenses',
                'Orodha ya oda, nguo, Extra Care, punguzo na matumizi'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Mobile / Tablet button for Recorded Orders Drawer */}
          <button
            type="button"
            onClick={() => setMobileOrdersDrawerOpen(true)}
            className={`xl:hidden flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-black cursor-pointer ${
              isDark
                ? 'bg-zinc-900 border-blue-500/40 text-blue-400'
                : 'bg-white border-blue-300 text-blue-700 shadow-xs'
            }`}
          >
            <PanelLeftOpen className="w-4 h-4" />
            <span>{t('Recorded Orders', 'Oda')}</span>
          </button>

          {/* Branch Switcher */}
          <div ref={branchMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setBranchMenuOpen((o) => !o)}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-extrabold cursor-pointer ${
                isDark
                  ? 'bg-zinc-900 hover:bg-zinc-800 border-blue-500/40 text-white'
                  : 'bg-white hover:bg-blue-50 border-blue-300 text-slate-900 shadow-xs'
              }`}
            >
              <Store className="w-4 h-4 text-blue-500" />
              <span className="text-blue-500 font-black">{selectedBranch}</span>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
            </button>

            {branchMenuOpen && (
              <div
                className={`absolute right-0 mt-1.5 w-52 rounded-xl border shadow-2xl overflow-hidden z-40 ${
                  isDark ? 'bg-zinc-900 border-zinc-700' : 'bg-white border-slate-200'
                }`}
              >
                <div className={`px-3 py-2 border-b text-[10px] font-black uppercase tracking-wider ${isDark ? 'border-zinc-800 text-zinc-400' : 'border-slate-100 text-slate-500'}`}>
                  {t('Select Store / Branch', 'Chagua Tawi / Duka')}
                </div>
                {branches.map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => {
                      setSelectedBranch(b);
                      setBranchMenuOpen(false);
                      toast.info(`Active branch switched to ${b}`);
                    }}
                    className={`w-full px-3.5 py-2 text-left text-xs font-bold flex items-center justify-between cursor-pointer ${
                      b === selectedBranch
                        ? 'bg-blue-500/15 text-blue-500'
                        : isDark
                          ? 'text-zinc-200 hover:bg-zinc-800'
                          : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span>{b}</span>
                    {b === selectedBranch && <Check className="w-4 h-4 text-blue-500" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleOpenExpenseModal}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black shadow-md shadow-amber-500/20 cursor-pointer"
          >
            <Wallet className="w-4 h-4" />
            <span>{t('Record Expense', 'Weka Matumizi')}</span>
          </button>

          <Link
            to="/admin/branch-sales"
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-extrabold ${
              isDark
                ? 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/30 text-emerald-400'
                : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-700 shadow-xs'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>{t('Branch Sales', 'Mauzo ya Matawi')}</span>
          </Link>

          <button
            type="button"
            onClick={() => setLang((prev) => (prev === 'en' ? 'sw' : 'en'))}
            className={`flex items-center gap-1 px-2.5 py-2 rounded-xl border text-xs font-extrabold cursor-pointer ${
              isDark
                ? 'bg-zinc-900 border-zinc-800 text-zinc-200'
                : 'bg-white border-slate-200 text-slate-700 shadow-xs'
            }`}
          >
            <Languages className="w-4 h-4 text-blue-500" />
            <span>{lang === 'en' ? 'SW' : 'EN'}</span>
          </button>
        </div>
      </div>

      {/* Live Pricing Strip */}
      <div className={`px-3.5 py-1.5 rounded-xl border flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-semibold ${cardBg}`}>
        <span className="inline-flex items-center gap-1 text-amber-500 font-black">
          <Sparkles className="w-3.5 h-3.5" /> Live Rates:
        </span>
        <span className={textMuted}>Markup: <strong className={textPrimary}>+{serviceConfig.laundryMarkup.toFixed(1)}%</strong></span>
        <span className={textMuted}>Iron: <strong className={textPrimary}>{serviceConfig.ironPercent}%</strong></span>
        <span className={textMuted}>Pack: <strong className={textPrimary}>{serviceConfig.packagingPercent}%</strong></span>
        <span className={textMuted}>VIP: <strong className={textPrimary}>{serviceConfig.vipPercent}%</strong></span>
        <span className={textMuted}>Express: <strong className="text-amber-500">TZS {addCommas(serviceConfig.express)}</strong></span>
        <span className={textMuted}>Care: <strong className="text-cyan-400">+TZS {addCommas(serviceConfig.extraCare)}/item</strong></span>
      </div>

      {/* 3-Pane Responsive Workspace: Left PosOrders (OPEN by default!) | Center Catalog | Right Cart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 lg:grid-cols-12 gap-3.5 items-start">
        {/* Left Recorded Orders Panel (Desktop xl+, open by default) */}
        {ordersPanelOpen && (
          <div
            className={`hidden xl:flex xl:col-span-3 flex-col rounded-2xl border overflow-hidden sticky top-4 h-[calc(100vh-8rem)] ${cardBg}`}
          >
            <PosOrdersPanel
              selectedBranch={selectedBranch}
              isDark={isDark}
              lang={lang}
              onClose={() => setOrdersPanelOpen(false)}
            />
          </div>
        )}

        {/* Center Catalog */}
        <div
          className={`${
            ordersPanelOpen ? 'xl:col-span-6' : 'xl:col-span-8'
          } lg:col-span-8 space-y-3`}
        >
          <div className="relative">
            <Search className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${textMuted}`} />
            <input
              type="text"
              value={catalogSearch}
              onChange={(e) => setCatalogSearch(e.target.value)}
              placeholder={t(
                'Search laundry types (e.g. Shirt, Suruali)...',
                'Tafuta aina za nguo (mf. Shati, Suruali)...'
              )}
              className={`w-full pl-10 pr-9 py-2.5 rounded-2xl border text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${inputBg}`}
            />
            {catalogSearch && (
              <button
                type="button"
                onClick={() => setCatalogSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-blue-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {isLoadingCloths ? (
            <div className={`p-14 rounded-2xl border flex flex-col items-center gap-2 ${cardBg}`}>
              <Loader2 className="w-7 h-7 animate-spin text-blue-500" />
              <p className={`text-xs font-semibold ${textMuted}`}>
                {t('Loading laundry items...', 'Inapakia orodha ya nguo...')}
              </p>
            </div>
          ) : displayedCloths.length === 0 ? (
            <div className={`p-12 rounded-2xl border text-center ${cardBg}`}>
              <Shirt className="w-8 h-8 mx-auto mb-2 text-zinc-500" />
              <p className={`text-sm font-bold ${textPrimary}`}>
                {cloths.length === 0
                  ? t('No laundry items configured.', 'Hakuna huduma za dobi zilizowekwa.')
                  : t('No items match your search.', 'Hakuna bidhaa zinazolingana.')}
              </p>
            </div>
          ) : (
            <div className={`grid grid-cols-1 sm:grid-cols-2 ${ordersPanelOpen ? '2xl:grid-cols-3' : 'xl:grid-cols-3'} gap-2.5`}>
              {displayedCloths.map((item) => {
                const price =
                  markedUpPrices[item.id] ??
                  computeMarkedUpPrice(item.basePrice, serviceConfig.laundryMarkup);
                const selectedSubs: LaundrySubService[] = cardSubServices[item.id]?.length
                  ? cardSubServices[item.id]
                  : ['wash'];
                const compoundKey = getCompoundKey(item.id, selectedSubs);
                const currentQty = cartLines[compoundKey]?.quantity ?? 0;
                const totalQtyInCart = getTotalQtyForItem(item.id);
                const isPanelOpen = totalQtyInCart > 0 || Boolean(openSubPanels[item.id]);

                return (
                  <div
                    key={item.id}
                    onClick={() => handleAddItem(item)}
                    className={`rounded-2xl border-2 p-2.5 flex flex-col gap-2 transition-all cursor-pointer select-none active:scale-[0.985] ${
                      totalQtyInCart > 0
                        ? isDark
                          ? 'bg-zinc-900 border-blue-500 shadow-md shadow-blue-500/15'
                          : 'bg-white border-blue-500 shadow-md shadow-blue-500/10'
                        : isDark
                          ? 'bg-zinc-900/80 border-zinc-800 hover:border-zinc-700'
                          : 'bg-white border-slate-200 hover:border-slate-300 shadow-xs'
                    }`}
                  >
                    <div className="flex gap-2.5 items-center">
                      <div className={`w-14 h-14 rounded-xl overflow-hidden shrink-0 flex items-center justify-center ${isDark ? 'bg-zinc-950' : 'bg-slate-100'}`}>
                        {item.imgURL ? (
                          <img
                            src={item.imgURL}
                            alt={item.name}
                            className="w-full h-full object-cover"
                            loading="lazy"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.display = 'none';
                            }}
                          />
                        ) : (
                          <Shirt className="w-6 h-6 text-blue-500/60" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-1">
                          <h3 className={`text-xs font-black truncate ${textPrimary}`}>{item.name}</h3>
                          {totalQtyInCart > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[9px] font-black shrink-0">
                              {totalQtyInCart}
                            </span>
                          )}
                        </div>
                        <p className={`text-[11px] font-extrabold mt-0.5 ${textMuted}`}>
                          TZS {addCommas(price)}
                        </p>
                      </div>
                    </div>

                    {isPanelOpen && (
                      <div
                        className={`pt-2 border-t flex flex-wrap gap-1 ${isDark ? 'border-zinc-800' : 'border-slate-200'}`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        {SUB_SERVICE_OPTIONS.map((sub) => {
                          const active = selectedSubs.includes(sub.id);
                          return (
                            <button
                              key={sub.id}
                              type="button"
                              onClick={() => handleToggleSubService(item.id, sub.id)}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-black cursor-pointer border ${
                                active
                                  ? 'bg-blue-600 text-white border-blue-600'
                                  : isDark
                                    ? 'bg-zinc-800 text-zinc-300 border-zinc-700'
                                    : 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {active ? '✓ ' : ''}
                              {t(sub.en, sub.sw)}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div
                      className="flex items-center justify-end gap-1.5 mt-auto"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {currentQty > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleDecrementLine(compoundKey, item.id)}
                            className="w-7 h-7 rounded-full bg-rose-500/15 text-rose-500 flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className={`min-w-[20px] text-center text-xs font-black ${textPrimary}`}>
                            {currentQty}
                          </span>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => handleAddItem(item)}
                        className="w-7 h-7 rounded-full bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center shadow-sm cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Sticky Order & Customer Form */}
        <div
          className={`hidden lg:flex ${
            ordersPanelOpen ? 'xl:col-span-3' : 'xl:col-span-4'
          } lg:col-span-4 flex-col rounded-2xl border overflow-hidden sticky top-4 h-[calc(100vh-8rem)] ${cardBg}`}
        >
          {renderOrderPanel()}
        </div>
      </div>

      {/* Mobile / Tablet Left Recorded Orders Drawer */}
      {mobileOrdersDrawerOpen && (
        <div className="xl:hidden fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex justify-start">
          <div
            className={`w-full max-w-md h-full flex flex-col border-r shadow-2xl ${
              isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
            }`}
          >
            <PosOrdersPanel
              selectedBranch={selectedBranch}
              isDark={isDark}
              lang={lang}
              onClose={() => setMobileOrdersDrawerOpen(false)}
            />
          </div>
          <div className="flex-1" onClick={() => setMobileOrdersDrawerOpen(false)} />
        </div>
      )}

      {/* Mobile Bottom Cart Bar */}
      {totalItems > 0 && (
        <div
          className={`lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t px-4 py-3 flex items-center justify-between gap-3 backdrop-blur-xl ${
            isDark ? 'bg-zinc-900/95 border-zinc-800' : 'bg-white/95 border-slate-200 shadow-lg'
          }`}
        >
          <div>
            <div className="flex items-center gap-2">
              <span className={`text-xs font-semibold ${textMuted}`}>
                {totalItems} {t('Items', 'Nguo')}
              </span>
              <button
                type="button"
                onClick={handleClearCart}
                className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-500 text-[10px] font-black cursor-pointer"
              >
                {t('Clear', 'Futa')}
              </button>
            </div>
            <p className="text-base font-black text-blue-500">TZS {addCommas(totalCost)}</p>
          </div>
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
          >
            <ShoppingCart className="w-4 h-4" />
            <span>{t('Review & Order', 'Kagua & Weka Oda')}</span>
          </button>
        </div>
      )}

      {/* Mobile Cart Drawer */}
      {mobileCartOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex justify-end">
          <div
            className={`w-full max-w-md h-full flex flex-col border-l shadow-2xl ${
              isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
            }`}
          >
            {renderOrderPanel()}
          </div>
        </div>
      )}

      {/* Record Expense Modal (Admin Backdating) */}
      {expenseOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            className={`w-full max-w-md rounded-2xl border overflow-hidden shadow-2xl ${
              isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
            }`}
          >
            <div className={`px-5 py-4 border-b flex items-center justify-between ${isDark ? 'border-zinc-800' : 'border-slate-200'}`}>
              <div>
                <h3 className={`text-base font-black ${textPrimary}`}>
                  {t('Record Expense', 'Weka Matumizi')}
                </h3>
                <p className={`text-xs ${textMuted}`}>
                  {t('Branch', 'Tawi')}: <strong className={textPrimary}>{selectedBranch}</strong>
                </p>
              </div>
              <button type="button" onClick={() => setExpenseOpen(false)} className={`p-1.5 cursor-pointer ${textMuted}`}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveExpense} className="p-5 space-y-4 text-xs">
              {expenseError && (
                <div className="p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-400 font-bold">
                  {expenseError}
                </div>
              )}

              <div
                className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                  isBackdatedExpense
                    ? isDark
                      ? 'border-amber-500/50 bg-amber-500/10'
                      : 'border-amber-400 bg-amber-50'
                    : isDark
                      ? 'border-zinc-800 bg-zinc-950/60'
                      : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Calendar className={`w-4 h-4 ${isBackdatedExpense ? 'text-amber-500' : 'text-blue-500'}`} />
                  <div>
                    <p className={`text-[10px] font-bold ${textMuted}`}>
                      {t('Expense Date (Admin can backdate)', 'Tarehe ya Matumizi')}
                    </p>
                    <input
                      type="date"
                      max={todayStr}
                      min="2020-01-01"
                      value={expenseDateStr}
                      onChange={(e) => setExpenseDateStr(e.target.value || todayStr)}
                      className={`bg-transparent font-black text-xs focus:outline-none cursor-pointer ${textPrimary}`}
                    />
                  </div>
                </div>
                {isBackdatedExpense && (
                  <button
                    type="button"
                    onClick={() => setExpenseDateStr(todayStr)}
                    className="px-2 py-1 rounded-lg bg-blue-500/15 text-blue-500 font-black text-[10px] cursor-pointer"
                  >
                    {t('Today', 'Leo')}
                  </button>
                )}
              </div>

              <div>
                <label className={`block font-bold mb-1 ${textPrimary}`}>
                  {t('Expense Amount (TZS)', 'Kiasi cha Matumizi (TZS)')} *
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(e.target.value)}
                  placeholder="e.g. 5000"
                  className={`w-full px-3 py-2 rounded-xl border font-mono font-bold ${inputBg}`}
                />
              </div>

              <div>
                <label className={`block font-bold mb-1 ${textPrimary}`}>
                  {t('Search Expense Type', 'Tafuta Aina ya Matumizi')} *
                </label>
                <input
                  type="text"
                  value={expenseSearch}
                  onChange={(e) => setExpenseSearch(e.target.value)}
                  placeholder={t('Filter expense types...', 'Chuja aina ya matumizi...')}
                  className={`w-full px-3 py-2 rounded-xl border ${inputBg}`}
                />
                {(expenseSearch || !selectedExpenseType) && (
                  <div className={`mt-2 max-h-36 overflow-y-auto rounded-xl border ${isDark ? 'border-zinc-800 bg-zinc-950/60' : 'border-slate-200 bg-slate-50'}`}>
                    {matchingExpenseTypes.map((et) => (
                      <button
                        key={et.id}
                        type="button"
                        onClick={() => {
                          setSelectedExpenseType(et.name);
                          setExpenseSearch('');
                        }}
                        className={`w-full px-3 py-2 text-left font-bold border-b last:border-b-0 cursor-pointer ${
                          isDark ? 'border-zinc-800 text-zinc-200 hover:bg-blue-500/15' : 'border-slate-200 text-slate-800 hover:bg-blue-50'
                        }`}
                      >
                        {et.name}
                      </button>
                    ))}
                  </div>
                )}
                {selectedExpenseType && (
                  <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-600 text-white font-black">
                    <span>{selectedExpenseType}</span>
                    <button type="button" onClick={() => setSelectedExpenseType('')} className="cursor-pointer">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setExpenseOpen(false)}
                  className={`px-4 py-2 rounded-xl border font-bold cursor-pointer ${
                    isDark ? 'border-zinc-700 text-zinc-300' : 'border-slate-300 text-slate-700'
                  }`}
                >
                  {t('Cancel', 'Ghairi')}
                </button>
                <button
                  type="submit"
                  disabled={isSavingExpense}
                  className="px-5 py-2 rounded-xl bg-blue-600 text-white font-black cursor-pointer disabled:opacity-50"
                >
                  {isSavingExpense ? t('Saving...', 'Inahifadhi...') : t('Save Expense', 'Hifadhi')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Order Confirmation Modal */}
      {confirmation && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className={`w-full max-w-md rounded-2xl border p-5 space-y-4 shadow-2xl ${isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'}`}>
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-500">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className={`text-base font-black ${textPrimary}`}>
                  {t('Order Confirmed', 'Oda Imethibitishwa')}
                </h3>
                <p className={`text-xs ${textMuted}`}>{confirmation.branch}</p>
              </div>
            </div>

            <div className={`p-3.5 rounded-xl border space-y-1.5 text-xs ${isDark ? 'bg-zinc-950/70 border-zinc-800' : 'bg-slate-50 border-slate-200'}`}>
              <div className="flex justify-between">
                <span className={textMuted}>{t('Receipt No:', 'Namba ya Risiti:')}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(confirmation.orderNumber);
                    setCopiedOid(true);
                    setTimeout(() => setCopiedOid(false), 1600);
                  }}
                  className="inline-flex items-center gap-1 font-mono font-black text-blue-500 cursor-pointer"
                >
                  <span>{confirmation.orderNumber}</span>
                  {copiedOid ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
              <div className="flex justify-between">
                <span className={textMuted}>{t('Total Items:', 'Jumla ya Nguo:')}</span>
                <span className={`font-black ${textPrimary}`}>{confirmation.totalItems}</span>
              </div>
              {confirmation.appliedDiscount > 0 && (
                <>
                  <div className="flex justify-between">
                    <span className={textMuted}>{t('Original Price:', 'Bei ya Awali:')}</span>
                    <span className={`font-semibold ${textPrimary}`}>TZS {addCommas(confirmation.subtotalCost)}</span>
                  </div>
                  <div className="flex justify-between text-orange-400 font-bold">
                    <span>{t('Discount (Expense):', 'Punguzo:')}</span>
                    <span>-TZS {addCommas(confirmation.appliedDiscount)}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between font-black text-sm">
                <span className={textPrimary}>{t('Total Cost:', 'Jumla:')}</span>
                <span className="text-blue-500">TZS {addCommas(confirmation.totalCost)}</span>
              </div>
              <div className="flex justify-between">
                <span className={textMuted}>{t('SMS Status:', 'Hali ya SMS:')}</span>
                <span className={`font-black ${confirmation.smsSent ? 'text-emerald-500' : 'text-amber-500'}`}>
                  {confirmation.smsSent
                    ? t(`Sent to ${confirmation.phone}`, `Imetumwa kwa ${confirmation.phone}`)
                    : t('Delivery failed (retry from panel)', 'Imeshindwa kutumwa')}
                </span>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setConfirmation(null);
                  handleClearCartAndInputs();
                }}
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black cursor-pointer"
              >
                {t('Done / New Order', 'Maliza / Oda Mpya')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
