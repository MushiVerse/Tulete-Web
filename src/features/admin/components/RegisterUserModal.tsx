/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  UserPlus,
  ShieldCheck,
  Store,
  Bike,
  UserCheck,
  Eye,
  EyeOff,
  MapPin,
  Crosshair,
  Loader2,
  Search,
  CheckCircle2,
  AlertCircle,
  Lock,
  Mail,
  Phone,
  User,
  Building2,
  Tag,
  Gauge,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  adminUserService,
  DEFAULT_DOBI_BRANCHES,
  RegisterRole,
  StoreCategory,
  STORE_CATEGORIES,
} from '../services/adminUserService';

interface RegisterUserModalProps {
  open: boolean;
  isDark: boolean;
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
}

const ROLE_OPTIONS: {
  id: RegisterRole;
  label: string;
  desc: string;
  icon: React.ComponentType<any>;
  activeCls: string;
}[] = [
  {
    id: 'Admin',
    label: 'Admin',
    desc: 'Full system access',
    icon: ShieldCheck,
    activeCls: 'border-rose-500 bg-rose-500/15 text-rose-500',
  },
  {
    id: 'Store',
    label: 'Store',
    desc: 'Food or Product store',
    icon: Store,
    activeCls: 'border-amber-500 bg-amber-500/15 text-amber-500',
  },
  {
    id: 'Rider',
    label: 'Rider',
    desc: 'Delivery + GPS & range',
    icon: Bike,
    activeCls: 'border-cyan-500 bg-cyan-500/15 text-cyan-500',
  },
  {
    id: 'Seller',
    label: 'Seller',
    desc: 'Laundry office / branch',
    icon: UserCheck,
    activeCls: 'border-indigo-500 bg-indigo-500/15 text-indigo-500',
  },
];

const EMAIL_REGEX =
  /^[a-zA-Z0-9+._%-]+@[a-zA-Z0-9][a-zA-Z0-9-]{0,64}(\.[a-zA-Z0-9][a-zA-Z0-9-]{0,25})+$/;

export const RegisterUserModal: React.FC<RegisterUserModalProps> = ({
  open,
  isDark,
  onClose,
  onSuccess,
}) => {
  const [role, setRole] = useState<RegisterRole | ''>('');
  const [category, setCategory] = useState<StoreCategory | ''>('');
  const [selectedStore, setSelectedStore] = useState('');
  const [storeSearch, setStoreSearch] = useState('');
  const [storesList, setStoresList] = useState<string[]>([]);
  const [loadingStores, setLoadingStores] = useState(false);

  const [branchesList, setBranchesList] = useState<string[]>(DEFAULT_DOBI_BRANCHES);
  const [selectedBranch, setSelectedBranch] = useState('');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [locationLatLng, setLocationLatLng] = useState('');
  const [isFetchingGps, setIsFetchingGps] = useState(false);
  const [gpsStatusMsg, setGpsStatusMsg] = useState<string | null>(null);
  const [deliveryRange, setDeliveryRange] = useState('');

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [createAuthAccount, setCreateAuthAccount] = useState(true);

  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchBrowserLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatusMsg('Browser geolocation is unavailable; enter lat,lng manually.');
      return;
    }
    setIsFetchingGps(true);
    setGpsStatusMsg('Fetching current coordinates...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = `${pos.coords.latitude},${pos.coords.longitude}`;
        setLocationLatLng(coords);
        setGpsStatusMsg(`GPS captured (${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)})`);
        setIsFetchingGps(false);
      },
      (err) => {
        setGpsStatusMsg(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied — enter lat,lng manually.'
            : 'Could not auto-fetch GPS — enter lat,lng manually.'
        );
        setIsFetchingGps(false);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    );
  };

  // Reset form, load branches & auto-fetch GPS when modal opens (mirrors Flutter AddUser.dart initState)
  useEffect(() => {
    if (!open) return;
    setRole('');
    setCategory('');
    setSelectedStore('');
    setStoreSearch('');
    setStoresList([]);
    setSelectedBranch('');
    setName('');
    setEmail('');
    setPhone('');
    setLocationLatLng('');
    setDeliveryRange('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setCreateAuthAccount(true);
    setFormError(null);
    setGpsStatusMsg(null);

    adminUserService.fetchDobiBranches().then((list) => {
      if (list.length > 0) setBranchesList(list);
    });

    fetchBrowserLocation();
  }, [open]);

  // Fetch stores filtered by category when Store role + category selected (mirrors Flutter getStoresFuc1)
  useEffect(() => {
    if (!open || role !== 'Store' || !category) {
      setStoresList([]);
      return;
    }
    let cancelled = false;
    setLoadingStores(true);
    setSelectedStore('');
    setStoreSearch('');

    adminUserService
      .fetchStoresByCategory(category)
      .then((list) => {
        if (!cancelled) setStoresList(list);
      })
      .catch((err) => {
        console.error('Failed to fetch stores for category:', category, err);
        if (!cancelled) {
          toast.error('Failed to load stores for the selected category.');
          setStoresList([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingStores(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, role, category]);

  const filteredStores = useMemo(() => {
    const q = storeSearch.trim().toLowerCase();
    if (!q) return storesList;
    return storesList.filter((s) => s.toLowerCase().includes(q));
  }, [storesList, storeSearch]);

  if (!open) return null;

  const textPrimary = isDark ? 'text-white' : 'text-slate-900';
  const textMuted = isDark ? 'text-zinc-400' : 'text-slate-500';
  const inputBg = isDark
    ? 'bg-zinc-950 border-zinc-800 text-white placeholder:text-zinc-600'
    : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400';

  const handleRoleChange = (nextRole: RegisterRole) => {
    setRole(nextRole);
    setFormError(null);
    if (nextRole !== 'Store') {
      setCategory('');
      setSelectedStore('');
      setStoreSearch('');
    }
    if (nextRole !== 'Seller') {
      setSelectedBranch('');
    }
    if (nextRole === 'Rider' && !locationLatLng) {
      fetchBrowserLocation();
    }
  };

  const validate = (): string | null => {
    if (!role) return 'Select a role (Admin, Store, Rider, or Seller).';

    if (role === 'Store') {
      if (!category) return 'Select a store category (Product or Food).';
      if (!selectedStore.trim()) return 'Select a store from the list.';
    } else if (role === 'Seller') {
      if (!selectedBranch.trim()) return 'Select an office / branch.';
      if (!name.trim()) return 'Fill in the seller name.';
    } else if (role === 'Rider') {
      if (!name.trim()) return 'Fill in the rider name.';
      if (!locationLatLng.trim()) return 'Fill in latitude and longitude (e.g. -6.1731,35.7419).';
      if (!deliveryRange.trim() || isNaN(parseInt(deliveryRange, 10)) || parseInt(deliveryRange, 10) <= 0) {
        return 'Fill in a valid rider delivery range (numeric value, e.g. 600 or 1200).';
      }
    } else if (role === 'Admin') {
      if (!name.trim()) return 'Fill in the admin name.';
    }

    const cleanEmail = email.trim();
    if (!cleanEmail) return 'Fill in email address.';
    if (!EMAIL_REGEX.test(cleanEmail)) return 'Invalid email address format.';

    const cleanPhone = phone.trim();
    if (!cleanPhone) return 'Fill in phone number.';
    if (!/^\d{10}$/.test(cleanPhone)) {
      return 'Phone number must be exactly 10 digits (e.g. 0756XXXXXX).';
    }

    if (!password) return 'Password is required.';
    if (password.length < 6) return 'Password should be at least 6 characters long.';
    if (confirmPassword !== password) return 'Passwords must match.';

    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const validationError = validate();
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setIsSubmitting(true);
    try {
      await adminUserService.registerStaffUser({
        role: role as RegisterRole,
        name: name.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        password,
        category: role === 'Store' ? (category as StoreCategory) : '',
        store: role === 'Store' ? selectedStore.trim() : undefined,
        branch: role === 'Seller' ? selectedBranch.trim() : undefined,
        location: role === 'Seller' ? selectedBranch.trim() : locationLatLng.trim(),
        deliveryRange: role === 'Rider' ? parseInt(deliveryRange, 10) : undefined,
        createAuthAccount,
      });

      toast.success(
        `Registered ${role} account (${role === 'Store' ? selectedStore : name.trim()}) successfully!`
      );
      await onSuccess();
      onClose();
    } catch (err: any) {
      console.error('User registration failed:', err);
      const code = err?.code || '';
      if (code === 'auth/email-already-in-use') {
        setFormError(
          'Email already exists in Firebase Authentication. If this user already has a login, uncheck "Create Firebase Auth login" below to write only their Firestore records.'
        );
      } else if (code === 'auth/invalid-email') {
        setFormError('Invalid email address. Please correct the email and try again.');
      } else if (code === 'auth/weak-password') {
        setFormError('Password is too weak. Use at least 6 characters.');
      } else {
        setFormError(err?.message || 'Registration failed. Please try again.');
      }
      toast.error('User registration failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        className={`w-full max-w-xl rounded-2xl border max-h-[92vh] flex flex-col overflow-hidden shadow-2xl ${
          isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
        }`}
      >
        {/* Header */}
        <div
          className={`px-5 py-4 border-b flex items-center justify-between ${
            isDark ? 'border-zinc-800' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-gradient-to-tr from-amber-500 to-orange-400 text-slate-950 shadow-md shadow-amber-500/20">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className={`text-base font-black ${textPrimary}`}>User Register</h3>
              <p className={`text-xs ${textMuted}`}>
                Role-based staff registration (Admin, Store, Rider, Seller)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Error Banner */}
          {formError && (
            <div className="p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-400 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
              <p className="font-semibold leading-relaxed">{formError}</p>
            </div>
          )}

          {/* 1. Role Selector */}
          <div>
            <label className={`block font-extrabold mb-2 ${textPrimary}`}>
              Select a Role <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {ROLE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = role === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleRoleChange(opt.id)}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-1 ${
                      active
                        ? `${opt.activeCls} ring-2 ring-current/25 shadow-sm`
                        : isDark
                          ? 'border-zinc-800 bg-zinc-950/60 text-zinc-300 hover:border-zinc-700'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <Icon className="w-4 h-4" />
                      {active && <CheckCircle2 className="w-3.5 h-3.5" />}
                    </div>
                    <span className="font-black text-xs">{opt.label}</span>
                    <span className={`text-[10px] leading-tight ${active ? 'opacity-90' : textMuted}`}>
                      {opt.desc}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. STORE ROLE: Category + Searchable Store Picker */}
          {role === 'Store' && (
            <div
              className={`p-3.5 rounded-xl border space-y-3 ${
                isDark ? 'border-amber-500/25 bg-amber-500/5' : 'border-amber-200 bg-amber-50/60'
              }`}
            >
              <div>
                <label className={`flex items-center gap-1.5 font-extrabold mb-1.5 ${textPrimary}`}>
                  <Tag className="w-3.5 h-3.5 text-amber-500" />
                  <span>
                    Select a Category <span className="text-rose-500">*</span>
                  </span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {STORE_CATEGORIES.map((cat) => {
                    const active = category === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategory(cat)}
                        className={`py-2 px-3 rounded-xl border font-extrabold transition-all cursor-pointer ${
                          active
                            ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-sm'
                            : isDark
                              ? 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                              : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400'
                        }`}
                      >
                        {cat === 'Product' ? 'Product Store' : 'Food Store'}
                      </button>
                    );
                  })}
                </div>
              </div>

              {category && (
                <div className="space-y-2.5">
                  <div>
                    <label className={`block font-bold mb-1 ${textPrimary}`}>
                      Search a Store ({storesList.length} available)
                    </label>
                    <div className="relative">
                      <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${textMuted}`} />
                      <input
                        type="text"
                        value={storeSearch}
                        onChange={(e) => setStoreSearch(e.target.value)}
                        placeholder={`Filter ${category.toLowerCase()} stores...`}
                        className={`w-full pl-8 pr-3 py-2 rounded-xl border font-medium focus:outline-none focus:ring-2 focus:ring-amber-500/30 ${inputBg}`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className={`block font-bold mb-1 ${textPrimary}`}>
                      Select a Store <span className="text-rose-500">*</span>
                    </label>
                    {loadingStores ? (
                      <div className={`flex items-center gap-2 py-2.5 px-3 rounded-xl border ${inputBg}`}>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-500" />
                        <span className={textMuted}>Loading {category} stores from Firestore...</span>
                      </div>
                    ) : (
                      <select
                        value={selectedStore}
                        onChange={(e) => setSelectedStore(e.target.value)}
                        required
                        className={`w-full px-3 py-2 rounded-xl border font-bold focus:outline-none focus:ring-2 focus:ring-amber-500/30 ${inputBg}`}
                      >
                        <option value="">
                          {filteredStores.length === 0
                            ? 'No matching stores found'
                            : '-- Choose a store --'}
                        </option>
                        {filteredStores.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    )}
                    {selectedStore && (
                      <p className="text-[11px] text-amber-500 font-semibold mt-1">
                        Account name &amp; store will both be set to &ldquo;{selectedStore}&rdquo;
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 3. SELLER ROLE: Office / Branch Selector */}
          {role === 'Seller' && (
            <div
              className={`p-3.5 rounded-xl border space-y-2 ${
                isDark ? 'border-indigo-500/25 bg-indigo-500/5' : 'border-indigo-200 bg-indigo-50/60'
              }`}
            >
              <label className={`flex items-center gap-1.5 font-extrabold ${textPrimary}`}>
                <Building2 className="w-3.5 h-3.5 text-indigo-500" />
                <span>
                  Select an Office / Branch <span className="text-rose-500">*</span>
                </span>
              </label>
              <select
                value={selectedBranch}
                onChange={(e) => setSelectedBranch(e.target.value)}
                required
                className={`w-full px-3 py-2 rounded-xl border font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500/30 ${inputBg}`}
              >
                <option value="">-- Choose office / branch --</option>
                {branchesList.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
              <p className={`text-[10px] font-medium ${textMuted}`}>
                Automatically assigns <code className="text-indigo-400">category: &quot;Laundry&quot;</code>,{' '}
                <code className="text-indigo-400">store: &quot;Tulete Dobi&quot;</code>, and{' '}
                <code className="text-indigo-400">location: &quot;{selectedBranch || '...'}&quot;</code>.
              </p>
            </div>
          )}

          {/* 4. NAME FIELD (Shown for Admin, Rider, Seller — hidden for Store or unselected role) */}
          {role && role !== 'Store' && (
            <div>
              <label className={`flex items-center gap-1.5 font-bold mb-1 ${textPrimary}`}>
                <User className="w-3.5 h-3.5 text-amber-500" />
                <span>
                  Name <span className="text-rose-500">*</span>
                </span>
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Juma Ali"
                className={`w-full px-3 py-2 rounded-xl border font-medium focus:outline-none focus:ring-2 focus:ring-amber-500/30 ${inputBg}`}
              />
            </div>
          )}

          {/* 5. EMAIL & PHONE (Required for all roles) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={`flex items-center gap-1.5 font-bold mb-1 ${textPrimary}`}>
                <Mail className="w-3.5 h-3.5 text-amber-500" />
                <span>
                  Email <span className="text-rose-500">*</span>
                </span>
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value.replace(/\s+/g, ''))}
                placeholder="example@tulete.net"
                className={`w-full px-3 py-2 rounded-xl border font-medium focus:outline-none focus:ring-2 focus:ring-amber-500/30 ${inputBg}`}
              />
            </div>

            <div>
              <label className={`flex items-center gap-1.5 font-bold mb-1 ${textPrimary}`}>
                <Phone className="w-3.5 h-3.5 text-amber-500" />
                <span>
                  Phone (10 digits) <span className="text-rose-500">*</span>
                </span>
              </label>
              <input
                type="tel"
                inputMode="numeric"
                required
                maxLength={10}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="Ex: 0756123456"
                className={`w-full px-3 py-2 rounded-xl border font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/30 ${inputBg}`}
              />
              <div className="flex items-center justify-between mt-1">
                <span
                  className={`text-[10px] font-bold ${
                    phone.length === 10
                      ? 'text-emerald-500'
                      : phone.length > 0
                        ? 'text-amber-500'
                        : textMuted
                  }`}
                >
                  {phone.length === 10
                    ? '✓ Valid 10-digit phone'
                    : `${phone.length}/10 digits`}
                </span>
              </div>
            </div>
          </div>

          {/* 6. RIDER ROLE: Location (LatLong) + Delivery Range */}
          {role === 'Rider' && (
            <div
              className={`p-3.5 rounded-xl border space-y-3 ${
                isDark ? 'border-cyan-500/25 bg-cyan-500/5' : 'border-cyan-200 bg-cyan-50/60'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className={`flex items-center gap-1.5 font-extrabold ${textPrimary}`}>
                    <MapPin className="w-3.5 h-3.5 text-cyan-500" />
                    <span>
                      Location (LatLong) <span className="text-rose-500">*</span>
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={fetchBrowserLocation}
                    disabled={isFetchingGps}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-500 text-[10px] font-extrabold cursor-pointer disabled:opacity-50"
                  >
                    {isFetchingGps ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Crosshair className="w-3 h-3" />
                    )}
                    <span>{isFetchingGps ? 'Fetching...' : 'Use Current GPS'}</span>
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={locationLatLng}
                  onChange={(e) => setLocationLatLng(e.target.value)}
                  placeholder="Ex: -6.1731,35.7419"
                  className={`w-full px-3 py-2 rounded-xl border font-mono focus:outline-none focus:ring-2 focus:ring-cyan-500/30 ${inputBg}`}
                />
                {gpsStatusMsg && (
                  <p className={`text-[10px] mt-1 font-medium ${textMuted}`}>{gpsStatusMsg}</p>
                )}
              </div>

              <div>
                <label className={`flex items-center gap-1.5 font-extrabold mb-1 ${textPrimary}`}>
                  <Gauge className="w-3.5 h-3.5 text-cyan-500" />
                  <span>
                    Delivery Range <span className="text-rose-500">*</span>
                  </span>
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  step={1}
                  value={deliveryRange}
                  onChange={(e) => setDeliveryRange(e.target.value.replace(/\D/g, ''))}
                  placeholder="Ex: 600, 1200"
                  className={`w-full px-3 py-2 rounded-xl border font-mono focus:outline-none focus:ring-2 focus:ring-cyan-500/30 ${inputBg}`}
                />
              </div>
            </div>
          )}

          {/* 7. PASSWORD & CONFIRM PASSWORD */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={`flex items-center gap-1.5 font-bold mb-1 ${textPrimary}`}>
                <Lock className="w-3.5 h-3.5 text-amber-500" />
                <span>
                  Password <span className="text-rose-500">*</span>
                </span>
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min. 6 characters"
                  className={`w-full pl-3 pr-9 py-2 rounded-xl border font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/30 ${inputBg}`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className={`absolute right-2.5 top-1/2 -translate-y-1/2 p-1 cursor-pointer ${textMuted} hover:text-amber-500`}
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className={`flex items-center gap-1.5 font-bold mb-1 ${textPrimary}`}>
                <Lock className="w-3.5 h-3.5 text-amber-500" />
                <span>
                  Re-Enter Password <span className="text-rose-500">*</span>
                </span>
              </label>
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm password"
                className={`w-full px-3 py-2 rounded-xl border font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/30 ${inputBg}`}
              />
              {confirmPassword && confirmPassword !== password && (
                <p className="text-[10px] text-rose-500 font-bold mt-1">Passwords must match</p>
              )}
            </div>
          </div>

          {/* 8. Firebase Auth & 5-Collection Sync Info */}
          <div
            className={`p-3 rounded-xl border space-y-2 ${
              isDark ? 'border-zinc-800 bg-zinc-950/60' : 'border-slate-200 bg-slate-50'
            }`}
          >
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={createAuthAccount}
                onChange={(e) => setCreateAuthAccount(e.target.checked)}
                className="mt-0.5 rounded text-amber-500"
              />
              <div>
                <p className={`font-bold ${textPrimary}`}>
                  Create Firebase Auth login account (recommended)
                </p>
                <p className={`text-[10px] ${textMuted}`}>
                  Uses an isolated secondary Firebase app so your current Admin session stays logged in.
                </p>
              </div>
            </label>

            <div className={`pt-2 border-t text-[10px] leading-relaxed ${isDark ? 'border-zinc-800 text-zinc-400' : 'border-slate-200 text-slate-600'}`}>
              <span className="font-extrabold">Writes exact Flutter schema to 5 collections:</span>{' '}
              <code className="text-amber-500">UsersandRoles</code>,{' '}
              <code className="text-emerald-500">userCreds</code>,{' '}
              <code className="text-sky-500">users/&#123;email&#125;/details</code>,{' '}
              <code className="text-purple-400">tokenidswithemails</code>,{' '}
              <code className="text-pink-400">versioncontrol</code>.
            </div>
          </div>

          {/* Actions */}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className={`px-4 py-2 rounded-xl font-bold border cursor-pointer ${
                isDark
                  ? 'border-zinc-700 text-zinc-300 hover:bg-zinc-800'
                  : 'border-slate-300 text-slate-700 hover:bg-slate-100'
              }`}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black shadow-md shadow-amber-500/20 cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Registering...</span>
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4" />
                  <span>Add {role || 'User'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
