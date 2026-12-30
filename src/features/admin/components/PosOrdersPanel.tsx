/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  X,
  Copy,
  Check,
  Phone,
  FileEdit,
  CheckCircle2,
  Zap,
  ShieldCheck,
  Tag,
  Banknote,
  Smartphone,
  Ban,
  MessageSquare,
  Trash2,
  Loader2,
  Info,
  AlertTriangle,
  PanelLeftClose,
  Receipt,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  adminPosService,
  addCommas,
  formatDisplayDateTime,
  formatStatusTimestamp,
  fuzzyMatch,
  hasCustomInfo,
  parseItemDescription,
  parseOrderInt,
  PosOrderDoc,
  splitItemsDescription,
  stripServiceMarkers,
} from '../services/adminPosService';

interface PosOrdersPanelProps {
  selectedBranch: string;
  isDark: boolean;
  lang: 'en' | 'sw';
  onClose?: () => void;
}

type FilterMode = 'new' | 'all' | 'unpaid' | 'info';

const STATUS_LIST = ['received', 'washing', 'ironing', 'ready', 'delivered', 'cancelled'] as const;

const statusLabel = (st: string, lang: 'en' | 'sw') => {
  const s = st.toLowerCase();
  if (lang === 'sw') {
    switch (s) {
      case 'received': return 'IMEPOKELEWA';
      case 'washing': return 'INAFULIWA';
      case 'ironing': return 'INAPIGWA PASI';
      case 'ready': return 'TAYARI';
      case 'delivered': return 'IMEKABIDHIWA';
      case 'cancelled': return 'IMEGHAIRISHWA';
    }
  }
  return s.toUpperCase();
};

const statusBadgeCls = (st: string, isCancelled?: boolean) => {
  const s = st.toLowerCase();
  if (isCancelled || s === 'cancelled') return 'bg-rose-500/15 text-rose-500 border-rose-500/30';
  if (s === 'washing') return 'bg-blue-500/15 text-blue-500 border-blue-500/30';
  if (s === 'ironing') return 'bg-amber-500/15 text-amber-500 border-amber-500/30';
  if (s === 'ready') return 'bg-yellow-500/15 text-yellow-500 border-yellow-500/30';
  if (s === 'delivered') return 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30';
  return 'bg-zinc-500/15 text-zinc-400 border-zinc-500/30';
};

const subServiceBadgeCls = (s: string) => {
  const k = s.toLowerCase();
  if (k === 'wash') return 'bg-blue-600 text-white';
  if (k === 'iron') return 'bg-orange-600 text-white';
  if (k === 'packaging') return 'bg-teal-600 text-white';
  if (k === 'vip') return 'bg-purple-600 text-white';
  if (k === 'care') return 'bg-cyan-600 text-white';
  return 'bg-slate-600 text-white';
};

export const PosOrdersPanel: React.FC<PosOrdersPanelProps> = ({
  selectedBranch,
  isDark,
  lang,
  onClose,
}) => {
  const t = (en: string, sw: string) => (lang === 'en' ? en : sw);

  const [orders, setOrders] = useState<PosOrderDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('new');
  const [scopeAllBranches, setScopeAllBranches] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Order Details Modal
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const activeOrder = useMemo(
    () => orders.find((o) => o.Oid === activeOrderId || o.id === activeOrderId) || null,
    [orders, activeOrderId]
  );
  const [isUpdating, setIsUpdating] = useState(false);
  const [isResendingSms, setIsResendingSms] = useState(false);

  // Add / Update Info Modal
  const [infoModalOrder, setInfoModalOrder] = useState<PosOrderDoc | null>(null);
  const [infoDraft, setInfoDraft] = useState('');
  const [isSavingInfo, setIsSavingInfo] = useState(false);

  // Sub-confirm modals inside Order Details
  const [readyPromptOrder, setReadyPromptOrder] = useState<PosOrderDoc | null>(null);
  const [deliveredPaymentOrder, setDeliveredPaymentOrder] = useState<PosOrderDoc | null>(null);
  const [deliveredClearInfoState, setDeliveredClearInfoState] = useState<{
    order: PosOrderDoc;
    method: 'cash' | 'mobile';
  } | null>(null);
  const [unpaidConfirmOrder, setUnpaidConfirmOrder] = useState<PosOrderDoc | null>(null);
  const [markPaidConfirm, setMarkPaidConfirm] = useState<{
    order: PosOrderDoc;
    method: 'cash' | 'mobile';
  } | null>(null);
  const [deleteConfirmOrder, setDeleteConfirmOrder] = useState<PosOrderDoc | null>(null);
  const [resendConfirmOrder, setResendConfirmOrder] = useState<PosOrderDoc | null>(null);

  useEffect(() => {
    const unsub = adminPosService.subscribePosOrders(
      (list) => {
        setOrders(list);
        setLoading(false);
      },
      () => {
        setLoading(false);
        toast.error('Failed to load POS orders');
      }
    );
    return () => unsub();
  }, []);

  const todayStr = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  }, []);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      if (!scopeAllBranches && selectedBranch) {
        if (o.branch.trim().toLowerCase() !== selectedBranch.trim().toLowerCase()) return false;
      }

      if (filterMode === 'new') {
        if (!o.time.includes(todayStr)) return false;
      } else if (filterMode === 'unpaid') {
        if (o.paid) return false;
      } else if (filterMode === 'info') {
        if (!hasCustomInfo(o.instructions)) return false;
      }

      if (q) {
        const matchId = o.Oid.toLowerCase().includes(q);
        const matchName = fuzzyMatch(o.uname, q);
        const matchItems = fuzzyMatch(o.name, q);
        const matchBranch = o.branch.toLowerCase().includes(q);
        const matchPhone = o.no.toLowerCase().includes(q);
        const matchTime = formatDisplayDateTime(o.time).toLowerCase().includes(q);
        return matchId || matchName || matchItems || matchBranch || matchPhone || matchTime;
      }
      return true;
    });
  }, [orders, scopeAllBranches, selectedBranch, filterMode, searchQuery, todayStr]);

  const handleCopy = (id: string, label = 'Order ID') => {
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    toast.success(`${label} copied!`);
    setTimeout(() => setCopiedId(null), 1600);
  };

  // Info modal open
  const openInfoModal = (order: PosOrderDoc) => {
    const exists = hasCustomInfo(order.instructions);
    setInfoDraft(exists ? String(order.instructions || '').trim() : '');
    setInfoModalOrder(order);
  };

  const handleSaveInfo = async () => {
    if (!infoModalOrder) return;
    const existed = hasCustomInfo(infoModalOrder.instructions);
    setIsSavingInfo(true);
    try {
      await adminPosService.updateOrderInstructions(infoModalOrder.Oid, infoDraft);
      toast.success(
        existed
          ? t('Information updated!', 'Taarifa zimesasishwa!')
          : t('Information added!', 'Taarifa zimewekwa!')
      );
      setInfoModalOrder(null);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save info');
    } finally {
      setIsSavingInfo(false);
    }
  };

  const handleClearInfo = async (orderId: string) => {
    try {
      await adminPosService.updateOrderInstructions(orderId, '');
      toast.success(t('Information cleared!', 'Taarifa zimefutwa!'));
    } catch (err: any) {
      toast.error(err?.message || 'Failed to clear info');
    }
  };

  // Status click handler
  const handleStatusClick = async (order: PosOrderDoc, nextStatus: string) => {
    if (order.status === nextStatus) return;
    if (nextStatus === 'ready') {
      setReadyPromptOrder(order);
      return;
    }
    if (nextStatus === 'delivered') {
      if (!order.paid) {
        setDeliveredPaymentOrder(order);
      } else {
        const method: 'cash' | 'mobile' =
          String(order.paymentMethod || '').toLowerCase() === 'mobile' ? 'mobile' : 'cash';
        if (hasCustomInfo(order.instructions)) {
          setDeliveredClearInfoState({ order, method });
        } else {
          await finalizeDelivered(order, method, false);
        }
      }
      return;
    }

    setIsUpdating(true);
    try {
      await adminPosService.updateOrderStatus(order.Oid, nextStatus);
      toast.success(t(`Status updated to ${nextStatus}`, `Hali imesasishwa kuwa ${nextStatus}`));
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update status');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleReadyConfirm = async (order: PosOrderDoc, sendSms: boolean) => {
    setReadyPromptOrder(null);
    setIsUpdating(true);
    try {
      await adminPosService.updateOrderStatus(order.Oid, 'ready');
      if (sendSms) {
        const res = await adminPosService.sendReadySms(order);
        toast[res.sent ? 'success' : 'warning'](
          res.sent
            ? t(`Order Ready & SMS sent to ${order.no}!`, `Oda Tayari na SMS imetumwa kwa ${order.no}!`)
            : t('Order Ready, but SMS failed.', 'Oda Tayari, lakini SMS imeshindwa.')
        );
      } else {
        toast.success(t('Order marked Ready!', 'Oda imewekwa Tayari!'));
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update status');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDeliveredMethodChosen = async (order: PosOrderDoc, method: 'cash' | 'mobile') => {
    setDeliveredPaymentOrder(null);
    if (hasCustomInfo(order.instructions)) {
      setDeliveredClearInfoState({ order, method });
    } else {
      await finalizeDelivered(order, method, false);
    }
  };

  const finalizeDelivered = async (
    order: PosOrderDoc,
    method: 'cash' | 'mobile',
    clearInfo: boolean
  ) => {
    setDeliveredClearInfoState(null);
    setIsUpdating(true);
    try {
      await adminPosService.updateOrderStatus(order.Oid, 'delivered', {
        paymentMethod: method,
        clearInstructions: clearInfo,
      });
      toast.success(t('Order marked Delivered & Paid!', 'Oda Imekabidhiwa na Imelipiwa!'));
    } catch (err: any) {
      toast.error(err?.message || 'Failed to mark delivered');
    } finally {
      setIsUpdating(false);
    }
  };

  const handlePaymentMethodClick = async (order: PosOrderDoc, method: 'cash' | 'mobile') => {
    const currMethod = String(order.paymentMethod || 'cash').toLowerCase();
    if (order.paid && currMethod === method) return;
    if (!order.paid) {
      setMarkPaidConfirm({ order, method });
      return;
    }
    setIsUpdating(true);
    try {
      await adminPosService.updateOrderPaymentMethod(order.Oid, method);
      toast.success(t(`Payment method set to ${method}`, `Malipo yamebadilishwa kuwa ${method}`));
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update payment method');
    } finally {
      setIsUpdating(false);
    }
  };

  const confirmMarkPaid = async () => {
    if (!markPaidConfirm) return;
    const { order, method } = markPaidConfirm;
    setMarkPaidConfirm(null);
    setIsUpdating(true);
    try {
      await adminPosService.updateOrderPaymentMethod(order.Oid, method);
      toast.success(t(`Marked Paid (${method})!`, `Imewekwa Imelipiwa (${method})!`));
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update payment');
    } finally {
      setIsUpdating(false);
    }
  };

  const confirmMarkUnpaid = async () => {
    if (!unpaidConfirmOrder) return;
    const order = unpaidConfirmOrder;
    setUnpaidConfirmOrder(null);
    setIsUpdating(true);
    try {
      await adminPosService.markOrderUnpaid(order.Oid);
      toast.success(
        t('Marked as Unpaid (recorded as debt)', 'Imewekwa Haijalipiwa (deni)')
      );
    } catch (err: any) {
      toast.error(err?.message || 'Failed to mark unpaid');
    } finally {
      setIsUpdating(false);
    }
  };

  const confirmResendSms = async () => {
    if (!resendConfirmOrder) return;
    const order = resendConfirmOrder;
    setResendConfirmOrder(null);
    setIsResendingSms(true);
    try {
      const res = await adminPosService.resendOrderSms(order);
      if (res.sent) {
        toast.success(
          res.type === 'ready'
            ? t(`Ready SMS resent to ${order.no}!`, `SMS ya tayari imetumwa tena kwa ${order.no}!`)
            : t(`Receipt SMS resent to ${order.no}!`, `SMS ya risiti imetumwa tena kwa ${order.no}!`)
        );
      } else {
        toast.error(res.error || t('Failed to resend SMS.', 'Imeshindwa kutuma SMS.'));
      }
    } finally {
      setIsResendingSms(false);
    }
  };

  const confirmDeleteOrder = async () => {
    if (!deleteConfirmOrder) return;
    const order = deleteConfirmOrder;
    setDeleteConfirmOrder(null);
    setIsUpdating(true);
    try {
      await adminPosService.deletePosOrder(order.Oid);
      toast.success(t('Order deleted successfully!', 'Oda imefutwa!'));
      setActiveOrderId(null);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete order');
    } finally {
      setIsUpdating(false);
    }
  };

  const textPrimary = isDark ? 'text-white' : 'text-slate-900';
  const textMuted = isDark ? 'text-zinc-400' : 'text-slate-500';
  const inputBg = isDark
    ? 'bg-zinc-950 border-zinc-800 text-white placeholder:text-zinc-500'
    : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400';

  const redText = isDark ? 'text-[#db4e4e]' : 'text-[#811c0a]';
  const greenText = isDark ? 'text-[#43c452]' : 'text-[#147507]';

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div
        className={`p-3.5 border-b space-y-2.5 shrink-0 ${
          isDark ? 'border-zinc-800 bg-zinc-950/50' : 'border-slate-200 bg-slate-50/80'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Receipt className="w-4 h-4 text-blue-500 shrink-0" />
            <div className="min-w-0">
              <h2 className={`text-sm font-black truncate ${textPrimary}`}>
                {t('Recorded Orders', 'Oda Zilizorekodiwa')}
              </h2>
              <p className={`text-[10px] font-bold truncate ${textMuted}`}>
                {scopeAllBranches
                  ? t('All Branches', 'Matawi Yote')
                  : `${t('Branch', 'Tawi')}: ${selectedBranch}`}{' '}
                • {filteredOrders.length}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setScopeAllBranches((v) => !v)}
              className={`px-2 py-1 rounded-lg text-[10px] font-black border cursor-pointer transition-colors ${
                scopeAllBranches
                  ? 'bg-blue-600 text-white border-blue-600'
                  : isDark
                    ? 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:bg-zinc-800'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
              }`}
              title="Toggle branch filter"
            >
              {scopeAllBranches ? t('All', 'Zote') : selectedBranch.slice(0, 6)}
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className={`p-1.5 rounded-lg cursor-pointer ${textMuted} hover:text-blue-500`}
                title={t('Close orders panel', 'Funga orodha ya oda')}
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${textMuted}`} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('Search ID, name, phone...', 'Tafuta ID, jina, simu...')}
            className={`w-full pl-8 pr-7 py-1.5 rounded-xl border text-[11px] font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${inputBg}`}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-blue-500 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1 overflow-x-auto scrollbar-none pb-0.5">
          {(
            [
              { id: 'new', en: 'New Today', sw: 'Mpya Leo' },
              { id: 'all', en: 'All', sw: 'Zote' },
              { id: 'unpaid', en: 'Unpaid', sw: 'Hazijalipiwa' },
              { id: 'info', en: 'With Info', sw: 'Zenye Taarifa' },
            ] as { id: FilterMode; en: string; sw: string }[]
          ).map((f) => {
            const active = filterMode === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterMode(f.id)}
                className={`px-2.5 py-1 rounded-full text-[10px] font-black whitespace-nowrap cursor-pointer transition-all border ${
                  active
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : isDark
                      ? 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                      : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                }`}
              >
                {t(f.en, f.sw)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Orders List */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
        {loading ? (
          <div className="py-12 flex flex-col items-center gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
            <p className={`text-xs ${textMuted}`}>{t('Loading orders...', 'Inapakia oda...')}</p>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="py-12 text-center px-3">
            <p className={`text-xs font-bold ${textMuted}`}>
              {t('No matching orders found.', 'Hakuna oda zilizolingana.')}
            </p>
          </div>
        ) : (
          filteredOrders.map((o) => {
            const isExpress = o.name.includes('[EXPRESS SERVICE]');
            const isExtraCare = o.name.includes('[EXTRA CARE]') || o.extraCare === true;
            const discountVal = parseOrderInt(o.discount);
            const infoExists = hasCustomInfo(o.instructions);
            const method =
              String(o.paymentMethod || 'cash').toLowerCase() === 'mobile' ? 'MOBILE' : 'CASH';

            return (
              <div
                key={o.id}
                onClick={() => setActiveOrderId(o.Oid)}
                className={`p-3 rounded-xl border transition-all cursor-pointer space-y-1.5 text-xs ${
                  isDark
                    ? 'bg-zinc-900/90 border-zinc-800 hover:border-blue-500/50'
                    : 'bg-white border-slate-200 hover:border-blue-400 shadow-xs'
                }`}
              >
                {/* Top row: Oid + Status */}
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCopy(o.Oid);
                    }}
                    className="inline-flex items-center gap-1 font-mono font-black text-blue-500 hover:underline cursor-pointer"
                  >
                    <span>{o.Oid}</span>
                    {copiedId === o.Oid ? (
                      <Check className="w-3 h-3 text-emerald-500" />
                    ) : (
                      <Copy className="w-3 h-3 opacity-70" />
                    )}
                  </button>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[9px] font-black border ${statusBadgeCls(
                      o.status,
                      o.cancel
                    )}`}
                  >
                    {statusLabel(o.cancel ? 'cancelled' : o.status, lang)}
                  </span>
                </div>

                {/* Customer + Phone */}
                <div>
                  <p className={`font-extrabold truncate ${textPrimary}`}>{o.uname}</p>
                  {o.no && o.no !== 'N/A' && (
                    <a
                      href={`tel:${o.no}`}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-500 hover:underline"
                    >
                      <Phone className="w-3 h-3" />
                      <span>{o.no}</span>
                    </a>
                  )}
                </div>

                {/* Items */}
                <p className={`text-[11px] line-clamp-2 ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                  {stripServiceMarkers(o.name)}
                </p>

                {/* Feature Badges */}
                {(isExpress || isExtraCare || discountVal > 0) && (
                  <div className="flex flex-wrap gap-1">
                    {isExpress && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-500 text-[9px] font-black">
                        <Zap className="w-2.5 h-2.5" /> EXPRESS
                      </span>
                    )}
                    {isExtraCare && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-teal-500/15 border border-teal-500/40 text-teal-400 text-[9px] font-black">
                        <ShieldCheck className="w-2.5 h-2.5" /> EXTRA CARE
                      </span>
                    )}
                    {discountVal > 0 && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-orange-500/15 border border-orange-500/40 text-orange-400 text-[9px] font-black">
                        <Tag className="w-2.5 h-2.5" /> -TZS {addCommas(discountVal)}
                      </span>
                    )}
                  </div>
                )}

                {/* Info Callout */}
                {infoExists && (
                  <div className="px-2 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-start gap-1.5 text-[11px]">
                    <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span className="font-semibold leading-snug">{o.instructions}</span>
                  </div>
                )}

                {/* Meta + Price/Payment */}
                <div className="flex items-end justify-between gap-2 pt-1 border-t border-dashed border-inherit">
                  <div className="min-w-0">
                    <p className={`text-[10px] font-bold truncate ${textMuted}`}>
                      {o.branch}
                      {o.seller ? ` • ${o.seller}` : ''}
                    </p>
                    <p className={`text-[9px] ${textMuted}`}>{formatDisplayDateTime(o.time)}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-black text-blue-500 text-xs">TZS {addCommas(o.price)}</p>
                    <p className={`text-[10px] font-black ${o.paid ? greenText : redText}`}>
                      {o.paid
                        ? `${t('PAID', 'IMELIPIWA')} • ${
                            method === 'MOBILE' ? t('MOBILE', 'SIMU') : t('CASH', 'TASLIMU')
                          }`
                        : t('UNPAID', 'HAIJALIPIWA')}
                    </p>
                  </div>
                </div>

                {/* Card Actions */}
                <div
                  className="flex items-center justify-between pt-1 border-t border-inherit"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => openInfoModal(o)}
                    className="inline-flex items-center gap-1 text-[10px] font-extrabold text-blue-500 hover:underline cursor-pointer"
                  >
                    <FileEdit className="w-3 h-3" />
                    <span>
                      {infoExists
                        ? t('Update Information', 'Sasisha Taarifa')
                        : t('Add Information', 'Weka Taarifa')}
                    </span>
                  </button>

                  {infoExists && (
                    <button
                      type="button"
                      onClick={() => handleClearInfo(o.Oid)}
                      className={`inline-flex items-center gap-1 text-[10px] font-extrabold hover:underline cursor-pointer ${greenText}`}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>{t('Mark as Normal', 'Weka Kawaida')}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* ORDER DETAILS & ACTION MODALS (portaled to body so backdrop-blur/sticky parent never clips them) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <>
      {/* ORDER DETAILS MODAL */}
      {activeOrder && (
        <div
          className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-5 sm:p-8 overflow-y-auto"
          onClick={() => setActiveOrderId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-lg rounded-2xl border max-h-[86vh] my-auto flex flex-col overflow-hidden shadow-2xl ${
              isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
            }`}
          >
            <div
              className={`px-5 py-3.5 border-b flex items-center justify-between ${
                isDark ? 'border-zinc-800' : 'border-slate-200'
              }`}
            >
              <div>
                <h3 className={`text-base font-black ${textPrimary}`}>
                  {t('Order Details', 'Maelezo ya Oda')}
                </h3>
                <button
                  type="button"
                  onClick={() => handleCopy(activeOrder.Oid)}
                  className="inline-flex items-center gap-1 font-mono text-xs font-black text-blue-500 cursor-pointer"
                >
                  <span>{activeOrder.Oid}</span>
                  <Copy className="w-3 h-3" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => setActiveOrderId(null)}
                className={`p-1.5 rounded-lg cursor-pointer ${textMuted} hover:text-white`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 pb-8 overflow-y-auto space-y-4 text-xs flex-1">
              {/* Metadata Grid */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <span className={`font-bold ${textMuted}`}>{t('Customer', 'Mteja')}: </span>
                  <span className={`font-extrabold ${textPrimary}`}>{activeOrder.uname}</span>
                </div>
                <div>
                  <span className={`font-bold ${textMuted}`}>{t('Phone', 'Simu')}: </span>
                  <a href={`tel:${activeOrder.no}`} className="font-mono font-bold text-blue-500 hover:underline">
                    {activeOrder.no}
                  </a>
                </div>
                <div>
                  <span className={`font-bold ${textMuted}`}>{t('Branch', 'Tawi')}: </span>
                  <span className={`font-bold ${textPrimary}`}>{activeOrder.branch}</span>
                </div>
                {activeOrder.seller && (
                  <div>
                    <span className={`font-bold ${textMuted}`}>{t('Seller', 'Muuzaji')}: </span>
                    <span className={`font-bold ${textPrimary}`}>{activeOrder.seller}</span>
                  </div>
                )}
                <div className="col-span-2">
                  <span className={`font-bold ${textMuted}`}>{t('Address', 'Anwani')}: </span>
                  <span className={`font-semibold ${textPrimary}`}>{activeOrder.location}</span>
                </div>
              </div>

              {/* Parsed Items */}
              <div className="space-y-1.5">
                <p className={`font-extrabold ${textMuted}`}>{t('Items:', 'Nguo/Vitu:')}</p>
                {splitItemsDescription(stripServiceMarkers(activeOrder.name)).map((part, idx) => {
                  if (!part) return null;
                  const parsed = parseItemDescription(part);
                  return (
                    <div
                      key={idx}
                      className={`p-2.5 rounded-xl border ${
                        isDark ? 'bg-zinc-950/60 border-zinc-800' : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`font-extrabold ${textPrimary}`}>{parsed.name}</span>
                        {parsed.quantity && (
                          <span className="px-2 py-0.5 rounded-full bg-blue-500/15 border border-blue-500/40 text-blue-500 text-[10px] font-black">
                            x{parsed.quantity}
                          </span>
                        )}
                      </div>
                      {parsed.services.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {parsed.services.map((srv, sIdx) => (
                            <span
                              key={sIdx}
                              className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${subServiceBadgeCls(
                                srv
                              )}`}
                            >
                              {srv}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}

                {activeOrder.name.includes('[EXPRESS SERVICE]') && (
                  <div className="p-2.5 rounded-xl border border-amber-500 bg-amber-500/15 text-amber-400 font-black flex items-center gap-2">
                    <Zap className="w-4 h-4" />
                    <span>{t('EXPRESS SERVICE ACTIVE', 'HUDUMA KWA HARAKA')}</span>
                  </div>
                )}

                {(activeOrder.name.includes('[EXTRA CARE]') || activeOrder.extraCare === true) && (
                  <div className="p-2.5 rounded-xl border border-teal-500 bg-teal-500/15 text-teal-400 font-black flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4" />
                    <span>{t('EXTRA CARE ACTIVE', 'UTUNZAJI MAALUM (EXTRA CARE)')}</span>
                  </div>
                )}
              </div>

              {/* Totals & Payment Summary */}
              <div
                className={`p-3 rounded-xl border space-y-1 ${
                  isDark ? 'bg-zinc-950/60 border-zinc-800' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex justify-between">
                  <span className={textMuted}>{t('Quantity', 'Kiasi')}:</span>
                  <span className={`font-bold ${textPrimary}`}>{activeOrder.quantity} pcs</span>
                </div>
                {parseOrderInt(activeOrder.discount) > 0 && (
                  <>
                    {activeOrder.originalPrice && (
                      <div className="flex justify-between">
                        <span className={textMuted}>{t('Original Price', 'Bei ya Awali')}:</span>
                        <span className={`font-bold ${textPrimary}`}>
                          TZS {addCommas(activeOrder.originalPrice)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-orange-400 font-bold">
                      <span>{t('Discount', 'Punguzo')}:</span>
                      <span>-TZS {addCommas(parseOrderInt(activeOrder.discount))}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between text-sm font-black">
                  <span className={textPrimary}>{t('Total Cost', 'Jumla Kuu')}:</span>
                  <span className="text-blue-500">TZS {addCommas(activeOrder.price)}</span>
                </div>
                <div className="flex justify-between">
                  <span className={textMuted}>{t('Time Placed', 'Muda wa Oda')}:</span>
                  <span className={`font-semibold ${textPrimary}`}>
                    {formatDisplayDateTime(activeOrder.time)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className={textMuted}>{t('Payment Status', 'Hali ya Malipo')}:</span>
                  <span className={`font-black ${activeOrder.paid ? greenText : redText}`}>
                    {activeOrder.paid
                      ? `${t('PAID', 'IMELIPIWA')} (${
                          String(activeOrder.paymentMethod || 'cash').toLowerCase() === 'mobile'
                            ? t('MOBILE', 'SIMU')
                            : t('CASH', 'TASLIMU')
                        })`
                      : t('UNPAID', 'HAIJALIPIWA')}
                  </span>
                </div>
              </div>

              {/* Status Chips with Stacked Timestamps (`MM:dd | HH:mm`) */}
              {!activeOrder.cancel && (
                <div className="space-y-2">
                  <p className="font-black text-blue-500">{t('Change Status', 'Badili Hali')}</p>
                  <div className="flex flex-wrap gap-2">
                    {STATUS_LIST.map((st) => {
                      const isCurrent = activeOrder.status.toLowerCase() === st;
                      const tsMap = (activeOrder.statusTimestamps || {}) as Record<string, any>;
                      const rawTs = tsMap[st] ?? (st === 'received' ? activeOrder.time : null);
                      const tsFormatted = formatStatusTimestamp(rawTs);

                      return (
                        <button
                          key={st}
                          type="button"
                          disabled={isUpdating}
                          onClick={() => handleStatusClick(activeOrder, st)}
                          className={`px-3 py-1.5 rounded-xl border text-center transition-all cursor-pointer disabled:opacity-60 flex flex-col items-center justify-center min-w-[82px] ${
                            isCurrent
                              ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                              : isDark
                                ? 'bg-zinc-800 border-zinc-700 text-zinc-200 hover:bg-zinc-700'
                                : 'bg-slate-100 border-slate-200 text-slate-800 hover:bg-slate-200'
                          }`}
                        >
                          <span className="text-[10px] font-black leading-tight">
                            {statusLabel(st, lang)}
                          </span>
                          {tsFormatted && (
                            <span
                              className={`text-[9px] font-medium mt-0.5 leading-none ${
                                isCurrent ? 'text-white/90' : textMuted
                              }`}
                            >
                              {tsFormatted}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Payment Method Controls + Switch to Unpaid (only shown when Paid!) */}
              {!activeOrder.cancel && (
                <div className="space-y-2">
                  <p className="font-black text-blue-500">{t('Payment Method', 'Njia ya Malipo')}</p>
                  <div className="grid grid-cols-2 gap-2">
                    {(['cash', 'mobile'] as const).map((m) => {
                      const active =
                        activeOrder.paid &&
                        (String(activeOrder.paymentMethod || 'cash').toLowerCase() === 'mobile'
                          ? 'mobile'
                          : 'cash') === m;
                      return (
                        <button
                          key={m}
                          type="button"
                          disabled={isUpdating}
                          onClick={() => handlePaymentMethodClick(activeOrder, m)}
                          className={`py-2.5 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                            active
                              ? m === 'cash'
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-blue-600 text-white border-blue-600'
                              : isDark
                                ? 'bg-zinc-800 border-zinc-700 text-zinc-200 hover:bg-zinc-700'
                                : 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
                          }`}
                        >
                          {m === 'cash' ? (
                            <Banknote className="w-4 h-4" />
                          ) : (
                            <Smartphone className="w-4 h-4" />
                          )}
                          <span>{m === 'cash' ? t('Cash', 'Taslimu') : t('Mobile', 'Simu')}</span>
                        </button>
                      );
                    })}
                  </div>

                  {activeOrder.paid && (
                    <button
                      type="button"
                      disabled={isUpdating}
                      onClick={() => setUnpaidConfirmOrder(activeOrder)}
                      className={`w-full py-2.5 rounded-xl border font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                        isDark
                          ? 'bg-[#db4e4e]/15 border-[#db4e4e]/60 text-[#db4e4e] hover:bg-[#db4e4e]/25'
                          : 'bg-[#811c0a]/10 border-[#811c0a]/50 text-[#811c0a] hover:bg-[#811c0a]/15'
                      }`}
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>{t('Switch to Unpaid (Debt)', 'Weka Haijalipiwa (Deni)')}</span>
                    </button>
                  )}
                </div>
              )}

              {/* Resend Ready / Receipt SMS */}
              {!activeOrder.cancel && (
                <button
                  type="button"
                  disabled={isResendingSms}
                  onClick={() => setResendConfirmOrder(activeOrder)}
                  className="w-full py-2.5 rounded-xl border border-blue-500 text-blue-500 hover:bg-blue-500/10 font-black text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {isResendingSms ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <MessageSquare className="w-4 h-4" />
                  )}
                  <span>
                    {activeOrder.status.toLowerCase() === 'ready'
                      ? t('Resend Ready SMS', 'Tuma Tena SMS ya Tayari')
                      : t('Resend Receipt SMS', 'Tuma Tena SMS ya Risiti')}
                  </span>
                </button>
              )}

              {/* Admin Delete Order */}
              <button
                type="button"
                disabled={isUpdating}
                onClick={() => setDeleteConfirmOrder(activeOrder)}
                className="w-full py-2.5 rounded-xl bg-[#811c0a] hover:bg-[#a02611] dark:bg-[#db4e4e] dark:hover:bg-[#e16464] text-white font-black text-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>{t('Delete Order', 'Futa Oda')}</span>
              </button>
              <div className="h-2" />
            </div>
          </div>
        </div>
      )}

      {/* Add / Update Info Modal */}
      {infoModalOrder && (
        <div className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm flex items-center justify-center p-5 sm:p-8">
          <div
            className={`w-full max-w-md rounded-2xl border p-5 space-y-4 shadow-2xl ${
              isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
            }`}
          >
            <h3 className={`text-base font-black ${textPrimary}`}>
              {hasCustomInfo(infoModalOrder.instructions)
                ? t('Update Information', 'Sasisha Taarifa')
                : t('Add Information', 'Weka Taarifa')}
            </h3>
            <textarea
              rows={4}
              autoFocus
              value={infoDraft}
              onChange={(e) => setInfoDraft(e.target.value)}
              placeholder={t(
                "e.g., customer left change, hasn't completed partial payment...",
                'mf., mteja ameacha chenchi, hajamalizia malipo...'
              )}
              className={`w-full p-3 rounded-xl border text-xs ${inputBg}`}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setInfoModalOrder(null)}
                className={`px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                  isDark ? 'border-zinc-700 text-zinc-300' : 'border-slate-300 text-slate-700'
                }`}
              >
                {t('Cancel', 'Ghairi')}
              </button>
              <button
                type="button"
                disabled={isSavingInfo}
                onClick={handleSaveInfo}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black cursor-pointer"
              >
                {hasCustomInfo(infoModalOrder.instructions)
                  ? t('Update', 'Sasisha')
                  : t('Save', 'Hifadhi')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Ready SMS Confirmation */}
      {readyPromptOrder && (
        <div className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm flex items-center justify-center p-5 sm:p-8">
          <div
            className={`w-full max-w-md rounded-2xl border p-5 space-y-4 shadow-2xl ${
              isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
            }`}
          >
            <h3 className={`text-base font-black ${textPrimary}`}>
              {t('Mark Ready & Send SMS?', 'Weka Tayari na Tuma SMS?')}
            </h3>
            <p className={`text-xs ${textMuted}`}>
              {t(
                `Notify ${readyPromptOrder.uname} (${readyPromptOrder.no}) that order ${readyPromptOrder.Oid} is ready for pickup at ${readyPromptOrder.branch}?`,
                `Je, umtumie ${readyPromptOrder.uname} (${readyPromptOrder.no}) SMS kuwa oda ${readyPromptOrder.Oid} iko tayari ofisi ya ${readyPromptOrder.branch}?`
              )}
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setReadyPromptOrder(null)}
                className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                  isDark ? 'border-zinc-700 text-zinc-300' : 'border-slate-300 text-slate-700'
                }`}
              >
                {t('Cancel', 'Ghairi')}
              </button>
              <button
                type="button"
                onClick={() => handleReadyConfirm(readyPromptOrder, false)}
                className="px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-500 text-xs font-black cursor-pointer"
              >
                {t('Ready (No SMS)', 'Tayari (Bila SMS)')}
              </button>
              <button
                type="button"
                onClick={() => handleReadyConfirm(readyPromptOrder, true)}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer"
              >
                {t('Confirm & Send SMS', 'Thibitisha & Tuma SMS')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delivered Payment Method Prompt */}
      {deliveredPaymentOrder && (
        <div className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm flex items-center justify-center p-5 sm:p-8">
          <div
            className={`w-full max-w-md rounded-2xl border p-5 space-y-4 shadow-2xl ${
              isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
            }`}
          >
            <h3 className={`text-base font-black ${textPrimary}`}>
              {t('Confirm Payment Method', 'Thibitisha Njia ya Malipo')}
            </h3>
            <p className={`text-xs ${textMuted}`}>
              {t(
                `Marking order ${deliveredPaymentOrder.Oid} as Delivered will also mark it as PAID. How did the customer pay?`,
                `Kuweka oda ${deliveredPaymentOrder.Oid} kuwa Imekabidhiwa kutaweka pia kuwa IMELIPIWA. Mteja amelipa kwa njia gani?`
              )}
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeliveredPaymentOrder(null)}
                className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                  isDark ? 'border-zinc-700 text-zinc-300' : 'border-slate-300 text-slate-700'
                }`}
              >
                {t('Cancel', 'Ghairi')}
              </button>
              <button
                type="button"
                onClick={() => handleDeliveredMethodChosen(deliveredPaymentOrder, 'cash')}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black cursor-pointer"
              >
                {t('Cash', 'Taslimu')}
              </button>
              <button
                type="button"
                onClick={() => handleDeliveredMethodChosen(deliveredPaymentOrder, 'mobile')}
                className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-black cursor-pointer"
              >
                {t('Mobile', 'Simu')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delivered Clear Info Prompt */}
      {deliveredClearInfoState && (
        <div className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm flex items-center justify-center p-5 sm:p-8">
          <div
            className={`w-full max-w-md rounded-2xl border p-5 space-y-4 shadow-2xl ${
              isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
            }`}
          >
            <h3 className={`text-base font-black ${textPrimary}`}>
              {t('Clear Order Information?', 'Futa Taarifa za Oda?')}
            </h3>
            <p className={`text-xs ${textMuted}`}>
              {t(
                'This order has saved information. Should it be cleared when marking as Delivered?',
                'Oda hii ina taarifa zilizohifadhiwa. Je, zifutwe unapoiweka Imekabidhiwa?'
              )}
            </p>
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/40 text-amber-400 text-xs font-semibold">
              {deliveredClearInfoState.order.instructions}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeliveredClearInfoState(null)}
                className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                  isDark ? 'border-zinc-700 text-zinc-300' : 'border-slate-300 text-slate-700'
                }`}
              >
                {t('Cancel', 'Ghairi')}
              </button>
              <button
                type="button"
                onClick={() =>
                  finalizeDelivered(
                    deliveredClearInfoState.order,
                    deliveredClearInfoState.method,
                    false
                  )
                }
                className="px-3 py-2 rounded-xl border border-blue-500 text-blue-500 text-xs font-black cursor-pointer"
              >
                {t('Keep Info', 'Bakiza Taarifa')}
              </button>
              <button
                type="button"
                onClick={() =>
                  finalizeDelivered(
                    deliveredClearInfoState.order,
                    deliveredClearInfoState.method,
                    true
                  )
                }
                className="px-4 py-2 rounded-xl bg-[#db4e4e] text-white text-xs font-black cursor-pointer"
              >
                {t('Clear Info', 'Futa Taarifa')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mark Paid Confirm */}
      {markPaidConfirm && (
        <div className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm flex items-center justify-center p-5 sm:p-8">
          <div
            className={`w-full max-w-sm rounded-2xl border p-5 space-y-4 shadow-2xl ${
              isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
            }`}
          >
            <h3 className={`text-base font-black ${textPrimary}`}>
              {t('Confirm Payment', 'Thibitisha Malipo')}
            </h3>
            <p className={`text-xs ${textMuted}`}>
              {t(
                `Mark order ${markPaidConfirm.order.Oid} as PAID via ${markPaidConfirm.method.toUpperCase()}?`,
                `Weka oda ${markPaidConfirm.order.Oid} kuwa IMELIPIWA kwa ${markPaidConfirm.method.toUpperCase()}?`
              )}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMarkPaidConfirm(null)}
                className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                  isDark ? 'border-zinc-700 text-zinc-300' : 'border-slate-300 text-slate-700'
                }`}
              >
                {t('Cancel', 'Ghairi')}
              </button>
              <button
                type="button"
                onClick={confirmMarkPaid}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black cursor-pointer"
              >
                {t('Confirm', 'Thibitisha')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Switch to Unpaid Confirm */}
      {unpaidConfirmOrder && (
        <div className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm flex items-center justify-center p-5 sm:p-8">
          <div
            className={`w-full max-w-sm rounded-2xl border p-5 space-y-4 shadow-2xl ${
              isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
            }`}
          >
            <h3 className={`text-base font-black ${redText}`}>
              {t('Switch to Unpaid?', 'Badili kuwa Haijalipiwa?')}
            </h3>
            <p className={`text-xs ${textMuted}`}>
              {t(
                `Switch order ${unpaidConfirmOrder.Oid} to UNPAID? It will be recorded as debt.`,
                `Badili oda ${unpaidConfirmOrder.Oid} kuwa HAIJALIPIWA? Itarekodiwa kama deni.`
              )}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUnpaidConfirmOrder(null)}
                className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                  isDark ? 'border-zinc-700 text-zinc-300' : 'border-slate-300 text-slate-700'
                }`}
              >
                {t('Cancel', 'Ghairi')}
              </button>
              <button
                type="button"
                onClick={confirmMarkUnpaid}
                className="px-4 py-2 rounded-xl bg-[#db4e4e] text-white text-xs font-black cursor-pointer"
              >
                {t('Mark Unpaid', 'Weka Haijalipiwa')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Resend SMS Confirm */}
      {resendConfirmOrder && (
        <div className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm flex items-center justify-center p-5 sm:p-8">
          <div
            className={`w-full max-w-sm rounded-2xl border p-5 space-y-4 shadow-2xl ${
              isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
            }`}
          >
            <h3 className={`text-base font-black ${textPrimary}`}>
              {resendConfirmOrder.status.toLowerCase() === 'ready'
                ? t('Resend Ready SMS?', 'Tuma Tena SMS ya Tayari?')
                : t('Resend Receipt SMS?', 'Tuma Tena SMS ya Risiti?')}
            </h3>
            <p className={`text-xs ${textMuted}`}>
              {resendConfirmOrder.status.toLowerCase() === 'ready'
                ? t(
                    `Order ${resendConfirmOrder.Oid} is marked READY. Resend ready-for-pickup SMS to ${resendConfirmOrder.uname} (${resendConfirmOrder.no})?`,
                    `Oda ${resendConfirmOrder.Oid} iko TAYARI. Tuma tena SMS kwa ${resendConfirmOrder.uname} (${resendConfirmOrder.no})?`
                  )
                : t(
                    `Resend receipt ${resendConfirmOrder.Oid} (TZS ${addCommas(resendConfirmOrder.price)}) to ${resendConfirmOrder.uname} (${resendConfirmOrder.no})?`,
                    `Tuma tena risiti ${resendConfirmOrder.Oid} (TZS ${addCommas(resendConfirmOrder.price)}) kwa ${resendConfirmOrder.uname} (${resendConfirmOrder.no})?`
                  )}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResendConfirmOrder(null)}
                className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                  isDark ? 'border-zinc-700 text-zinc-300' : 'border-slate-300 text-slate-700'
                }`}
              >
                {t('Cancel', 'Ghairi')}
              </button>
              <button
                type="button"
                onClick={confirmResendSms}
                className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-black cursor-pointer"
              >
                {t('Send SMS', 'Tuma SMS')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm */}
      {deleteConfirmOrder && (
        <div className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm flex items-center justify-center p-5 sm:p-8">
          <div
            className={`w-full max-w-sm rounded-2xl border p-5 space-y-4 shadow-2xl ${
              isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
              <div>
                <h3 className={`text-base font-black ${textPrimary}`}>
                  {t('Delete Order', 'Futa Oda')}
                </h3>
                <p className={`text-xs mt-1 ${textMuted}`}>
                  {t(
                    `Are you sure you want to delete order ${deleteConfirmOrder.Oid}? This action cannot be undone.`,
                    `Je, una uhakika unataka kufuta oda ${deleteConfirmOrder.Oid}? Kitendo hiki hakiwezi kubatilishwa.`
                  )}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmOrder(null)}
                className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                  isDark ? 'border-zinc-700 text-zinc-300' : 'border-slate-300 text-slate-700'
                }`}
              >
                {t('Cancel', 'Ghairi')}
              </button>
              <button
                type="button"
                onClick={confirmDeleteOrder}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-black cursor-pointer"
              >
                {t('Delete', 'Futa')}
              </button>
            </div>
          </div>
        </div>
      )}
          </>,
          document.body
        )}
    </div>
  );
};
