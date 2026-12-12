/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useRef } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  where,
  Unsubscribe,
} from 'firebase/firestore';
import { toast } from 'sonner';
import { db } from '../../../core/firebase/config';
import { useCartStore, isLaundryItem, isProductItem } from '../store/useCartStore';
import { formatPrice } from '../../../shared/utils/formatPrice';
import { useCurrencyLanguageStore } from '../../../core/config/currencyStore';

export type ItemCollectionName = 'foods' | 'products' | 'cloths';

export interface LiveItemSnapshot {
  docId: string;
  sourceCollection: ItemCollectionName;
  price?: number;
  stock?: number;
  isAvailable: boolean;
  location?: { lat: number; lng: number };
  name?: string;
}

const parseNumeric = (val: any): number | undefined => {
  if (typeof val === 'number' && !isNaN(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val.trim());
    if (!isNaN(n)) return n;
  }
  return undefined;
};

const parseLocationCoords = (loc: any): { lat: number; lng: number } | undefined => {
  if (!loc) return undefined;
  if (typeof loc === 'string') {
    const parts = loc.split(',');
    if (parts.length >= 2) {
      const lat = parseFloat(parts[0].trim());
      const lng = parseFloat(parts[1].trim());
      if (!isNaN(lat) && !isNaN(lng)) return { lat, lng };
    }
  } else if (typeof loc === 'object') {
    const lat = typeof loc.lat === 'number' ? loc.lat : loc.latitude;
    const lng = typeof loc.lng === 'number' ? loc.lng : loc.longitude;
    if (typeof lat === 'number' && typeof lng === 'number' && !isNaN(lat) && !isNaN(lng)) {
      return { lat, lng };
    }
  }
  return undefined;
};

export function parseLiveItemDoc(
  docId: string,
  sourceCollection: ItemCollectionName,
  data: Record<string, any>
): LiveItemSnapshot {
  const price = parseNumeric(data.price);

  const qtyVal = parseNumeric(data.quantity);
  const idadiVal = parseNumeric(data.idadi);
  let stock: number | undefined;
  if (qtyVal !== undefined && idadiVal !== undefined) {
    // If either stock field hits <= 0, treat as out of stock; otherwise prefer `quantity` (decremented on order)
    stock = qtyVal <= 0 || idadiVal <= 0 ? 0 : qtyVal;
  } else if (qtyVal !== undefined) {
    stock = qtyVal;
  } else if (idadiVal !== undefined) {
    stock = idadiVal;
  }

  const isAvailable =
    data.availability !== false &&
    data.availability !== 'false' &&
    data.available !== false &&
    data.available !== 'false' &&
    data.isAvailable !== false &&
    data.isAvailable !== 'false';

  return {
    docId,
    sourceCollection,
    price,
    stock,
    isAvailable,
    location: parseLocationCoords(data.location),
    name: typeof data.name === 'string' ? data.name : undefined,
  };
}

function getOrderedCollectionsForItem(item: {
  sourceCollection?: ItemCollectionName;
  cat?: string;
  category?: string;
  isLaundry?: boolean;
  isFood?: boolean;
  isProduct?: boolean;
  storeId?: string;
}): ItemCollectionName[] {
  const preferred: ItemCollectionName[] = [];
  if (item.sourceCollection) {
    preferred.push(item.sourceCollection);
  }
  if (isLaundryItem(item) || item.storeId === 'laundry') {
    preferred.push('cloths', 'foods', 'products');
  } else if (isProductItem(item)) {
    preferred.push('products', 'foods', 'cloths');
  } else {
    preferred.push('foods', 'products', 'cloths');
  }
  return Array.from(new Set(preferred));
}

/**
 * Fetches the live Firestore document for any item (food, product, or laundry cloth)
 * by document ID across foods/products/cloths, with a name-lookup fallback for legacy orders.
 */
export async function fetchLiveItemSnapshot(item: {
  productId?: string;
  baseProductId?: string;
  id?: string;
  name?: string;
  sourceCollection?: ItemCollectionName;
  cat?: string;
  category?: string;
  isLaundry?: boolean;
  isFood?: boolean;
  isProduct?: boolean;
  storeId?: string;
}): Promise<LiveItemSnapshot | null> {
  const candidateIds = Array.from(
    new Set(
      [item.baseProductId, item.productId, item.id]
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .flatMap((v) => {
          const decoded = (() => {
            try {
              return decodeURIComponent(v);
            } catch {
              return v;
            }
          })();
          return decoded !== v ? [decoded, v] : [v];
        })
    )
  );

  const cols = getOrderedCollectionsForItem(item);

  // 1. Exact doc ID lookup
  for (const colName of cols) {
    for (const id of candidateIds) {
      // Skip synthetic composite IDs containing spaces or slashes
      if (id.includes('/')) continue;
      try {
        const snap = await getDoc(doc(db, colName, id));
        if (snap.exists()) {
          return parseLiveItemDoc(snap.id, colName, snap.data());
        }
      } catch {
        // try next collection
      }
    }
  }

  // 2. Fallback lookup by exact `name` (handles older/reordered orders whose foodId was a composite key)
  const rawName = (item.name || '').trim();
  if (rawName) {
    for (const colName of cols) {
      try {
        const q = query(collection(db, colName), where('name', '==', rawName), limit(1));
        const qSnap = await getDocs(q);
        if (!qSnap.empty) {
          const d = qSnap.docs[0];
          return parseLiveItemDoc(d.id, colName, d.data());
        }
      } catch {
        // try next collection
      }
    }
  }

  return null;
}

/**
 * Global real-time Firestore listener for every item currently in the user's cart.
 * - Immediately updates item prices when store/admin changes a price in Firestore.
 * - Immediately alerts the user and marks an item Out of Stock when quantity reaches 0
 *   or availability is turned off.
 * - Clamps cart quantity if remaining stock drops below the user's selected quantity.
 */
export function useCartLiveSync(): void {
  const items = useCartStore((state) => state.items);

  // Stable signature of cart item identities so listeners only rebind when items are added/removed
  const itemBindingsKey = useMemo(
    () =>
      items
        .map(
          (i) =>
            `${i.productId}|${i.baseProductId || ''}|${i.sourceCollection || ''}|${i.cat || ''}|${i.name || ''}`
        )
        .sort()
        .join(';;'),
    [items]
  );

  // Track active Firestore unsubscribes per cart productId
  const listenersRef = useRef<Map<string, Unsubscribe>>(new Map());
  const resolvingRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const currentItems = useCartStore.getState().items;
    const activeIds = new Set(currentItems.map((i) => i.productId));

    // Unsubscribe removed cart items
    listenersRef.current.forEach((unsub, pid) => {
      if (!activeIds.has(pid)) {
        unsub();
        listenersRef.current.delete(pid);
        resolvingRef.current.delete(pid);
      }
    });

    // Attach real-time onSnapshot listeners for any cart item not yet subscribed
    currentItems.forEach((cartItem) => {
      const pid = cartItem.productId;
      if (listenersRef.current.has(pid) || resolvingRef.current.has(pid)) return;

      resolvingRef.current.add(pid);

      const attachListener = async () => {
        try {
          let col: ItemCollectionName | undefined = cartItem.sourceCollection;
          let targetDocId = cartItem.baseProductId || cartItem.productId;

          if (!col) {
            const initialSnap = await fetchLiveItemSnapshot(cartItem);
            if (!initialSnap) {
              resolvingRef.current.delete(pid);
              return;
            }
            col = initialSnap.sourceCollection;
            targetDocId = initialSnap.docId;
          }

          // Check item is still in cart after async resolution
          const stillInCart = useCartStore.getState().items.some((i) => i.productId === pid);
          if (!stillInCart) {
            resolvingRef.current.delete(pid);
            return;
          }

          const docRef = doc(db, col, targetDocId);
          const unsub = onSnapshot(
            docRef,
            (snap) => {
              const latestCartItem = useCartStore.getState().items.find((i) => i.productId === pid);
              if (!latestCartItem) return;

              const currencySymbol =
                useCurrencyLanguageStore.getState().currentLanguage?.symbol || 'TZS';

              if (!snap.exists()) {
                // Item deleted from catalog -> mark out of stock and alert immediately
                const syncRes = useCartStore.getState().syncItemLiveFromFirestore(pid, {
                  stock: 0,
                  isAvailable: false,
                  sourceCollection: col,
                });
                if (syncRes.becameOutOfStock) {
                  toast.error(
                    `"${latestCartItem.name}" is no longer available and has been unselected from your cart.`,
                    { duration: 7000 }
                  );
                }
                return;
              }

              const live = parseLiveItemDoc(snap.id, col!, snap.data());
              const syncRes = useCartStore.getState().syncItemLiveFromFirestore(pid, {
                price: live.price,
                stock: live.stock,
                isAvailable: live.isAvailable,
                sourceCollection: live.sourceCollection,
                location: live.location,
              });

              if (syncRes.priceChanged && syncRes.oldPrice !== undefined && syncRes.newPrice !== undefined) {
                toast.info(
                  `Price updated for "${latestCartItem.name}": ${formatPrice(syncRes.oldPrice)} ${currencySymbol} → ${formatPrice(syncRes.newPrice)} ${currencySymbol}`,
                  { duration: 6000 }
                );
              }

              if (syncRes.becameOutOfStock) {
                toast.error(
                  `"${latestCartItem.name}" is now Out of Stock (0 remaining) and was unselected from your cart.`,
                  { duration: 7000 }
                );
              } else if (syncRes.restoredInStock) {
                toast.success(`"${latestCartItem.name}" is back in stock!`, { duration: 4000 });
              } else if (syncRes.clampedToStock !== undefined) {
                toast.warning(
                  `Stock changed for "${latestCartItem.name}": only ${syncRes.clampedToStock} left. Quantity adjusted.`,
                  { duration: 6000 }
                );
              }
            },
            (err) => {
              console.warn(`Live cart sync listener error for ${pid}:`, err);
            }
          );

          listenersRef.current.set(pid, unsub);
        } finally {
          resolvingRef.current.delete(pid);
        }
      };

      attachListener();
    });
  }, [itemBindingsKey]);

  // Clean up all listeners on app unmount
  useEffect(() => {
    return () => {
      listenersRef.current.forEach((unsub) => unsub());
      listenersRef.current.clear();
      resolvingRef.current.clear();
    };
  }, []);
}
