/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  serverTimestamp,
} from 'firebase/firestore';
import { db, auth, createAuthUserSecondary } from '../../../core/firebase/config';
import { formatTanzanianPhone } from './adminSmsService';

export type UserCollectionKey =
  | 'UsersandRoles'
  | 'users'
  | 'users_details'
  | 'userCreds'
  | 'tokenidswithemails'
  | 'analytics_users';

export const USER_ROLES = ['Admin', 'Store', 'Rider', 'Seller', 'DefaultUser', 'Customer'] as const;
export type StaffRole = (typeof USER_ROLES)[number];

/** Exact registration roles mirrored from Flutter AddUser.dart */
export const REGISTER_ROLES = ['Admin', 'Store', 'Rider', 'Seller'] as const;
export type RegisterRole = (typeof REGISTER_ROLES)[number];

/** Exact store categories mirrored from Flutter AddUser.dart */
export const STORE_CATEGORIES = ['Product', 'Food'] as const;
export type StoreCategory = (typeof STORE_CATEGORIES)[number];

export const DEFAULT_DOBI_BRANCHES = ['Humanity', 'Makole', 'HQ-Makulu', 'Machinga', 'Base'];

export interface RegisterStaffPayload {
  role: RegisterRole;
  name: string;
  email: string;
  phone: string;
  password: string;
  /** Store role only: "Product" or "Food" */
  category?: StoreCategory | '';
  /** Store role: selected store from foodStores; Seller role: auto-set to branch */
  store?: string;
  /** Seller role only: branch from tuleteDobiBrances/branches */
  branch?: string;
  /** Rider (required) & Store/Admin (auto GPS): "lat,lng" */
  location?: string;
  /** Rider role only (required integer) */
  deliveryRange?: number;
  /** Whether to also create the Firebase Auth login account (default true, matches AddUser.dart) */
  createAuthAccount?: boolean;
}

export interface UserCollectionDoc {
  collectionKey: UserCollectionKey;
  docId: string;
  docPath: string; // Full Firestore path e.g. "users/a@b.com/details/a@b.com"
  parentDocId?: string;
  name: string;
  email: string;
  phone: string;
  formattedPhone: string;
  isValidPhone: boolean;
  role: string;
  store: string;
  category: string;
  location: string;
  deliveryRange?: number;
  uid: string;
  imgURL: string;
  disabled: boolean;
  hasFcmToken: boolean;
  hasOneSignalToken: boolean;
  createdAtText: string;
  totalOrders?: number;
  totalSpent?: number;
  raw: Record<string, any>;
}

export interface UnifiedUser {
  key: string; // Deduplication key (email || formattedPhone || uid || docPath)
  primaryName: string;
  email: string;
  phone: string;
  formattedPhone: string;
  isValidPhone: boolean;
  role: string;
  store: string;
  category: string;
  location: string;
  deliveryRange?: number;
  uid: string;
  imgURL: string;
  disabled: boolean;
  hasPushTokens: boolean;
  createdAtText: string;
  totalOrders?: number;
  totalSpent?: number;
  sources: UserCollectionKey[];
  docs: UserCollectionDoc[];
}

export interface SaveUserPayload {
  name: string;
  email: string;
  phone: string;
  role: string;
  store: string;
  category: string;
  location: string;
  deliveryRange?: number;
  password?: string;
  disabled?: boolean;
  city?: string;
  bio?: string;
  uid?: string;
}

const cleanStr = (val: any): string => {
  if (val === null || val === undefined) return '';
  const s = String(val).trim();
  if (s === 'null' || s === 'undefined' || s === 'not set') return '';
  return s;
};

const formatDateField = (val: any): string => {
  if (!val) return '';
  try {
    if (typeof val?.toDate === 'function') {
      return val.toDate().toLocaleString();
    }
    if (typeof val?.seconds === 'number') {
      return new Date(val.seconds * 1000).toLocaleString();
    }
    const str = String(val).trim();
    if (!str || str === 'null') return '';
    const d = new Date(str);
    return isNaN(d.getTime()) ? str : d.toLocaleString();
  } catch {
    return '';
  }
};

const mapRawDoc = (
  collectionKey: UserCollectionKey,
  docId: string,
  docPath: string,
  data: Record<string, any>,
  parentDocId?: string
): UserCollectionDoc => {
  const emailCandidate =
    cleanStr(data.email) ||
    cleanStr(data.userEmail) ||
    (parentDocId && parentDocId.includes('@') ? parentDocId : '') ||
    (docId.includes('@') ? docId : '');

  const rawPhone =
    cleanStr(data.phone) ||
    cleanStr(data.no) ||
    cleanStr(data.contactPhone) ||
    (collectionKey === 'userCreds' && /^\+?\d{7,15}$/.test(docId) ? docId : '');

  const { formatted, isValid } = formatTanzanianPhone(rawPhone);

  const name =
    cleanStr(data.name) ||
    cleanStr(data.displayName) ||
    cleanStr(data.uname) ||
    cleanStr(data.store) ||
    (emailCandidate ? emailCandidate.split('@')[0] : '') ||
    rawPhone ||
    docId;

  const role =
    cleanStr(data.role) ||
    (collectionKey === 'userCreds' && USER_ROLES.includes(cleanStr(data.email) as StaffRole)
      ? cleanStr(data.email)
      : '') ||
    (collectionKey === 'users' || collectionKey === 'users_details' || collectionKey === 'analytics_users'
      ? 'Customer'
      : 'Unassigned');

  const store = cleanStr(data.store) || cleanStr(data.officeAttended) || cleanStr(data.branch);
  const category = cleanStr(data.category);
  const location = cleanStr(data.location) || cleanStr(data.city) || cleanStr(data.address);
  const deliveryRange =
    data.deliveryRange !== undefined && data.deliveryRange !== null && data.deliveryRange !== ''
      ? Number(data.deliveryRange)
      : undefined;

  const uid = cleanStr(data.uid) || cleanStr(data.userId) || (collectionKey === 'analytics_users' ? docId : '');
  const imgURL = cleanStr(data.imgURL) || cleanStr(data.image) || cleanStr(data.avatarUrl) || cleanStr(data.photoURL);
  const disabled = data.disabled === true || data.isDisabled === true || data.status === 'suspended';

  const hasFcmToken = Boolean(cleanStr(data.fcmToken));
  const hasOneSignalToken = Boolean(cleanStr(data.onesignalTok) || cleanStr(data.tokenId));

  const createdAtText =
    formatDateField(data.signedUpOn) ||
    formatDateField(data.createdAt) ||
    formatDateField(data.time) ||
    formatDateField(data.lastTokenUpdate) ||
    formatDateField(data.lastActive);

  return {
    collectionKey,
    docId,
    docPath,
    parentDocId,
    name,
    email: emailCandidate.toLowerCase(),
    phone: rawPhone,
    formattedPhone: formatted,
    isValidPhone: isValid,
    role,
    store,
    category,
    location,
    deliveryRange: Number.isFinite(deliveryRange) ? deliveryRange : undefined,
    uid,
    imgURL,
    disabled,
    hasFcmToken,
    hasOneSignalToken,
    createdAtText,
    totalOrders: typeof data.totalOrders === 'number' ? data.totalOrders : undefined,
    totalSpent: typeof data.totalSpent === 'number' ? data.totalSpent : undefined,
    raw: data,
  };
};

const getDocRefFromPath = (docPath: string) => {
  const segments = docPath.split('/').filter(Boolean);
  if (segments.length === 2) {
    return doc(db, segments[0], segments[1]);
  }
  if (segments.length === 4) {
    return doc(db, segments[0], segments[1], segments[2], segments[3]);
  }
  return doc(db, segments[0], ...segments.slice(1));
};

export const adminUserService = {
  /**
   * Fetches all user records across UsersandRoles, users, users/{email}/details,
   * userCreds, tokenidswithemails, and analytics_users, plus builds unified profiles.
   */
  async fetchAllUserData(): Promise<{
    docs: UserCollectionDoc[];
    unified: UnifiedUser[];
    counts: Record<UserCollectionKey, number>;
    storesList: string[];
    branchesList: string[];
  }> {
    const [
      rolesRes,
      usersRes,
      userDetailsRes,
      credsRes,
      tokensRes,
      analyticsRes,
      storesRes,
      branchesRes,
    ] = await Promise.allSettled([
      getDocs(collection(db, 'UsersandRoles')),
      getDocs(collection(db, 'users')),
      getDocs(collectionGroup(db, 'details')),
      getDocs(collection(db, 'userCreds')),
      getDocs(collection(db, 'tokenidswithemails')),
      getDocs(collection(db, 'analytics_users')),
      getDocs(collection(db, 'foodStores')),
      getDocs(collection(db, 'tuleteDobiBrances')),
    ]);

    const allDocs: UserCollectionDoc[] = [];
    const counts: Record<UserCollectionKey, number> = {
      UsersandRoles: 0,
      users: 0,
      users_details: 0,
      userCreds: 0,
      tokenidswithemails: 0,
      analytics_users: 0,
    };

    if (rolesRes.status === 'fulfilled') {
      rolesRes.value.forEach((d) => {
        counts.UsersandRoles++;
        allDocs.push(mapRawDoc('UsersandRoles', d.id, d.ref.path, d.data()));
      });
    }

    if (usersRes.status === 'fulfilled') {
      usersRes.value.forEach((d) => {
        counts.users++;
        allDocs.push(mapRawDoc('users', d.id, d.ref.path, d.data()));
      });
    }

    if (userDetailsRes.status === 'fulfilled') {
      userDetailsRes.value.forEach((d) => {
        // Only include `users/{parent}/details/{id}` documents
        if (!d.ref.path.startsWith('users/')) return;
        const segments = d.ref.path.split('/');
        const parentId = segments[1];
        counts.users_details++;
        allDocs.push(mapRawDoc('users_details', d.id, d.ref.path, d.data(), parentId));
      });
    }

    if (credsRes.status === 'fulfilled') {
      credsRes.value.forEach((d) => {
        counts.userCreds++;
        allDocs.push(mapRawDoc('userCreds', d.id, d.ref.path, d.data()));
      });
    }

    if (tokensRes.status === 'fulfilled') {
      tokensRes.value.forEach((d) => {
        counts.tokenidswithemails++;
        allDocs.push(mapRawDoc('tokenidswithemails', d.id, d.ref.path, d.data()));
      });
    }

    if (analyticsRes.status === 'fulfilled') {
      analyticsRes.value.forEach((d) => {
        counts.analytics_users++;
        allDocs.push(mapRawDoc('analytics_users', d.id, d.ref.path, d.data()));
      });
    }

    // Build store & branch suggestions for Add/Edit modals
    const storesSet = new Set<string>(['Tulete Dobi', 'all']);
    if (storesRes.status === 'fulfilled') {
      storesRes.value.forEach((d) => {
        const s = cleanStr(d.data().store) || cleanStr(d.data().name) || d.id;
        if (s) storesSet.add(s);
      });
    }
    const branchesSet = new Set<string>(['Humanity', 'Makole', 'HQ-Makulu', 'Machinga', 'Base', 'Online']);
    if (branchesRes.status === 'fulfilled') {
      branchesRes.value.forEach((d) => {
        const list = d.data()?.list;
        if (Array.isArray(list)) {
          list.forEach((b: any) => {
            const s = cleanStr(b);
            if (s) branchesSet.add(s);
          });
        }
      });
    }

    // Group into UnifiedUser profiles by email -> formattedPhone -> uid -> docPath
    const unifiedMap = new Map<string, UnifiedUser>();
    const phoneToKey = new Map<string, string>();
    const uidToKey = new Map<string, string>();

    // Priority order so UsersandRoles & users_details seed the canonical profile first
    const priorityOrder: Record<UserCollectionKey, number> = {
      UsersandRoles: 1,
      users_details: 2,
      users: 3,
      analytics_users: 4,
      userCreds: 5,
      tokenidswithemails: 6,
    };

    const sortedDocs = [...allDocs].sort(
      (a, b) => priorityOrder[a.collectionKey] - priorityOrder[b.collectionKey]
    );

    for (const item of sortedDocs) {
      const emailKey = item.email && item.email.includes('@') ? `email:${item.email}` : '';
      const phoneKey = item.formattedPhone ? `phone:${item.formattedPhone}` : '';
      const uidKey = item.uid ? `uid:${item.uid}` : '';

      let resolvedKey = '';
      if (emailKey && unifiedMap.has(emailKey)) {
        resolvedKey = emailKey;
      } else if (phoneKey && phoneToKey.has(phoneKey)) {
        resolvedKey = phoneToKey.get(phoneKey)!;
      } else if (uidKey && uidToKey.has(uidKey)) {
        resolvedKey = uidToKey.get(uidKey)!;
      } else {
        resolvedKey = emailKey || phoneKey || uidKey || `path:${item.docPath}`;
      }

      const existing = unifiedMap.get(resolvedKey);
      if (!existing) {
        const entry: UnifiedUser = {
          key: resolvedKey,
          primaryName: item.name,
          email: item.email,
          phone: item.phone,
          formattedPhone: item.formattedPhone,
          isValidPhone: item.isValidPhone,
          role: item.role,
          store: item.store,
          category: item.category,
          location: item.location,
          deliveryRange: item.deliveryRange,
          uid: item.uid,
          imgURL: item.imgURL,
          disabled: item.disabled,
          hasPushTokens: item.hasFcmToken || item.hasOneSignalToken,
          createdAtText: item.createdAtText,
          totalOrders: item.totalOrders,
          totalSpent: item.totalSpent,
          sources: [item.collectionKey],
          docs: [item],
        };
        unifiedMap.set(resolvedKey, entry);
      } else {
        existing.docs.push(item);
        if (!existing.sources.includes(item.collectionKey)) {
          existing.sources.push(item.collectionKey);
        }
        if ((!existing.primaryName || existing.primaryName === existing.email) && item.name) {
          existing.primaryName = item.name;
        }
        if (!existing.email && item.email) existing.email = item.email;
        if (!existing.phone && item.phone) {
          existing.phone = item.phone;
          existing.formattedPhone = item.formattedPhone;
          existing.isValidPhone = item.isValidPhone;
        }
        if (item.collectionKey === 'UsersandRoles' && item.role) {
          existing.role = item.role;
        } else if ((!existing.role || existing.role === 'Unassigned') && item.role) {
          existing.role = item.role;
        }
        if (!existing.store && item.store) existing.store = item.store;
        if (!existing.category && item.category) existing.category = item.category;
        if (!existing.location && item.location) existing.location = item.location;
        if (existing.deliveryRange === undefined && item.deliveryRange !== undefined) {
          existing.deliveryRange = item.deliveryRange;
        }
        if (!existing.uid && item.uid) existing.uid = item.uid;
        if (!existing.imgURL && item.imgURL) existing.imgURL = item.imgURL;
        if (item.disabled) existing.disabled = true;
        if (item.hasFcmToken || item.hasOneSignalToken) existing.hasPushTokens = true;
        if (!existing.createdAtText && item.createdAtText) existing.createdAtText = item.createdAtText;
        if (item.totalOrders !== undefined) existing.totalOrders = item.totalOrders;
        if (item.totalSpent !== undefined) existing.totalSpent = item.totalSpent;
      }

      if (phoneKey) phoneToKey.set(phoneKey, resolvedKey);
      if (uidKey) uidToKey.set(uidKey, resolvedKey);
    }

    const unified = Array.from(unifiedMap.values()).sort((a, b) =>
      a.primaryName.localeCompare(b.primaryName)
    );

    return {
      docs: sortedDocs,
      unified,
      counts,
      storesList: Array.from(storesSet).sort(),
      branchesList: Array.from(branchesSet).sort(),
    };
  },

  /**
   * Fetches stores from `foodStores` filtered by category, mirroring Flutter `getStoresFuc1(cat)`:
   * - "Product" -> where("category", "==", "Product Store")
   * - "Food"    -> where("category", "==", "Food Store")
   */
  async fetchStoresByCategory(category: StoreCategory): Promise<string[]> {
    const firestoreCategory = category === 'Product' ? 'Product Store' : 'Food Store';
    const q = query(collection(db, 'foodStores'), where('category', '==', firestoreCategory));
    const snap = await getDocs(q);
    const stores = new Set<string>();
    snap.forEach((d) => {
      const data = d.data();
      const storeName = cleanStr(data?.store);
      if (storeName) stores.add(storeName);
    });
    return Array.from(stores).sort((a, b) => a.localeCompare(b));
  },

  /**
   * Fetches Seller branches from `tuleteDobiBrances/branches` (`data.list`),
   * mirroring Flutter `AddUser.dart`.
   */
  async fetchDobiBranches(): Promise<string[]> {
    try {
      const snap = await getDoc(doc(db, 'tuleteDobiBrances', 'branches'));
      if (snap.exists()) {
        const list = snap.data()?.list;
        if (Array.isArray(list) && list.length > 0) {
          return list.map((b: any) => String(b).trim()).filter(Boolean);
        }
      }
    } catch (err) {
      console.warn('Failed to fetch tuleteDobiBrances/branches, using defaults:', err);
    }
    return [...DEFAULT_DOBI_BRANCHES];
  },

  /**
   * Registers a new Admin / Store / Rider / Seller user mirroring Flutter `AddUser.dart` 1:1:
   * 1. Creates Firebase Auth email/password account via isolated secondary app (keeps Admin signed in)
   * 2. Writes exact required fields to:
   *    - `UsersandRoles/{email}`
   *    - `userCreds/{phone}`
   *    - `users/{email}/details/{email}`
   *    - `tokenidswithemails/{email}`
   *    - `versioncontrol/{email}`
   */
  async registerStaffUser(payload: RegisterStaffPayload): Promise<{ uid: string; email: string }> {
    const cleanEmail = payload.email.trim().toLowerCase();
    const cleanPhone = payload.phone.trim();
    const cleanName = payload.name.trim();
    const cleanPassword = payload.password;
    const role = payload.role;

    const selectedStore =
      role === 'Store'
        ? (payload.store || '').trim()
        : role === 'Seller'
          ? 'Tulete Dobi'
          : null;

    const selectedBranch = role === 'Seller' ? (payload.branch || '').trim() : '';
    const resolvedName = role === 'Store' ? selectedStore || '' : cleanName;
    const resolvedCategory =
      role === 'Seller'
        ? 'Laundry'
        : role === 'Store'
          ? (payload.category || null)
          : null;
    const resolvedLocation =
      role === 'Seller' ? selectedBranch : (payload.location || '').trim();

    // Format timestamp identically to Dart's DateTime.now().toString() (YYYY-MM-DD HH:mm:ss.SSS)
    const now = new Date();
    const pad = (n: number, len = 2) => String(n).padStart(len, '0');
    const nowStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(
      now.getHours()
    )}:${pad(now.getMinutes())}:${pad(now.getSeconds())}.${pad(now.getMilliseconds(), 3)}`;

    const createdBy = auth.currentUser?.uid || auth.currentUser?.email || 'WebAdmin';

    // 1. Create Firebase Authentication user (without logging out the active Web Admin)
    let createdUid = 'not set';
    if (payload.createAuthAccount !== false) {
      const authRes = await createAuthUserSecondary(cleanEmail, cleanPassword, resolvedName || cleanEmail);
      createdUid = authRes.uid || 'not set';
    }

    // 2. Write all 5 Firestore documents atomically (exact Flutter AddUser.dart schema)
    const batch = writeBatch(db);

    // 2a. UsersandRoles/{email}
    const usersAndRolesData: Record<string, any> = {
      name: resolvedName,
      phone: cleanPhone,
      category: resolvedCategory,
      uid: createdUid,
      createdBy,
      email: cleanEmail,
      role,
      store: selectedStore,
      password: cleanPassword,
      location: resolvedLocation,
      imgURL: 'null',
      signedUpOn: nowStr,
    };
    if (role === 'Rider' && payload.deliveryRange !== undefined && !isNaN(Number(payload.deliveryRange))) {
      usersAndRolesData.deliveryRange = parseInt(String(payload.deliveryRange), 10);
    }
    batch.set(doc(db, 'UsersandRoles', cleanEmail), usersAndRolesData);

    // 2b. userCreds/{phone}
    batch.set(doc(db, 'userCreds', cleanPhone), {
      phone: cleanPhone,
      userId: createdUid,
      createdBy,
      email: role === 'Store' ? 'Store' : role,
      time: nowStr,
    });

    // 2c. users/{email}/details/{email}
    batch.set(doc(db, 'users', cleanEmail, 'details', cleanEmail), {
      name: selectedStore ?? (cleanName || null),
      phone: cleanPhone,
      uid: createdUid,
      createdBy,
      email: cleanEmail,
      password: cleanPassword,
      role: 'null',
      location: 'null',
      imgURL: 'null',
      signedUpOn: nowStr,
    });

    // 2d. tokenidswithemails/{email}
    batch.set(doc(db, 'tokenidswithemails', cleanEmail), {
      email: cleanEmail,
      password: cleanPassword,
      time: nowStr,
    });

    // 2e. versioncontrol/{email}
    batch.set(doc(db, 'versioncontrol', cleanEmail), {
      uid: createdUid,
      createdBy,
      email: cleanEmail,
      updated: 'true',
    });

    await batch.commit();
    return { uid: createdUid, email: cleanEmail };
  },

  /**
   * Creates a new user/staff entry across the selected Firestore collections
   * (mirroring Flutter AddUser.dart schema for full cross-app compatibility).
   */
  async createUserRecords(
    payload: SaveUserPayload,
    targets: {
      usersAndRoles: boolean;
      usersDetails: boolean;
      userCreds: boolean;
      tokenIds: boolean;
    }
  ): Promise<void> {
    const cleanEmail = payload.email.trim().toLowerCase();
    const cleanPhone = payload.phone.trim();
    const cleanName = payload.name.trim();
    const createdBy = auth.currentUser?.uid || auth.currentUser?.email || 'WebAdmin';
    const nowStr = new Date().toISOString();

    const batch = writeBatch(db);

    if (targets.usersAndRoles && cleanEmail) {
      const ref = doc(db, 'UsersandRoles', cleanEmail);
      const roleData: Record<string, any> = {
        name: cleanName || payload.store || cleanEmail.split('@')[0],
        phone: cleanPhone,
        email: cleanEmail,
        role: payload.role || 'DefaultUser',
        store: payload.store || 'No store',
        category: payload.category || (payload.role === 'Seller' ? 'Laundry' : 'No Category'),
        location: payload.location || '',
        uid: payload.uid || 'not set',
        createdBy,
        imgURL: 'null',
        disabled: Boolean(payload.disabled),
        signedUpOn: nowStr,
        updatedAt: serverTimestamp(),
      };
      if (payload.password) roleData.password = payload.password;
      if (payload.role === 'Rider' && payload.deliveryRange !== undefined && !isNaN(payload.deliveryRange)) {
        roleData.deliveryRange = Number(payload.deliveryRange);
      }
      batch.set(ref, roleData, { merge: true });
    }

    if (targets.usersDetails && cleanEmail) {
      const rootRef = doc(db, 'users', cleanEmail);
      const detailsRef = doc(db, 'users', cleanEmail, 'details', cleanEmail);
      const profileData: Record<string, any> = {
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        uid: payload.uid || 'not set',
        role: payload.role || 'Customer',
        location: payload.location || payload.city || '',
        city: payload.city || payload.location || '',
        bio: payload.bio || '',
        createdBy,
        disabled: Boolean(payload.disabled),
        signedUpOn: nowStr,
        updatedAt: serverTimestamp(),
      };
      if (payload.password) profileData.password = payload.password;
      batch.set(rootRef, profileData, { merge: true });
      batch.set(detailsRef, profileData, { merge: true });
    }

    if (targets.userCreds && cleanPhone) {
      const credsRef = doc(db, 'userCreds', cleanPhone);
      batch.set(
        credsRef,
        {
          phone: cleanPhone,
          name: cleanName,
          userId: payload.uid || 'not set',
          createdBy,
          email: cleanEmail || payload.role || 'Customer',
          role: payload.role || 'Customer',
          location: payload.location || '',
          time: nowStr,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }

    if (targets.tokenIds && cleanEmail) {
      const tokenRef = doc(db, 'tokenidswithemails', cleanEmail);
      const tokenPayload: Record<string, any> = {
        email: cleanEmail,
        time: nowStr,
      };
      if (payload.password) tokenPayload.password = payload.password;
      batch.set(tokenRef, tokenPayload, { merge: true });
    }

    await batch.commit();
  },

  /**
   * Updates a specific Firestore document and optionally propagates common fields
   * across all linked documents belonging to the same user.
   */
  async updateUserRecords(
    docsToUpdate: UserCollectionDoc[],
    payload: SaveUserPayload
  ): Promise<void> {
    if (docsToUpdate.length === 0) return;

    const batch = writeBatch(db);
    const cleanEmail = payload.email.trim().toLowerCase();
    const cleanPhone = payload.phone.trim();
    const cleanName = payload.name.trim();

    for (const target of docsToUpdate) {
      const ref = getDocRefFromPath(target.docPath);
      const updates: Record<string, any> = {
        updatedAt: serverTimestamp(),
      };

      if (target.collectionKey === 'UsersandRoles') {
        updates.name = cleanName;
        if (cleanEmail) updates.email = cleanEmail;
        updates.phone = cleanPhone;
        updates.role = payload.role;
        updates.store = payload.store;
        updates.category = payload.category;
        updates.location = payload.location;
        updates.disabled = Boolean(payload.disabled);
        if (payload.role === 'Rider' && payload.deliveryRange !== undefined && !isNaN(payload.deliveryRange)) {
          updates.deliveryRange = Number(payload.deliveryRange);
        }
        if (payload.password) updates.password = payload.password;
      } else if (target.collectionKey === 'users' || target.collectionKey === 'users_details') {
        updates.name = cleanName;
        if (cleanEmail) updates.email = cleanEmail;
        updates.phone = cleanPhone;
        updates.role = payload.role;
        updates.location = payload.location || payload.city || '';
        if (payload.city !== undefined) updates.city = payload.city;
        if (payload.bio !== undefined) updates.bio = payload.bio;
        updates.disabled = Boolean(payload.disabled);
        if (payload.password) updates.password = payload.password;
      } else if (target.collectionKey === 'userCreds') {
        updates.phone = cleanPhone;
        updates.name = cleanName;
        if (cleanEmail) updates.email = cleanEmail;
        if (payload.location) updates.location = payload.location;
        if (payload.role) updates.role = payload.role;
      } else if (target.collectionKey === 'tokenidswithemails') {
        if (cleanEmail) updates.email = cleanEmail;
        if (payload.password) updates.password = payload.password;
      } else if (target.collectionKey === 'analytics_users') {
        updates.displayName = cleanName;
        if (cleanEmail) updates.email = cleanEmail;
        updates.phone = cleanPhone;
      }

      batch.set(ref, updates, { merge: true });
    }

    await batch.commit();
  },

  /**
   * Toggle suspended/disabled status on a user's role & profile documents.
   */
  async toggleUserDisabled(docsToUpdate: UserCollectionDoc[], disabled: boolean): Promise<void> {
    const batch = writeBatch(db);
    for (const target of docsToUpdate) {
      if (
        target.collectionKey === 'UsersandRoles' ||
        target.collectionKey === 'users' ||
        target.collectionKey === 'users_details'
      ) {
        batch.set(
          getDocRefFromPath(target.docPath),
          {
            disabled,
            status: disabled ? 'suspended' : 'active',
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }
    }
    await batch.commit();
  },

  /**
   * Clears stale FCM & OneSignal push tokens so a user re-registers cleanly on next login.
   */
  async clearPushTokens(docsToUpdate: UserCollectionDoc[]): Promise<void> {
    const batch = writeBatch(db);
    for (const target of docsToUpdate) {
      if (
        target.collectionKey === 'UsersandRoles' ||
        target.collectionKey === 'tokenidswithemails'
      ) {
        batch.set(
          getDocRefFromPath(target.docPath),
          {
            fcmToken: '',
            onesignalTok: '',
            tokenId: '',
            tokensClearedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }
    }
    await batch.commit();
  },

  /**
   * Update a single arbitrary raw field on any Firestore user document.
   */
  async updateRawField(docPath: string, key: string, value: any): Promise<void> {
    const ref = getDocRefFromPath(docPath);
    await updateDoc(ref, { [key]: value, updatedAt: serverTimestamp() });
  },

  /**
   * Deletes one or more specific Firestore documents by their full document path.
   */
  async deleteUserDocs(docPaths: string[]): Promise<void> {
    if (docPaths.length === 0) return;
    const CHUNK = 400;
    for (let i = 0; i < docPaths.length; i += CHUNK) {
      const slice = docPaths.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      slice.forEach((p) => {
        batch.delete(getDocRefFromPath(p));
      });
      await batch.commit();
    }
  },

  /**
   * Deletes a single document by full path.
   */
  async deleteSingleDoc(docPath: string): Promise<void> {
    await deleteDoc(getDocRefFromPath(docPath));
  },

  /**
   * Upsert a user's `UsersandRoles` record directly (e.g. promote an existing `users` customer to Staff/Rider/Admin).
   */
  async assignRole(user: UnifiedUser, role: StaffRole, store: string, category: string, location: string, deliveryRange?: number): Promise<void> {
    const docKey = user.email || user.uid || user.formattedPhone || user.primaryName;
    if (!docKey) throw new Error('User needs an email, UID, or phone to assign a role.');
    const ref = doc(db, 'UsersandRoles', docKey);
    const data: Record<string, any> = {
      name: user.primaryName,
      email: user.email,
      phone: user.phone,
      role,
      store: store || 'No store',
      category: category || 'No Category',
      location: location || user.location || '',
      uid: user.uid || 'not set',
      updatedAt: serverTimestamp(),
    };
    if (role === 'Rider' && deliveryRange !== undefined && !isNaN(deliveryRange)) {
      data.deliveryRange = Number(deliveryRange);
    }
    await setDoc(ref, data, { merge: true });
  },
};
