/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from '../../../core/firebase/config';
import { adminSmsService, formatTanzanianPhone } from './adminSmsService';

export type LaundrySubService = 'wash' | 'iron' | 'packaging' | 'vip' | 'care';

export interface LaundryServiceConfig {
  express: number;
  extraCare: number;
  laundryMarkup: number;
  ironPercent: number;
  packagingPercent: number;
  vipPercent: number;
}

export interface ClothItem {
  id: string;
  name: string;
  basePrice: number;
  imgURL: string;
  time?: any;
}

export interface PosCustomer {
  id: string;
  name: string;
  phone: string;
  address: string;
  officeAttended?: string;
}

export interface ExpenseTypeOption {
  id: string;
  name: string;
}

export interface PosOrderDoc {
  id: string;
  Oid: string;
  uname: string;
  no: string;
  location: string;
  name: string; // raw items description with optional [EXPRESS SERVICE] / [EXTRA CARE]
  price: string;
  originalPrice?: string;
  discount?: number;
  extraCare?: boolean;
  extraCarePrice?: number;
  quantity: number;
  status: string;
  statusTimestamps?: Record<string, any>;
  paid: boolean;
  paymentMethod?: string;
  branch: string;
  seller?: string;
  email?: string;
  instructions?: string;
  time: string;
  cancel?: boolean;
  cat?: string;
  [key: string]: any;
}

export interface BranchExpenseDoc {
  id: string;
  amount: number;
  description: string;
  branch: string;
  email?: string;
  seller?: string;
  time: string;
  recordedAt?: string;
  orderId?: string;
  isDiscount?: boolean;
}

export interface PosCartLine {
  compoundKey: string;
  itemId: string;
  name: string;
  unitBasePrice: number; // marked-up wash base price
  subServices: LaundrySubService[];
  quantity: number;
}

export const DEFAULT_BRANCHES = [
  'Humanity',
  'Makole',
  'HQ-Makulu',
  'Machinga',
  'Base',
  'Online',
];

export const DEFAULT_SERVICE_CONFIG: LaundryServiceConfig = {
  express: 2000,
  extraCare: 1500,
  laundryMarkup: 16.6666,
  ironPercent: 100.0,
  packagingPercent: 60.0,
  vipPercent: 200.0,
};

/** Exact rounding logic mirrored from Flutter SellerDashboard.approximatePrice */
export function approximatePrice(exactPrice: number): number {
  const val = Math.round(exactPrice);
  if (val <= 0) return 0;
  if (val < 10000) {
    const rounded = Math.round(val / 100.0) * 100;
    return rounded < 100 ? 100 : rounded;
  }
  return Math.round(val / 1000.0) * 1000;
}

export function computeMarkedUpPrice(basePrice: number, laundryMarkup: number): number {
  const factor = 1.0 + laundryMarkup / 100.0;
  return approximatePrice(basePrice * factor);
}

export function computeLineUnitPrice(
  markedUpPrice: number,
  subs: LaundrySubService[],
  config: LaundryServiceConfig
): number {
  if (!subs || subs.length === 0) return 0;
  const hasWash = subs.includes('wash');
  const ironVal = subs.includes('iron')
    ? Math.round((markedUpPrice * config.ironPercent) / 100.0)
    : 0;
  const packVal = subs.includes('packaging')
    ? Math.round((markedUpPrice * config.packagingPercent) / 100.0)
    : 0;
  const vipVal = subs.includes('vip')
    ? Math.round((markedUpPrice * config.vipPercent) / 100.0)
    : 0;
  const careVal = subs.includes('care') ? config.extraCare : 0;
  return (hasWash ? markedUpPrice : 0) + ironVal + packVal + vipVal + careVal;
}

export function getCompoundKey(itemId: string, subs: LaundrySubService[]): string {
  const sorted = [...subs].sort();
  return `${itemId}#${sorted.join('#')}`;
}

export function formatDartTimestamp(date: Date = new Date()): string {
  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

/** Formats a status timestamp as `MM:dd | HH:mm` matching Flutter PosOrders */
export function formatStatusTimestamp(raw: any): string {
  if (!raw) return '';
  try {
    let dt: Date;
    if (typeof raw?.toDate === 'function') {
      dt = raw.toDate();
    } else if (typeof raw?.seconds === 'number') {
      dt = new Date(raw.seconds * 1000);
    } else {
      const s = String(raw).trim();
      if (!s || s === 'N/A') return '';
      dt = new Date(s.includes('T') ? s : s.replace(' ', 'T'));
    }
    if (isNaN(dt.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(dt.getMonth() + 1)}:${pad(dt.getDate())} | ${pad(dt.getHours())}:${pad(
      dt.getMinutes()
    )}`;
  } catch {
    return '';
  }
}

export function formatDisplayDateTime(raw: any): string {
  if (!raw) return 'N/A';
  try {
    const s = String(raw).trim();
    const dt = new Date(s.includes('T') ? s : s.replace(' ', 'T'));
    if (isNaN(dt.getTime())) return s;
    return dt.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return String(raw);
  }
}

export function generatePosOrderNumber(branch: string): string {
  const clean = (branch || 'DOB').trim();
  const branchCode = clean.substring(0, Math.min(3, clean.length)).toUpperCase();
  const timestamp = String(Date.now() % 100000).padStart(5, '0');
  const randomDigit = Math.floor(Math.random() * 10);
  return `${branchCode}-${timestamp}${randomDigit}`;
}

export function addCommas(amount: number | string): string {
  const n = typeof amount === 'number' ? Math.round(amount) : parseInt(String(amount), 10) || 0;
  return n.toLocaleString('en-US');
}

export function parseOrderInt(raw: any): number {
  if (typeof raw === 'number' && !isNaN(raw)) return Math.floor(raw);
  const parsed = parseInt(String(raw ?? '0'), 10);
  return isNaN(parsed) ? 0 : parsed;
}

/** Lightweight fuzzy matcher mirroring Flutter's matchesFuzzy */
export function fuzzyMatch(source: string, queryText: string): boolean {
  const q = queryText.trim().toLowerCase();
  if (!q) return true;
  const s = (source || '').toLowerCase();
  if (s.includes(q)) return true;

  const tokens = q.split(/\s+/).filter(Boolean);
  const words = s.split(/\s+/).filter(Boolean);

  return tokens.every((tok) => {
    if (s.includes(tok)) return true;
    return words.some((word) => {
      if (Math.abs(word.length - tok.length) > 2) return false;
      let dist = 0;
      const maxLen = Math.max(word.length, tok.length);
      for (let i = 0; i < Math.min(word.length, tok.length); i++) {
        if (word[i] !== tok[i]) dist++;
      }
      dist += Math.abs(word.length - tok.length);
      return maxLen > 0 && (maxLen - dist) / maxLen >= 0.72;
    });
  });
}

/** Splits compound item descriptions while ignoring commas inside parentheses */
export function splitItemsDescription(fullDesc: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (let i = 0; i < fullDesc.length; i++) {
    const ch = fullDesc[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;

    if (ch === ',' && depth === 0 && i + 1 < fullDesc.length && fullDesc[i + 1] === ' ') {
      parts.push(current.trim());
      current = '';
      i++;
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

export function parseItemDescription(itemStr: string): {
  name: string;
  quantity: string;
  services: string[];
} {
  let s = itemStr.trim();
  let quantity = '';
  let services: string[] = [];

  const qtyMatch = s.match(/\s+x\s*(\d+)$/i);
  if (qtyMatch && qtyMatch.index !== undefined) {
    quantity = qtyMatch[1] || '';
    s = s.substring(0, qtyMatch.index).trim();
  }

  const serviceMatch = s.match(/\(([^)]+)\)$/);
  if (serviceMatch && serviceMatch.index !== undefined) {
    services = (serviceMatch[1] || '')
      .split(',')
      .map((x) => x.trim())
      .filter((x) => x && x.toLowerCase() !== 'express');
    s = s.substring(0, serviceMatch.index).trim();
  }

  return { name: s, quantity, services };
}

export function stripServiceMarkers(itemsString: string): string {
  return String(itemsString || '')
    .replace(/\[EXPRESS SERVICE\]/g, '')
    .replace(/\[EXTRA CARE\]/g, '')
    .trim();
}

export function hasCustomInfo(instructions?: string): boolean {
  const trimmed = String(instructions || '').trim();
  return trimmed.length > 0 && !trimmed.startsWith('Received at branch office');
}

export function buildReadySmsMessage(params: {
  orderId: string;
  customerName: string;
  branch: string;
  price: string | number;
  paid: boolean;
}): string {
  const paymentLine = params.paid
    ? 'Hali ya Malipo: Imelipiwa\n'
    : `Gharama ya Kulipia: TZS ${addCommas(params.price)}\n`;

  return (
    `Ndugu ${params.customerName}, nguo zako za oda namba ${params.orderId} ziko TAYARI kuchukuliwa katika ofisi ya ${params.branch}.\n` +
    paymentLine +
    `Tafadhali fika na namba yako ya risiti (${params.orderId}). Asante kwa kuchagua Tulete Dobi!`
  );
}

async function sendSmsWithRetries(message: string, rawPhone: string): Promise<{
  sent: boolean;
  error?: string;
}> {
  const { formatted, isValid } = formatTanzanianPhone(rawPhone);
  const contact = isValid ? formatted : rawPhone.replace(/[^\d+]/g, '');
  if (contact.length < 9) {
    return { sent: false, error: 'No valid phone number to send SMS.' };
  }

  let lastError: string | undefined;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await adminSmsService.sendSingleBatchKilaKona(message, [contact]);
    if (res.success) return { sent: true };
    lastError = res.error;
    if (attempt < 3) await new Promise((r) => setTimeout(r, 1500));
  }
  return { sent: false, error: lastError };
}

export const adminPosService = {
  /** Load service markup, express & extraCare fees from `laundry_services/laudry_service` */
  async loadServiceConfig(): Promise<LaundryServiceConfig> {
    try {
      const ref = doc(db, 'laundry_services', 'laudry_service');
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const d = snap.data();
        const rawExtraCare = d.extraCare ?? d.extracare;
        return {
          express: d.express != null ? parseInt(String(d.express), 10) || 2000 : 2000,
          extraCare: rawExtraCare != null ? parseInt(String(rawExtraCare), 10) || 1500 : 1500,
          laundryMarkup:
            d.laundryMarkup != null ? parseFloat(String(d.laundryMarkup)) || 16.6666 : 16.6666,
          ironPercent:
            d.ironPercent != null ? parseFloat(String(d.ironPercent)) || 100.0 : 100.0,
          packagingPercent:
            d.packagingPercent != null ? parseFloat(String(d.packagingPercent)) || 60.0 : 60.0,
          vipPercent:
            d.vipPercent != null ? parseFloat(String(d.vipPercent)) || 200.0 : 200.0,
        };
      }
      await setDoc(ref, DEFAULT_SERVICE_CONFIG);
      return { ...DEFAULT_SERVICE_CONFIG };
    } catch (err) {
      console.warn('Failed to load laundry_services config, using defaults:', err);
      return { ...DEFAULT_SERVICE_CONFIG };
    }
  },

  /** Subscribe live to `tuleteDobiBrances/branches` (`list` field) */
  subscribeBranches(onUpdate: (branches: string[]) => void): Unsubscribe {
    return onSnapshot(
      doc(db, 'tuleteDobiBrances', 'branches'),
      (snap) => {
        if (snap.exists()) {
          const list = snap.data()?.list;
          if (Array.isArray(list)) {
            const cleaned = list.map((b: any) => String(b).trim()).filter(Boolean);
            if (cleaned.length > 0) {
              onUpdate(cleaned);
              return;
            }
          }
        }
        onUpdate([...DEFAULT_BRANCHES]);
      },
      () => onUpdate([...DEFAULT_BRANCHES])
    );
  },

  /** Subscribe live to `cloths` catalog ordered by `time` desc */
  subscribeCloths(
    onUpdate: (items: ClothItem[]) => void,
    onError?: (err: any) => void
  ): Unsubscribe {
    const q = query(collection(db, 'cloths'), orderBy('time', 'desc'));
    return onSnapshot(
      q,
      (snap) => {
        const list: ClothItem[] = [];
        snap.forEach((d) => {
          const data = d.data();
          const img = String(data.imgURL || '').trim();
          list.push({
            id: d.id,
            name: String(data.name || 'Item').trim(),
            basePrice: parseOrderInt(data.price),
            imgURL: img && img !== 'null' ? img : '',
            time: data.time,
          });
        });
        onUpdate(list);
      },
      (err) => {
        console.error('Error loading cloths catalog:', err);
        if (onError) onError(err);
      }
    );
  },

  /** Subscribe live to `customers` for auto-complete search */
  subscribeCustomers(onUpdate: (customers: PosCustomer[]) => void): Unsubscribe {
    return onSnapshot(
      collection(db, 'customers'),
      (snap) => {
        const list: PosCustomer[] = [];
        snap.forEach((d) => {
          const data = d.data();
          list.push({
            id: d.id,
            name: String(data.name || '').trim(),
            phone: String(data.phone || d.id || '').trim(),
            address: String(data.address || data.location || '').trim(),
            officeAttended: String(data.officeAttended || data.branch || '').trim(),
          });
        });
        list.sort((a, b) => a.name.localeCompare(b.name));
        onUpdate(list);
      },
      (err) => console.warn('Error loading customers:', err)
    );
  },

  /** Subscribe live to `expences` (expense type definitions) */
  subscribeExpenseTypes(onUpdate: (types: ExpenseTypeOption[]) => void): Unsubscribe {
    return onSnapshot(
      collection(db, 'expences'),
      (snap) => {
        const list: ExpenseTypeOption[] = [];
        snap.forEach((d) => {
          const data = d.data();
          const name = String(data?.name || data?.description || d.id).trim();
          if (name) list.push({ id: d.id, name });
        });
        list.sort((a, b) => a.name.localeCompare(b.name));
        onUpdate(list);
      },
      (err) => console.warn('Error loading expences:', err)
    );
  },

  async addExpenseType(name: string): Promise<void> {
    await addDoc(collection(db, 'expences'), { name: name.trim() });
  },

  async updateExpenseType(id: string, name: string): Promise<void> {
    await updateDoc(doc(db, 'expences', id), { name: name.trim() });
  },

  async deleteExpenseType(id: string): Promise<void> {
    await deleteDoc(doc(db, 'expences', id));
  },

  /** Subscribe live to all POS `orders` ordered by `time` desc */
  subscribePosOrders(
    onUpdate: (orders: PosOrderDoc[]) => void,
    onError?: (err: any) => void
  ): Unsubscribe {
    const q = query(collection(db, 'orders'), orderBy('time', 'desc'));
    return onSnapshot(
      q,
      (snap) => {
        const list: PosOrderDoc[] = [];
        snap.forEach((d) => {
          const data = d.data();
          list.push({
            ...data,
            id: d.id,
            Oid: String(data.Oid || d.id),
            uname: String(data.uname || 'Unknown Customer'),
            no: String(data.no || 'N/A'),
            location: String(data.location || 'N/A'),
            name: String(data.name || ''),
            price: String(data.price ?? '0'),
            quantity: parseOrderInt(data.quantity),
            status: String(data.status || 'received'),
            paid: data.paid === true,
            branch: String(data.branch || 'N/A'),
            time: String(data.time || ''),
          });
        });
        onUpdate(list);
      },
      (err) => {
        console.error('Error loading POS orders:', err);
        if (onError) onError(err);
      }
    );
  },

  /** Subscribe live to laundry orders only (for Branch Sales) */
  subscribeLaundryOrders(
    onUpdate: (orders: PosOrderDoc[]) => void,
    onError?: (err: any) => void
  ): Unsubscribe {
    const q = query(collection(db, 'orders'), where('cat', '==', 'laundry'));
    return onSnapshot(
      q,
      (snap) => {
        const list: PosOrderDoc[] = [];
        snap.forEach((d) => {
          const data = d.data();
          list.push({
            ...data,
            id: d.id,
            Oid: String(data.Oid || d.id),
            uname: String(data.uname || 'Unknown'),
            no: String(data.no || 'Unknown'),
            location: String(data.location || ''),
            name: String(data.name || ''),
            price: String(data.price ?? '0'),
            quantity: parseOrderInt(data.quantity),
            status: String(data.status || 'received'),
            paid: data.paid === true,
            branch: String(data.branch || ''),
            time: String(data.time || ''),
          });
        });
        onUpdate(list);
      },
      (err) => {
        console.error('Error loading laundry orders:', err);
        if (onError) onError(err);
      }
    );
  },

  /** Subscribe live to recorded `expenses` */
  subscribeExpenses(
    onUpdate: (expenses: BranchExpenseDoc[]) => void,
    onError?: (err: any) => void
  ): Unsubscribe {
    return onSnapshot(
      collection(db, 'expenses'),
      (snap) => {
        const list: BranchExpenseDoc[] = [];
        snap.forEach((d) => {
          const data = d.data();
          list.push({
            id: d.id,
            amount: parseOrderInt(data.amount),
            description: String(data.description || 'Expense'),
            branch: String(data.branch || ''),
            email: data.email ? String(data.email) : undefined,
            seller: data.seller ? String(data.seller) : undefined,
            time: String(data.time || ''),
            recordedAt: data.recordedAt ? String(data.recordedAt) : undefined,
            orderId: data.orderId ? String(data.orderId) : undefined,
            isDiscount: data.isDiscount === true,
          });
        });
        onUpdate(list);
      },
      (err) => {
        console.error('Error loading expenses:', err);
        if (onError) onError(err);
      }
    );
  },

  async deleteExpense(id: string): Promise<void> {
    await deleteDoc(doc(db, 'expenses', id));
  },

  /**
   * Places a POS laundry order mirroring Flutter `SellerDashboard._submitOrder` 1:1:
   * - Writes `orders/{orderNumber}` (with `statusTimestamps.received`, `extraCare`, `discount`, `originalPrice`)
   * - Writes `expenses` doc when `discount > 0` (`isDiscount: true`)
   * - Upserts `customers/{phone}`
   * - Sends Swahili KilaKona receipt SMS (with 3 retry attempts)
   */
  async placePosOrder(params: {
    branch: string;
    sellerName: string;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    instructions: string;
    lines: PosCartLine[];
    isExpress: boolean;
    discount: number;
    isPaid: boolean;
    paymentMethod: 'cash' | 'mobile';
    serviceConfig: LaundryServiceConfig;
  }): Promise<{
    orderNumber: string;
    totalItems: number;
    subtotalCost: number;
    appliedDiscount: number;
    totalCost: number;
    smsSent: boolean;
    smsError?: string;
  }> {
    const orderNumber = generatePosOrderNumber(params.branch);
    const totalItems = params.lines.reduce((acc, l) => acc + l.quantity, 0);
    const itemsTotal = params.lines.reduce(
      (acc, l) =>
        acc +
        computeLineUnitPrice(l.unitBasePrice, l.subServices, params.serviceConfig) * l.quantity,
      0
    );
    const subtotalCost = itemsTotal + (params.isExpress ? params.serviceConfig.express : 0);
    const appliedDiscount = Math.max(0, Math.min(Math.round(params.discount || 0), subtotalCost));
    const totalCost = subtotalCost - appliedDiscount;

    const subLabel = (s: LaundrySubService) => {
      switch (s) {
        case 'wash':
          return 'Wash';
        case 'iron':
          return 'Iron';
        case 'packaging':
          return 'Packaging';
        case 'vip':
          return 'VIP';
        case 'care':
          return 'Care';
      }
    };

    const smsItemsList: string[] = [];
    const orderItemsList: string[] = [];

    params.lines.forEach((line) => {
      const subNames = line.subServices.map(subLabel);
      const subsString = subNames.length > 0 ? ` (${subNames.join(', ')})` : '';
      smsItemsList.push(`- ${line.name}${subsString} (x${line.quantity})`);
      orderItemsList.push(`${line.name}${subsString} x${line.quantity}`);
    });

    let itemsDescription = orderItemsList.join(', ');
    if (params.isExpress) itemsDescription += ' [EXPRESS SERVICE]';

    const cleanPhone = params.customerPhone.trim();
    const cleanName = params.customerName.trim();
    const cleanAddress = params.customerAddress.trim();
    const cleanInstructions = params.instructions.trim();
    const currentUser = auth.currentUser;
    const nowStr = formatDartTimestamp(new Date());

    // 1. Write order document
    await setDoc(doc(db, 'orders', orderNumber), {
      Oid: orderNumber,
      name: itemsDescription,
      imgURL: 'null',
      store: 'Tulete Dobi',
      branch: params.branch,
      location: cleanAddress,
      latlong: 'POS Office Drop-off',
      cat: 'laundry',
      no: cleanPhone,
      instructions: cleanInstructions,
      status: 'received',
      statusTimestamps: { received: nowStr },
      paid: params.isPaid,
      paymentMethod: params.isPaid ? params.paymentMethod : 'unpaid',
      price: String(totalCost),
      originalPrice: String(subtotalCost),
      discount: appliedDiscount,
      quantity: totalItems,
      uname: cleanName,
      email: currentUser?.email || 'Admin',
      seller: params.sellerName || currentUser?.displayName || 'Admin',
      uid: currentUser?.uid || 'not-set',
      time: nowStr,
    });

    // 1a. Record discount as an expense doc when applied
    if (appliedDiscount > 0) {
      await setDoc(doc(collection(db, 'expenses')), {
        amount: appliedDiscount,
        description: `Discount (Order ${orderNumber})`,
        branch: params.branch,
        email: currentUser?.email || 'Admin',
        seller: params.sellerName || currentUser?.displayName || 'Admin',
        time: nowStr,
        orderId: orderNumber,
        isDiscount: true,
      });
    }

    // 1b. Upsert customer info in `customers/{phone}`
    try {
      await setDoc(doc(db, 'customers', cleanPhone), {
        phone: cleanPhone,
        name: cleanName,
        name_lowercase: cleanName.toLowerCase(),
        address: cleanAddress,
        officeAttended: params.branch,
        lastUpdated: serverTimestamp(),
      });
    } catch (custErr) {
      console.warn('Failed to save customer record:', custErr);
    }

    // 2. Build Swahili receipt SMS & send with retries
    const paymentStatusLine = params.isPaid
      ? `Hali ya Malipo: Imelipiwa (${
          params.paymentMethod === 'mobile' ? 'Malipo ya Simu' : 'Taslimu'
        })\n`
      : 'Hali ya Malipo: Haijalipiwa (Deni)\n';

    let smsMessage =
      `Ndugu ${cleanName}, Oda yako ya Udobi imepokelewa ofisi ya ${params.branch}.\n` +
      `Namba ya Risiti: ${orderNumber}\n`;
    if (appliedDiscount > 0) {
      smsMessage +=
        `Bei ya Awali: TZS ${addCommas(subtotalCost)}\n` +
        `Punguzo: -TZS ${addCommas(appliedDiscount)}\n`;
    }
    smsMessage += `Gharama: TZS ${addCommas(totalCost)}\n` + paymentStatusLine;
    if (params.isExpress) smsMessage += 'Aina ya Huduma: Express\n';
    smsMessage +=
      `\nNguo(${totalItems}):\n` +
      `${smsItemsList.join('\n')}\n\n` +
      'Tafadhali tunza ujumbe huu kwa ajili ya kukusanyia nguo zako. Asante!';

    const smsRes = await sendSmsWithRetries(smsMessage, cleanPhone);
    return {
      orderNumber,
      totalItems,
      subtotalCost,
      appliedDiscount,
      totalCost,
      smsSent: smsRes.sent,
      smsError: smsRes.error,
    };
  },

  /** Updates order status and writes `statusTimestamps.<newStatus>` */
  async updateOrderStatus(
    orderId: string,
    newStatus: string,
    opts?: { paymentMethod?: 'cash' | 'mobile'; clearInstructions?: boolean }
  ): Promise<string> {
    const statusNowStr = formatDartTimestamp(new Date());
    const payload: Record<string, any> = {
      status: newStatus,
      [`statusTimestamps.${newStatus}`]: statusNowStr,
    };
    if (newStatus === 'delivered') {
      payload.paid = true;
      if (opts?.clearInstructions) payload.instructions = '';
      if (opts?.paymentMethod) payload.paymentMethod = opts.paymentMethod;
    }
    await updateDoc(doc(db, 'orders', orderId), payload);

    if (newStatus === 'cancelled') {
      try {
        await updateDoc(doc(db, 'newcomfirmedorders', orderId), {
          cancel: true,
          status: 'Canceled',
          total: 0,
        });
      } catch {
        // online mirror may not exist for POS-only orders
      }
    }
    return statusNowStr;
  },

  async updateOrderPaymentMethod(orderId: string, method: 'cash' | 'mobile'): Promise<void> {
    await updateDoc(doc(db, 'orders', orderId), {
      paid: true,
      paymentMethod: method,
    });
  },

  async markOrderUnpaid(orderId: string): Promise<void> {
    await updateDoc(doc(db, 'orders', orderId), {
      paid: false,
      paymentMethod: 'unpaid',
    });
  },

  async updateOrderInstructions(orderId: string, instructions: string): Promise<void> {
    await updateDoc(doc(db, 'orders', orderId), {
      instructions: instructions.trim(),
    });
  },

  async deletePosOrder(orderId: string): Promise<void> {
    await deleteDoc(doc(db, 'orders', orderId));
  },

  /** Status-aware SMS resend: sends Ready SMS when status === 'ready', else Receipt SMS */
  async resendOrderSms(order: PosOrderDoc): Promise<{
    sent: boolean;
    type: 'ready' | 'receipt';
    error?: string;
  }> {
    const isReady = String(order.status || '').trim().toLowerCase() === 'ready';
    const customerName = order.uname || 'Mteja';
    const branch = order.branch || 'Tulete Dobi';
    const paid = order.paid === true;
    const paymentMethod = String(order.paymentMethod || 'cash').toLowerCase();

    let message: string;
    if (isReady) {
      message = buildReadySmsMessage({
        orderId: order.Oid,
        customerName,
        branch,
        price: order.price,
        paid,
      });
    } else {
      const isExpress = order.name.includes('[EXPRESS SERVICE]');
      const isExtraCare = order.name.includes('[EXTRA CARE]') || order.extraCare === true;
      const cleanItems = stripServiceMarkers(order.name);
      const itemParts = splitItemsDescription(cleanItems)
        .filter(Boolean)
        .map((p) => `- ${p}`);
      const discountVal = parseOrderInt(order.discount);
      const origPrice = String(order.originalPrice || '').trim();
      const paymentStatusLine = paid
        ? `Hali ya Malipo: Imelipiwa (${
            paymentMethod === 'mobile' ? 'Malipo ya Simu' : 'Taslimu'
          })\n`
        : 'Hali ya Malipo: Haijalipiwa (Deni)\n';

      message =
        `Ndugu ${customerName}, Oda yako ya Udobi imepokelewa ofisi ya ${branch}.\n` +
        `Namba ya Risiti: ${order.Oid}\n`;
      if (discountVal > 0 && origPrice) {
        message +=
          `Bei ya Awali: TZS ${addCommas(origPrice)}\n` +
          `Punguzo: -TZS ${addCommas(discountVal)}\n`;
      } else if (discountVal > 0) {
        message += `Punguzo: -TZS ${addCommas(discountVal)}\n`;
      }
      message += `Gharama: TZS ${addCommas(order.price)}\n` + paymentStatusLine;
      if (isExpress) message += 'Aina ya Huduma: Express\n';
      if (isExtraCare) message += 'Huduma Maalum: Extra Care\n';
      message +=
        `\nNguo(${order.quantity}):\n` +
        `${itemParts.join('\n')}\n\n` +
        'Tafadhali tunza ujumbe huu kwa ajili ya kukusanyia nguo zako. Asante!';
    }

    const res = await sendSmsWithRetries(message, order.no);
    return { sent: res.sent, type: isReady ? 'ready' : 'receipt', error: res.error };
  },

  async sendReadySms(order: PosOrderDoc): Promise<{ sent: boolean; error?: string }> {
    const message = buildReadySmsMessage({
      orderId: order.Oid,
      customerName: order.uname || 'Mteja',
      branch: order.branch || 'Tulete Dobi',
      price: order.price,
      paid: order.paid === true,
    });
    return sendSmsWithRetries(message, order.no);
  },

  /**
   * Records a branch expense in `expenses/{autoId}`, supporting Admin backdating
   * (stores `recordedAt` when backdated, matching Flutter SellerDashboard).
   */
  async recordExpense(params: {
    branch: string;
    amount: number;
    description: string;
    sellerName: string;
    expenseDateStr?: string; // YYYY-MM-DD
  }): Promise<void> {
    const saveNow = new Date();
    const todayStr = `${saveNow.getFullYear()}-${String(saveNow.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(saveNow.getDate()).padStart(2, '0')}`;

    const useBackdated = Boolean(params.expenseDateStr && params.expenseDateStr !== todayStr);
    let expenseTimestamp = saveNow;

    if (useBackdated && params.expenseDateStr) {
      const [y, m, d] = params.expenseDateStr.split('-').map(Number);
      if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
        expenseTimestamp = new Date(
          y,
          m - 1,
          d,
          saveNow.getHours(),
          saveNow.getMinutes(),
          saveNow.getSeconds(),
          saveNow.getMilliseconds()
        );
      }
    }

    const ref = doc(collection(db, 'expenses'));
    const data: Record<string, any> = {
      amount: Math.round(params.amount),
      description: params.description.trim(),
      branch: params.branch,
      email: auth.currentUser?.email || 'Admin',
      seller: params.sellerName || auth.currentUser?.displayName || 'Admin',
      time: formatDartTimestamp(expenseTimestamp),
    };
    if (useBackdated) data.recordedAt = formatDartTimestamp(saveNow);

    await setDoc(ref, data);
  },
};
