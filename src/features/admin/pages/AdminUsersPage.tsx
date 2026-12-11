/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Users, ShieldCheck, KeyRound, Bell, BarChart3, Plus, Search, RefreshCw,
  Pencil, Trash2, Eye, Copy, Check, Phone, Mail, MapPin, Building2, Download,
  Send, X, AlertTriangle, Ban, CheckCircle2, Layers, Database, Sparkles,
  UserPlus, BellOff, MessageCircle, ExternalLink
} from 'lucide-react';
import { toast } from 'sonner';
import { useAdminTheme } from '../context/AdminThemeContext';
import { AdminPagination } from '../components/AdminPagination';
import {
  adminUserService,
  UnifiedUser,
  UserCollectionDoc,
  UserCollectionKey,
  USER_ROLES,
  StaffRole,
  SaveUserPayload,
} from '../services/adminUserService';
import { adminSmsService, formatTanzanianPhone } from '../services/adminSmsService';

type ViewTab = 'unified' | 'UsersandRoles' | 'users' | 'userCreds' | 'tokenidswithemails' | 'analytics_users';

const SOURCE_BADGE_STYLES: Record<UserCollectionKey, { label: string; cls: string }> = {
  UsersandRoles: { label: 'UsersandRoles', cls: 'bg-amber-500/15 text-amber-500 border-amber-500/30' },
  users: { label: 'users', cls: 'bg-blue-500/15 text-blue-500 border-blue-500/30' },
  users_details: { label: 'users/details', cls: 'bg-sky-500/15 text-sky-500 border-sky-500/30' },
  userCreds: { label: 'userCreds', cls: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30' },
  tokenidswithemails: { label: 'tokens', cls: 'bg-purple-500/15 text-purple-500 border-purple-500/30' },
  analytics_users: { label: 'analytics', cls: 'bg-pink-500/15 text-pink-500 border-pink-500/30' },
};

const ROLE_BADGE_STYLES: Record<string, string> = {
  Admin: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
  Store: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
  Rider: 'bg-cyan-500/15 text-cyan-500 border-cyan-500/30',
  Seller: 'bg-indigo-500/15 text-indigo-500 border-indigo-500/30',
  Customer: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
  DefaultUser: 'bg-zinc-500/15 text-zinc-400 border-zinc-500/30',
};

const EMPTY_FORM: SaveUserPayload = {
  name: '',
  email: '',
  phone: '',
  role: 'Seller',
  store: 'Tulete Dobi',
  category: 'Laundry',
  location: '',
  deliveryRange: 5000,
  password: '',
  disabled: false,
  city: '',
  bio: '',
};

export const AdminUsersPage: React.FC = () => {
  const { theme } = useAdminTheme();
  const isDark = theme === 'dark';

  // Data state
  const [allDocs, setAllDocs] = useState<UserCollectionDoc[]>([]);
  const [unifiedUsers, setUnifiedUsers] = useState<UnifiedUser[]>([]);
  const [counts, setCounts] = useState<Record<UserCollectionKey, number>>({
    UsersandRoles: 0,
    users: 0,
    users_details: 0,
    userCreds: 0,
    tokenidswithemails: 0,
    analytics_users: 0,
  });
  const [storesList, setStoresList] = useState<string[]>([]);
  const [branchesList, setBranchesList] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filters & navigation
  const [activeTab, setActiveTab] = useState<ViewTab>('unified');
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended' | 'tokens'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Bulk selection (tracks docPath in collection tabs or unified.key in unified tab)
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());

  // Modals
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingTarget, setEditingTarget] = useState<{
    mode: 'create' | 'edit';
    unified?: UnifiedUser;
    singleDoc?: UserCollectionDoc;
  }>({ mode: 'create' });
  const [formState, setFormState] = useState<SaveUserPayload>(EMPTY_FORM);
  const [createTargets, setCreateTargets] = useState({
    usersAndRoles: true,
    usersDetails: true,
    userCreds: true,
    tokenIds: true,
  });
  const [syncLinkedOnEdit, setSyncLinkedOnEdit] = useState(true);
  const [isSavingForm, setIsSavingForm] = useState(false);

  // Detail / Inspector Modal
  const [inspectingUser, setInspectingUser] = useState<UnifiedUser | null>(null);
  const [expandedDocPath, setExpandedDocPath] = useState<string | null>(null);
  const [rawFieldDraft, setRawFieldDraft] = useState({ key: '', value: '' });
  const [isBusyAction, setIsBusyAction] = useState(false);

  // Delete Confirmation Modal
  const [deleteModal, setDeleteModal] = useState<{
    open: boolean;
    title: string;
    docs: UserCollectionDoc[];
    selectedPaths: Set<string>;
  }>({ open: false, title: '', docs: [], selectedPaths: new Set() });
  const [isDeleting, setIsDeleting] = useState(false);

  // Quick SMS Modal
  const [quickSmsTarget, setQuickSmsTarget] = useState<{ name: string; phone: string } | null>(null);
  const [quickSmsText, setQuickSmsText] = useState('');
  const [isSendingQuickSms, setIsSendingQuickSms] = useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await adminUserService.fetchAllUserData();
      setAllDocs(res.docs);
      setUnifiedUsers(res.unified);
      setCounts(res.counts);
      setStoresList(res.storesList);
      setBranchesList(res.branchesList);

      // Keep inspectingUser fresh if modal is open
      setInspectingUser((prev) => {
        if (!prev) return null;
        return res.unified.find((u) => u.key === prev.key) || null;
      });
    } catch (err: any) {
      console.error('Failed to load user records:', err);
      toast.error(`Failed to load users: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    setCurrentPage(1);
    setSelectedKeys(new Set());
  }, [activeTab, searchQuery, roleFilter, statusFilter]);

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  // Filtered Unified Users
  const filteredUnified = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return unifiedUsers.filter((u) => {
      if (roleFilter !== 'all' && u.role.toLowerCase() !== roleFilter.toLowerCase()) return false;
      if (statusFilter === 'active' && u.disabled) return false;
      if (statusFilter === 'suspended' && !u.disabled) return false;
      if (statusFilter === 'tokens' && !u.hasPushTokens) return false;

      if (!q) return true;
      return (
        u.primaryName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.phone.toLowerCase().includes(q) ||
        u.formattedPhone.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q) ||
        u.store.toLowerCase().includes(q) ||
        u.location.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
      );
    });
  }, [unifiedUsers, searchQuery, roleFilter, statusFilter]);

  // Filtered Single-Collection Docs
  const filteredDocs = useMemo(() => {
    if (activeTab === 'unified') return [];
    const q = searchQuery.toLowerCase().trim();
    return allDocs.filter((d) => {
      if (activeTab === 'users') {
        if (d.collectionKey !== 'users' && d.collectionKey !== 'users_details') return false;
      } else if (d.collectionKey !== activeTab) {
        return false;
      }

      if (roleFilter !== 'all' && d.role.toLowerCase() !== roleFilter.toLowerCase()) return false;
      if (statusFilter === 'active' && d.disabled) return false;
      if (statusFilter === 'suspended' && !d.disabled) return false;
      if (statusFilter === 'tokens' && !(d.hasFcmToken || d.hasOneSignalToken)) return false;

      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.email.toLowerCase().includes(q) ||
        d.phone.toLowerCase().includes(q) ||
        d.formattedPhone.toLowerCase().includes(q) ||
        d.role.toLowerCase().includes(q) ||
        d.store.toLowerCase().includes(q) ||
        d.location.toLowerCase().includes(q) ||
        d.docId.toLowerCase().includes(q) ||
        d.docPath.toLowerCase().includes(q)
      );
    });
  }, [allDocs, activeTab, searchQuery, roleFilter, statusFilter]);

  const currentListLength = activeTab === 'unified' ? filteredUnified.length : filteredDocs.length;
  const totalPages = Math.ceil(currentListLength / pageSize) || 1;

  const paginatedUnified = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredUnified.slice(start, start + pageSize);
  }, [filteredUnified, currentPage, pageSize]);

  const paginatedDocs = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredDocs.slice(start, start + pageSize);
  }, [filteredDocs, currentPage, pageSize]);

  // Open Create Modal
  const openCreateModal = () => {
    setEditingTarget({ mode: 'create' });
    setFormState(EMPTY_FORM);
    setCreateTargets({
      usersAndRoles: true,
      usersDetails: true,
      userCreds: true,
      tokenIds: true,
    });
    setShowFormModal(true);
  };

  // Open Edit Modal from UnifiedUser
  const openEditUnified = (user: UnifiedUser) => {
    setEditingTarget({ mode: 'edit', unified: user });
    setSyncLinkedOnEdit(true);
    setFormState({
      name: user.primaryName,
      email: user.email,
      phone: user.phone,
      role: user.role || 'Customer',
      store: user.store,
      category: user.category,
      location: user.location,
      deliveryRange: user.deliveryRange,
      password: '',
      disabled: user.disabled,
      city: user.location,
      bio: '',
      uid: user.uid,
    });
    setShowFormModal(true);
  };

  // Open Edit Modal from Single Doc
  const openEditDoc = (docItem: UserCollectionDoc) => {
    setEditingTarget({ mode: 'edit', singleDoc: docItem });
    setSyncLinkedOnEdit(false);
    setFormState({
      name: docItem.name,
      email: docItem.email,
      phone: docItem.phone,
      role: docItem.role || 'Customer',
      store: docItem.store,
      category: docItem.category,
      location: docItem.location,
      deliveryRange: docItem.deliveryRange,
      password: '',
      disabled: docItem.disabled,
      city: (docItem.raw?.city as string) || docItem.location,
      bio: (docItem.raw?.bio as string) || '',
      uid: docItem.uid,
    });
    setShowFormModal(true);
  };

  // Submit Create or Edit
  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState.name.trim() && !formState.email.trim() && !formState.phone.trim()) {
      toast.error('Please enter at least a name, email, or phone number.');
      return;
    }

    setIsSavingForm(true);
    try {
      if (editingTarget.mode === 'create') {
        if (createTargets.usersAndRoles && !formState.email.trim()) {
          toast.error('Email is required when saving to UsersandRoles.');
          setIsSavingForm(false);
          return;
        }
        if (createTargets.userCreds && !formState.phone.trim()) {
          toast.error('Phone number is required when saving to userCreds.');
          setIsSavingForm(false);
          return;
        }
        await adminUserService.createUserRecords(formState, createTargets);
        toast.success('User records created successfully!');
      } else if (editingTarget.unified) {
        const docsToUpdate = syncLinkedOnEdit
          ? editingTarget.unified.docs
          : editingTarget.unified.docs.slice(0, 1);
        await adminUserService.updateUserRecords(docsToUpdate, formState);

        // If admin assigned a staff role to a user who didn't have a UsersandRoles doc yet, create it
        const hasRolesDoc = editingTarget.unified.docs.some((d) => d.collectionKey === 'UsersandRoles');
        if (
          syncLinkedOnEdit &&
          !hasRolesDoc &&
          formState.email.trim() &&
          ['Admin', 'Store', 'Rider', 'Seller'].includes(formState.role)
        ) {
          await adminUserService.assignRole(
            { ...editingTarget.unified, primaryName: formState.name, email: formState.email, phone: formState.phone },
            formState.role as StaffRole,
            formState.store,
            formState.category,
            formState.location,
            formState.deliveryRange
          );
        }

        toast.success(`Updated ${docsToUpdate.length} document${docsToUpdate.length > 1 ? 's' : ''} successfully!`);
      } else if (editingTarget.singleDoc) {
        await adminUserService.updateUserRecords([editingTarget.singleDoc], formState);
        toast.success(`Updated ${editingTarget.singleDoc.collectionKey} document!`);
      }

      setShowFormModal(false);
      await loadData();
    } catch (err: any) {
      console.error('Save user failed:', err);
      toast.error(`Failed to save: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsSavingForm(false);
    }
  };

  // Delete helpers
  const openDeleteForUnified = (user: UnifiedUser) => {
    setDeleteModal({
      open: true,
      title: `Delete records for "${user.primaryName}"`,
      docs: user.docs,
      selectedPaths: new Set(user.docs.map((d) => d.docPath)),
    });
  };

  const openDeleteForDoc = (docItem: UserCollectionDoc) => {
    setDeleteModal({
      open: true,
      title: `Delete ${docItem.collectionKey} record "${docItem.name}"`,
      docs: [docItem],
      selectedPaths: new Set([docItem.docPath]),
    });
  };

  const openBulkDelete = () => {
    if (selectedKeys.size === 0) return;
    let docsToDelete: UserCollectionDoc[] = [];
    if (activeTab === 'unified') {
      unifiedUsers.forEach((u) => {
        if (selectedKeys.has(u.key)) {
          docsToDelete.push(...u.docs);
        }
      });
    } else {
      docsToDelete = filteredDocs.filter((d) => selectedKeys.has(d.docPath));
    }
    setDeleteModal({
      open: true,
      title: `Bulk delete ${selectedKeys.size} selected item${selectedKeys.size > 1 ? 's' : ''}`,
      docs: docsToDelete,
      selectedPaths: new Set(docsToDelete.map((d) => d.docPath)),
    });
  };

  const handleConfirmDelete = async () => {
    const paths = Array.from(deleteModal.selectedPaths);
    if (paths.length === 0) {
      toast.error('Select at least one Firestore document to delete.');
      return;
    }
    setIsDeleting(true);
    try {
      await adminUserService.deleteUserDocs(paths);
      toast.success(`Deleted ${paths.length} document${paths.length > 1 ? 's' : ''} from Firestore.`);
      setDeleteModal({ open: false, title: '', docs: [], selectedPaths: new Set() });
      setSelectedKeys(new Set());
      await loadData();
    } catch (err: any) {
      console.error('Delete failed:', err);
      toast.error(`Failed to delete: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsDeleting(false);
    }
  };

  // Toggle suspend/activate
  const handleToggleDisabled = async (user: UnifiedUser) => {
    setIsBusyAction(true);
    try {
      await adminUserService.toggleUserDisabled(user.docs, !user.disabled);
      toast.success(user.disabled ? `Re-activated ${user.primaryName}` : `Suspended ${user.primaryName}`);
      await loadData();
    } catch (err: any) {
      toast.error(`Status update failed: ${err?.message}`);
    } finally {
      setIsBusyAction(false);
    }
  };

  // Clear push tokens
  const handleClearTokens = async (user: UnifiedUser) => {
    setIsBusyAction(true);
    try {
      await adminUserService.clearPushTokens(user.docs);
      toast.success(`Cleared push tokens for ${user.primaryName}`);
      await loadData();
    } catch (err: any) {
      toast.error(`Failed to clear tokens: ${err?.message}`);
    } finally {
      setIsBusyAction(false);
    }
  };

  // Add/update raw field inside Inspector
  const handleSaveRawField = async (docPath: string) => {
    const k = rawFieldDraft.key.trim();
    if (!k) {
      toast.error('Field name cannot be empty.');
      return;
    }
    setIsBusyAction(true);
    try {
      let parsedVal: any = rawFieldDraft.value;
      if (parsedVal === 'true') parsedVal = true;
      else if (parsedVal === 'false') parsedVal = false;
      else if (parsedVal !== '' && !isNaN(Number(parsedVal)) && !parsedVal.startsWith('0')) {
        parsedVal = Number(parsedVal);
      }
      await adminUserService.updateRawField(docPath, k, parsedVal);
      toast.success(`Updated field "${k}" on ${docPath}`);
      setRawFieldDraft({ key: '', value: '' });
      await loadData();
    } catch (err: any) {
      toast.error(`Failed to update field: ${err?.message}`);
    } finally {
      setIsBusyAction(false);
    }
  };

  // Quick direct SMS
  const handleSendQuickSms = async () => {
    if (!quickSmsTarget || !quickSmsText.trim()) return;
    const { formatted, isValid } = formatTanzanianPhone(quickSmsTarget.phone);
    if (!isValid) {
      toast.error('Invalid Tanzanian phone number (needs 07XXXXXXXX or 255XXXXXXXXX).');
      return;
    }
    setIsSendingQuickSms(true);
    try {
      const res = await adminSmsService.sendSingleBatchKilaKona(quickSmsText.trim(), [formatted]);
      if (res.success) {
        toast.success(`SMS sent to ${quickSmsTarget.name} (${formatted})!`);
        setQuickSmsTarget(null);
        setQuickSmsText('');
      } else {
        toast.error(`SMS failed: ${res.error || 'Gateway error'}`);
      }
    } catch (err: any) {
      toast.error(`SMS error: ${err?.message}`);
    } finally {
      setIsSendingQuickSms(false);
    }
  };

  // Export CSV
  const handleExportCsv = () => {
    const rows =
      activeTab === 'unified'
        ? [
            ['Name', 'Email', 'Phone', 'Role', 'Store', 'Location', 'Status', 'Collections', 'UID'],
            ...filteredUnified.map((u) => [
              u.primaryName,
              u.email,
              u.formattedPhone || u.phone,
              u.role,
              u.store,
              u.location,
              u.disabled ? 'Suspended' : 'Active',
              u.sources.join(' | '),
              u.uid,
            ]),
          ]
        : [
            ['Collection', 'Doc ID', 'Name', 'Email', 'Phone', 'Role', 'Store', 'Location', 'UID'],
            ...filteredDocs.map((d) => [
              d.collectionKey,
              d.docId,
              d.name,
              d.email,
              d.formattedPhone || d.phone,
              d.role,
              d.store,
              d.location,
              d.uid,
            ]),
          ];

    const csv = rows
      .map((r) => r.map((cell) => `"${String(cell || '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tulete-users-${activeTab}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`Exported ${rows.length - 1} records to CSV`);
  };

  const toggleSelectRow = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const cardBg = isDark
    ? 'bg-zinc-900/80 border-zinc-800/80 backdrop-blur-xl'
    : 'bg-white border-slate-200/80 shadow-xs';
  const textPrimary = isDark ? 'text-white' : 'text-slate-900';
  const textMuted = isDark ? 'text-zinc-400' : 'text-slate-500';
  const inputBg = isDark
    ? 'bg-zinc-950 border-zinc-800 text-white placeholder:text-zinc-600'
    : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400';

  const tabs: { id: ViewTab; label: string; count: number; icon: React.ComponentType<any> }[] = [
    { id: 'unified', label: 'All Unified', count: unifiedUsers.length, icon: Layers },
    { id: 'UsersandRoles', label: 'UsersandRoles', count: counts.UsersandRoles, icon: ShieldCheck },
    { id: 'users', label: 'users', count: counts.users + counts.users_details, icon: Users },
    { id: 'userCreds', label: 'userCreds', count: counts.userCreds, icon: KeyRound },
    { id: 'tokenidswithemails', label: 'Tokens', count: counts.tokenidswithemails, icon: Bell },
    { id: 'analytics_users', label: 'Analytics', count: counts.analytics_users, icon: BarChart3 },
  ];

  const { formatted: liveFormattedPhone, isValid: livePhoneValid } = formatTanzanianPhone(formState.phone);

  return (
    <div className="space-y-6 animate-in fade-in duration-300 pb-16">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-gradient-to-tr from-amber-500 to-orange-400 text-slate-950 shadow-md shadow-amber-500/20">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <h1 className={`text-xl sm:text-2xl font-black tracking-tight ${textPrimary}`}>
              User &amp; Role Management
            </h1>
            <p className={`text-xs sm:text-sm font-medium ${textMuted}`}>
              Manage accounts across <code className="text-amber-500 font-mono">users</code>,{' '}
              <code className="text-amber-500 font-mono">UsersandRoles</code>,{' '}
              <code className="text-amber-500 font-mono">userCreds</code>, push tokens &amp; analytics
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={openCreateModal}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition-all shadow-md shadow-amber-500/20 cursor-pointer active:scale-95"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add User / Staff</span>
          </button>

          <button
            onClick={handleExportCsv}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-extrabold transition-all cursor-pointer ${
              isDark
                ? 'bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-200'
                : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700 shadow-xs'
            }`}
          >
            <Download className="w-3.5 h-3.5 text-emerald-500" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={loadData}
            disabled={isLoading}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-extrabold transition-all cursor-pointer ${
              isDark
                ? 'bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-300'
                : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700 shadow-xs'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-amber-500' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Unique Profiles', val: unifiedUsers.length, sub: 'Merged view', icon: Layers, color: 'text-amber-500 bg-amber-500/10' },
          { label: 'UsersandRoles', val: counts.UsersandRoles, sub: 'Staff & RBAC', icon: ShieldCheck, color: 'text-rose-500 bg-rose-500/10' },
          { label: 'users / details', val: counts.users + counts.users_details, sub: 'App profiles', icon: Users, color: 'text-blue-500 bg-blue-500/10' },
          { label: 'userCreds', val: counts.userCreds, sub: 'Phone creds', icon: KeyRound, color: 'text-emerald-500 bg-emerald-500/10' },
          { label: 'Push Tokens', val: counts.tokenidswithemails, sub: 'tokenidswithemails', icon: Bell, color: 'text-purple-500 bg-purple-500/10' },
          { label: 'Analytics Users', val: counts.analytics_users, sub: 'analytics_users', icon: BarChart3, color: 'text-pink-500 bg-pink-500/10' },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className={`p-3.5 rounded-2xl border ${cardBg}`}>
              <div className="flex items-center justify-between gap-2">
                <span className={`text-[11px] font-bold truncate ${textMuted}`}>{kpi.label}</span>
                <div className={`p-1.5 rounded-xl shrink-0 ${kpi.color}`}>
                  <Icon className="w-3.5 h-3.5" />
                </div>
              </div>
              <p className={`text-xl font-black mt-1.5 ${textPrimary}`}>{kpi.val.toLocaleString()}</p>
              <p className={`text-[10px] font-medium truncate ${textMuted}`}>{kpi.sub}</p>
            </div>
          );
        })}
      </div>

      {/* Main Container */}
      <div className={`rounded-2xl border overflow-hidden ${cardBg}`}>
        {/* Collection Tabs */}
        <div
          className={`p-3 border-b flex items-center gap-1.5 overflow-x-auto scrollbar-none ${
            isDark ? 'border-zinc-800 bg-zinc-950/40' : 'border-slate-200 bg-slate-50/70'
          }`}
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap transition-all cursor-pointer border ${
                  active
                    ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-sm'
                    : isDark
                      ? 'bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-white hover:bg-zinc-800'
                      : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                    active
                      ? 'bg-slate-950/20 text-slate-950'
                      : isDark
                        ? 'bg-zinc-800 text-zinc-300'
                        : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search & Filters */}
        <div className="p-3 sm:p-4 border-b border-inherit grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 relative">
            <Search className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${textMuted}`} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, email, phone, role, store, location, UID..."
              className={`w-full pl-9 pr-8 py-2 rounded-xl border text-xs font-medium focus:outline-none focus:ring-2 focus:ring-amber-500/30 ${inputBg}`}
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="md:col-span-3">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className={`w-full py-2 px-3 rounded-xl border text-xs font-bold focus:outline-none ${inputBg}`}
            >
              <option value="all">All Roles</option>
              {USER_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
              <option value="Unassigned">Unassigned</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className={`w-full py-2 px-3 rounded-xl border text-xs font-bold focus:outline-none ${inputBg}`}
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="suspended">Suspended Only</option>
              <option value="tokens">Has Push Tokens</option>
            </select>
          </div>
        </div>

        {/* Bulk Selection Bar */}
        {selectedKeys.size > 0 && (
          <div
            className={`px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs ${
              isDark ? 'bg-amber-500/10 border-zinc-800' : 'bg-amber-50 border-amber-200'
            }`}
          >
            <span className={`font-extrabold ${textPrimary}`}>
              {selectedKeys.size} selected
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={openBulkDelete}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-rose-500 hover:bg-rose-600 text-white font-bold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Selected</span>
              </button>
              <button
                onClick={() => setSelectedKeys(new Set())}
                className={`px-3 py-1 rounded-lg font-bold cursor-pointer ${
                  isDark ? 'bg-zinc-800 text-zinc-300' : 'bg-white border border-slate-200 text-slate-700'
                }`}
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead
              className={`uppercase tracking-wider font-extrabold text-[10px] ${
                isDark
                  ? 'bg-zinc-900/90 text-zinc-400 border-b border-zinc-800'
                  : 'bg-slate-100 text-slate-600 border-b border-slate-200'
              }`}
            >
              <tr>
                <th className="p-3 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={
                      (activeTab === 'unified' ? paginatedUnified.length > 0 : paginatedDocs.length > 0) &&
                      (activeTab === 'unified'
                        ? paginatedUnified.every((u) => selectedKeys.has(u.key))
                        : paginatedDocs.every((d) => selectedKeys.has(d.docPath)))
                    }
                    onChange={(e) => {
                      const next = new Set(selectedKeys);
                      const pageKeys =
                        activeTab === 'unified'
                          ? paginatedUnified.map((u) => u.key)
                          : paginatedDocs.map((d) => d.docPath);
                      if (e.target.checked) pageKeys.forEach((k) => next.add(k));
                      else pageKeys.forEach((k) => next.delete(k));
                      setSelectedKeys(next);
                    }}
                    className="rounded border-zinc-600 text-amber-500 cursor-pointer"
                  />
                </th>
                <th className="p-3">User / Identity</th>
                <th className="p-3">Contact</th>
                <th className="p-3">Role &amp; Store</th>
                <th className="p-3">{activeTab === 'unified' ? 'Linked Collections' : 'Firestore Path'}</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? 'divide-zinc-800/60' : 'divide-slate-200/80'}`}>
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto text-amber-500 mb-2" />
                    <p className={textMuted}>Loading user records from Firestore...</p>
                  </td>
                </tr>
              ) : currentListLength === 0 ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center">
                    <Users className="w-8 h-8 mx-auto text-zinc-500 mb-2 opacity-50" />
                    <p className={`font-bold ${textPrimary}`}>No matching user records found</p>
                    <p className={`text-xs mt-1 ${textMuted}`}>Try clearing filters or add a new user record.</p>
                  </td>
                </tr>
              ) : activeTab === 'unified' ? (
                paginatedUnified.map((user) => {
                  const isSel = selectedKeys.has(user.key);
                  const roleCls = ROLE_BADGE_STYLES[user.role] || ROLE_BADGE_STYLES.DefaultUser;
                  return (
                    <tr
                      key={user.key}
                      className={`transition-colors ${
                        isSel
                          ? isDark
                            ? 'bg-amber-500/10'
                            : 'bg-amber-50'
                          : isDark
                            ? 'hover:bg-zinc-800/40'
                            : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="p-3 text-center">
                        <input
                          type="checkbox"
                          checked={isSel}
                          onChange={() => toggleSelectRow(user.key)}
                          className="rounded border-zinc-600 text-amber-500 cursor-pointer"
                        />
                      </td>
                      <td className="p-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {user.imgURL ? (
                            <img
                              src={user.imgURL}
                              alt={user.primaryName}
                              className="w-8 h-8 rounded-full object-cover border border-amber-500/30 shrink-0"
                            />
                          ) : (
                            <div
                              className={`w-8 h-8 rounded-full flex items-center justify-center font-black text-xs shrink-0 ${
                                isDark ? 'bg-zinc-800 text-amber-400' : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {user.primaryName.charAt(0).toUpperCase() || 'U'}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className={`font-extrabold truncate max-w-[180px] ${textPrimary}`}>
                              {user.primaryName}
                            </p>
                            {user.location && (
                              <p className={`text-[10px] truncate max-w-[180px] flex items-center gap-1 ${textMuted}`}>
                                <MapPin className="w-2.5 h-2.5 shrink-0" />
                                {user.location}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="p-3 space-y-1">
                        {user.email && (
                          <div className="flex items-center gap-1.5">
                            <Mail className="w-3 h-3 text-blue-500 shrink-0" />
                            <span className={`font-mono text-[11px] truncate max-w-[180px] ${textPrimary}`}>
                              {user.email}
                            </span>
                            <button
                              onClick={() => handleCopy(`em-${user.key}`, user.email)}
                              className="p-0.5 text-zinc-400 hover:text-amber-500 cursor-pointer"
                              title="Copy email"
                            >
                              {copiedId === `em-${user.key}` ? (
                                <Check className="w-3 h-3 text-emerald-500" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                        )}
                        {user.phone && (
                          <div className="flex items-center gap-1.5">
                            <Phone className="w-3 h-3 text-emerald-500 shrink-0" />
                            <span className={`font-mono text-[11px] font-bold ${textMuted}`}>
                              {user.formattedPhone || user.phone}
                            </span>
                            <button
                              onClick={() => handleCopy(`ph-${user.key}`, user.formattedPhone || user.phone)}
                              className="p-0.5 text-zinc-400 hover:text-amber-500 cursor-pointer"
                              title="Copy phone"
                            >
                              {copiedId === `ph-${user.key}` ? (
                                <Check className="w-3 h-3 text-emerald-500" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="p-3 space-y-1">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${roleCls}`}
                        >
                          {user.role}
                        </span>
                        {user.store && user.store !== 'No store' && (
                          <div className={`text-[10px] font-semibold flex items-center gap-1 ${textMuted}`}>
                            <Building2 className="w-2.5 h-2.5 text-amber-500 shrink-0" />
                            <span className="truncate max-w-[130px]">{user.store}</span>
                          </div>
                        )}
                        {user.role === 'Rider' && user.deliveryRange !== undefined && (
                          <div className="text-[10px] font-mono text-cyan-500 font-bold">
                            Range: {user.deliveryRange.toLocaleString()}
                          </div>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-1 max-w-[210px]">
                          {user.sources.map((src) => (
                            <span
                              key={src}
                              className={`px-1.5 py-0.5 rounded-md text-[9px] font-extrabold border ${SOURCE_BADGE_STYLES[src].cls}`}
                            >
                              {SOURCE_BADGE_STYLES[src].label}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="flex flex-col gap-1 items-start">
                          {user.disabled ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-500/15 text-rose-500">
                              <Ban className="w-2.5 h-2.5" /> Suspended
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/15 text-emerald-500">
                              <CheckCircle2 className="w-2.5 h-2.5" /> Active
                            </span>
                          )}
                          {user.hasPushTokens && (
                            <span className="inline-flex items-center gap-1 text-[9px] font-bold text-purple-400">
                              <Bell className="w-2.5 h-2.5" /> Push ready
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => {
                              setInspectingUser(user);
                              setExpandedDocPath(user.docs[0]?.docPath || null);
                            }}
                            title="Inspect & Manage All Linked Docs"
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                              isDark
                                ? 'hover:bg-zinc-800 text-zinc-300 hover:text-amber-400'
                                : 'hover:bg-slate-100 text-slate-600 hover:text-amber-600'
                            }`}
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => openEditUnified(user)}
                            title="Edit User"
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                              isDark
                                ? 'hover:bg-blue-500/20 text-zinc-300 hover:text-blue-400'
                                : 'hover:bg-blue-50 text-slate-600 hover:text-blue-600'
                            }`}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {user.isValidPhone && (
                            <button
                              onClick={() => {
                                setQuickSmsTarget({ name: user.primaryName, phone: user.formattedPhone });
                                setQuickSmsText(`Habari ${user.primaryName}, `);
                              }}
                              title="Send Direct SMS"
                              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                isDark
                                  ? 'hover:bg-emerald-500/20 text-zinc-300 hover:text-emerald-400'
                                  : 'hover:bg-emerald-50 text-slate-600 hover:text-emerald-600'
                              }`}
                            >
                              <Send className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() => openDeleteForUnified(user)}
                            title="Delete User Records"
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                              isDark
                                ? 'hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400'
                                : 'hover:bg-rose-50 text-slate-500 hover:text-rose-600'
                            }`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                paginatedDocs.map((d) => {
                  const isSel = selectedKeys.has(d.docPath);
                  const roleCls = ROLE_BADGE_STYLES[d.role] || ROLE_BADGE_STYLES.DefaultUser;
                  return (
                    <tr
                      key={d.docPath}
                      className={`transition-colors ${
                        isSel
                          ? isDark
                            ? 'bg-amber-500/10'
                            : 'bg-amber-50'
                          : isDark
                            ? 'hover:bg-zinc-800/40'
                            : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="p-3 text-center">
                        <input
                          type="checkbox"
                          checked={isSel}
                          onChange={() => toggleSelectRow(d.docPath)}
                          className="rounded border-zinc-600 text-amber-500 cursor-pointer"
                        />
                      </td>
                      <td className="p-3">
                        <p className={`font-extrabold truncate max-w-[180px] ${textPrimary}`}>{d.name}</p>
                        <p className={`text-[10px] font-mono truncate max-w-[180px] ${textMuted}`}>ID: {d.docId}</p>
                      </td>
                      <td className="p-3 space-y-0.5">
                        {d.email && <p className={`font-mono text-[11px] truncate max-w-[180px] ${textPrimary}`}>{d.email}</p>}
                        {d.phone && <p className={`font-mono text-[11px] ${textMuted}`}>{d.formattedPhone || d.phone}</p>}
                      </td>
                      <td className="p-3 space-y-1">
                        <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${roleCls}`}>
                          {d.role}
                        </span>
                        {d.store && d.store !== 'No store' && (
                          <p className={`text-[10px] truncate max-w-[130px] ${textMuted}`}>{d.store}</p>
                        )}
                      </td>
                      <td className="p-3">
                        <code className={`text-[10px] font-mono px-2 py-1 rounded-lg ${isDark ? 'bg-zinc-950 text-amber-400' : 'bg-slate-100 text-slate-700'}`}>
                          {d.docPath}
                        </code>
                      </td>
                      <td className="p-3">
                        {d.disabled ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-500/15 text-rose-500">
                            Suspended
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/15 text-emerald-500">
                            Active
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => openEditDoc(d)}
                            title="Edit Document"
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                              isDark
                                ? 'hover:bg-blue-500/20 text-zinc-300 hover:text-blue-400'
                                : 'hover:bg-blue-50 text-slate-600 hover:text-blue-600'
                            }`}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => openDeleteForDoc(d)}
                            title="Delete Document"
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                              isDark
                                ? 'hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400'
                                : 'hover:bg-rose-50 text-slate-500 hover:text-rose-600'
                            }`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <AdminPagination
          currentPage={currentPage}
          totalPages={totalPages}
          pageSize={pageSize}
          totalItems={currentListLength}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
        />
      </div>

      {/* Add / Edit User Modal */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            className={`w-full max-w-xl rounded-2xl border max-h-[90vh] flex flex-col overflow-hidden shadow-2xl ${
              isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
            }`}
          >
            <div className={`px-5 py-4 border-b flex items-center justify-between ${isDark ? 'border-zinc-800' : 'border-slate-200'}`}>
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-amber-500/15 text-amber-500">
                  {editingTarget.mode === 'create' ? <UserPlus className="w-5 h-5" /> : <Pencil className="w-5 h-5" />}
                </div>
                <div>
                  <h3 className={`text-base font-black ${textPrimary}`}>
                    {editingTarget.mode === 'create' ? 'Add New User / Staff Record' : 'Update User Details'}
                  </h3>
                  <p className={`text-xs ${textMuted}`}>
                    {editingTarget.mode === 'create'
                      ? 'Writes cleanly to selected Firestore collections'
                      : editingTarget.singleDoc
                        ? `Editing ${editingTarget.singleDoc.docPath}`
                        : `Linked across ${editingTarget.unified?.sources.join(', ')}`}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowFormModal(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className={`block font-bold mb-1 ${textPrimary}`}>Full Name *</label>
                  <input
                    type="text"
                    required
                    value={formState.name}
                    onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                    placeholder="e.g. Juma Hassan"
                    className={`w-full px-3 py-2 rounded-xl border font-medium ${inputBg}`}
                  />
                </div>
                <div>
                  <label className={`block font-bold mb-1 ${textPrimary}`}>Email</label>
                  <input
                    type="email"
                    value={formState.email}
                    onChange={(e) => setFormState({ ...formState, email: e.target.value })}
                    placeholder="user@tulete.net"
                    className={`w-full px-3 py-2 rounded-xl border font-medium ${inputBg}`}
                  />
                </div>
                <div>
                  <label className={`block font-bold mb-1 ${textPrimary}`}>Phone Number</label>
                  <input
                    type="text"
                    value={formState.phone}
                    onChange={(e) => setFormState({ ...formState, phone: e.target.value })}
                    placeholder="0757XXXXXX or 255757XXXXXX"
                    className={`w-full px-3 py-2 rounded-xl border font-mono ${inputBg}`}
                  />
                  {formState.phone.trim() && (
                    <p className={`text-[10px] mt-1 font-bold ${livePhoneValid ? 'text-emerald-500' : 'text-amber-500'}`}>
                      {livePhoneValid ? `✓ Valid TZ SMS format: ${liveFormattedPhone}` : 'Non-standard TZ number format'}
                    </p>
                  )}
                </div>
                <div>
                  <label className={`block font-bold mb-1 ${textPrimary}`}>Role</label>
                  <select
                    value={formState.role}
                    onChange={(e) => setFormState({ ...formState, role: e.target.value })}
                    className={`w-full px-3 py-2 rounded-xl border font-bold ${inputBg}`}
                  >
                    {USER_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={`block font-bold mb-1 ${textPrimary}`}>Store</label>
                  <input
                    list="admin-stores-datalist"
                    value={formState.store}
                    onChange={(e) => setFormState({ ...formState, store: e.target.value })}
                    placeholder="Tulete Dobi, all..."
                    className={`w-full px-3 py-2 rounded-xl border font-medium ${inputBg}`}
                  />
                  <datalist id="admin-stores-datalist">
                    {storesList.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className={`block font-bold mb-1 ${textPrimary}`}>Category</label>
                  <input
                    type="text"
                    value={formState.category}
                    onChange={(e) => setFormState({ ...formState, category: e.target.value })}
                    placeholder="Laundry, Food, Products..."
                    className={`w-full px-3 py-2 rounded-xl border font-medium ${inputBg}`}
                  />
                </div>
                <div>
                  <label className={`block font-bold mb-1 ${textPrimary}`}>
                    {formState.role === 'Seller' ? 'Branch' : 'Location / Station / Address'}
                  </label>
                  <input
                    list="admin-branches-datalist"
                    value={formState.location}
                    onChange={(e) => setFormState({ ...formState, location: e.target.value })}
                    placeholder={formState.role === 'Rider' ? 'lat, lng or station' : 'e.g. Makole / Dodoma'}
                    className={`w-full px-3 py-2 rounded-xl border font-medium ${inputBg}`}
                  />
                  <datalist id="admin-branches-datalist">
                    {branchesList.map((b) => (
                      <option key={b} value={b} />
                    ))}
                  </datalist>
                </div>

                {formState.role === 'Rider' ? (
                  <div>
                    <label className={`block font-bold mb-1 ${textPrimary}`}>Rider Delivery Range (TZS)</label>
                    <input
                      type="number"
                      value={formState.deliveryRange ?? ''}
                      onChange={(e) =>
                        setFormState({
                          ...formState,
                          deliveryRange: e.target.value ? Number(e.target.value) : undefined,
                        })
                      }
                      placeholder="e.g. 5000"
                      className={`w-full px-3 py-2 rounded-xl border font-mono ${inputBg}`}
                    />
                  </div>
                ) : (
                  <div>
                    <label className={`block font-bold mb-1 ${textPrimary}`}>Password Record (Optional)</label>
                    <input
                      type="text"
                      value={formState.password || ''}
                      onChange={(e) => setFormState({ ...formState, password: e.target.value })}
                      placeholder="Leave blank to keep unchanged"
                      className={`w-full px-3 py-2 rounded-xl border font-mono ${inputBg}`}
                    />
                  </div>
                )}
              </div>

              {/* Status toggle */}
              <label className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer ${isDark ? 'border-zinc-800 bg-zinc-950/60' : 'border-slate-200 bg-slate-50'}`}>
                <input
                  type="checkbox"
                  checked={Boolean(formState.disabled)}
                  onChange={(e) => setFormState({ ...formState, disabled: e.target.checked })}
                  className="rounded text-rose-500"
                />
                <div>
                  <p className={`font-bold ${textPrimary}`}>Mark account as Suspended / Disabled</p>
                  <p className={`text-[11px] ${textMuted}`}>Sets disabled: true on profile and role records</p>
                </div>
              </label>

              {/* Collection targets when creating */}
              {editingTarget.mode === 'create' && (
                <div className={`p-3.5 rounded-xl border space-y-2 ${isDark ? 'border-zinc-800 bg-zinc-950/50' : 'border-slate-200 bg-slate-50'}`}>
                  <p className={`font-extrabold text-[11px] uppercase tracking-wider ${textMuted}`}>
                    Target Firestore Collections
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { key: 'usersAndRoles', label: 'UsersandRoles (by email)' },
                      { key: 'usersDetails', label: 'users & users/details' },
                      { key: 'userCreds', label: 'userCreds (by phone)' },
                      { key: 'tokenIds', label: 'tokenidswithemails' },
                    ].map((t) => (
                      <label key={t.key} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={(createTargets as any)[t.key]}
                          onChange={(e) =>
                            setCreateTargets({ ...createTargets, [t.key]: e.target.checked })
                          }
                          className="rounded text-amber-500"
                        />
                        <span className={`font-semibold ${textPrimary}`}>{t.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Sync option when editing unified user */}
              {editingTarget.mode === 'edit' && editingTarget.unified && editingTarget.unified.docs.length > 1 && (
                <label className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer ${isDark ? 'border-amber-500/30 bg-amber-500/10' : 'border-amber-200 bg-amber-50'}`}>
                  <input
                    type="checkbox"
                    checked={syncLinkedOnEdit}
                    onChange={(e) => setSyncLinkedOnEdit(e.target.checked)}
                    className="rounded text-amber-500"
                  />
                  <div>
                    <p className={`font-bold ${textPrimary}`}>
                      Sync changes across all {editingTarget.unified.docs.length} linked documents
                    </p>
                    <p className={`text-[11px] ${textMuted}`}>
                      Keeps {editingTarget.unified.sources.join(', ')} consistent in one click
                    </p>
                  </div>
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  className={`px-4 py-2 rounded-xl font-bold border cursor-pointer ${
                    isDark ? 'border-zinc-700 text-zinc-300 hover:bg-zinc-800' : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingForm}
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black shadow-md cursor-pointer disabled:opacity-50"
                >
                  {isSavingForm
                    ? 'Saving...'
                    : editingTarget.mode === 'create'
                      ? 'Create User'
                      : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Inspect Unified User & Linked Docs Modal */}
      {inspectingUser && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            className={`w-full max-w-2xl rounded-2xl border max-h-[90vh] flex flex-col overflow-hidden shadow-2xl ${
              isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
            }`}
          >
            <div className={`px-5 py-4 border-b flex items-center justify-between ${isDark ? 'border-zinc-800' : 'border-slate-200'}`}>
              <div className="min-w-0">
                <h3 className={`text-base font-black truncate ${textPrimary}`}>{inspectingUser.primaryName}</h3>
                <p className={`text-xs truncate ${textMuted}`}>
                  {inspectingUser.email || inspectingUser.formattedPhone || inspectingUser.uid} •{' '}
                  <strong>{inspectingUser.docs.length}</strong> Firestore document
                  {inspectingUser.docs.length > 1 ? 's' : ''}
                </p>
              </div>
              <button
                onClick={() => setInspectingUser(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {/* Quick Action Pills */}
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => {
                    const u = inspectingUser;
                    setInspectingUser(null);
                    openEditUnified(u);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-500/15 text-blue-500 border border-blue-500/30 font-extrabold cursor-pointer hover:bg-blue-500/25"
                >
                  <Pencil className="w-3.5 h-3.5" /> Edit Profile &amp; Role
                </button>
                <button
                  disabled={isBusyAction}
                  onClick={() => handleToggleDisabled(inspectingUser)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-extrabold cursor-pointer ${
                    inspectingUser.disabled
                      ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                      : 'bg-rose-500/15 text-rose-500 border-rose-500/30'
                  }`}
                >
                  {inspectingUser.disabled ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Ban className="w-3.5 h-3.5" />}
                  {inspectingUser.disabled ? 'Activate Account' : 'Suspend Account'}
                </button>
                {inspectingUser.hasPushTokens && (
                  <button
                    disabled={isBusyAction}
                    onClick={() => handleClearTokens(inspectingUser)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-500/15 text-purple-400 border border-purple-500/30 font-extrabold cursor-pointer hover:bg-purple-500/25"
                  >
                    <BellOff className="w-3.5 h-3.5" /> Reset Push Tokens
                  </button>
                )}
                {inspectingUser.isValidPhone && (
                  <>
                    <a
                      href={`tel:+${inspectingUser.formattedPhone}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 font-extrabold"
                    >
                      <Phone className="w-3.5 h-3.5" /> Call
                    </a>
                    <a
                      href={`https://wa.me/${inspectingUser.formattedPhone}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-green-500/15 text-green-500 border border-green-500/30 font-extrabold"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <button
                      onClick={() => {
                        setQuickSmsTarget({ name: inspectingUser.primaryName, phone: inspectingUser.formattedPhone });
                        setQuickSmsText(`Habari ${inspectingUser.primaryName}, `);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 text-amber-500 border border-amber-500/30 font-extrabold cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" /> Quick SMS
                    </button>
                  </>
                )}
              </div>

              {/* Linked Firestore Documents Inspector */}
              <div className="space-y-2.5">
                <p className={`text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 ${textMuted}`}>
                  <Database className="w-3.5 h-3.5 text-amber-500" />
                  Linked Firestore Documents ({inspectingUser.docs.length})
                </p>

                {inspectingUser.docs.map((d) => {
                  const isOpen = expandedDocPath === d.docPath;
                  return (
                    <div
                      key={d.docPath}
                      className={`rounded-xl border overflow-hidden ${
                        isDark ? 'border-zinc-800 bg-zinc-950/60' : 'border-slate-200 bg-slate-50'
                      }`}
                    >
                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setExpandedDocPath(isOpen ? null : d.docPath)}
                          className="flex items-center gap-2 min-w-0 text-left flex-1 cursor-pointer"
                        >
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold border shrink-0 ${SOURCE_BADGE_STYLES[d.collectionKey].cls}`}>
                            {SOURCE_BADGE_STYLES[d.collectionKey].label}
                          </span>
                          <code className={`text-[11px] font-mono truncate ${textPrimary}`}>{d.docPath}</code>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => {
                              setInspectingUser(null);
                              openEditDoc(d);
                            }}
                            title="Edit this document only"
                            className="p-1 text-blue-500 hover:bg-blue-500/15 rounded cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => openDeleteForDoc(d)}
                            title="Delete this document"
                            className="p-1 text-rose-500 hover:bg-rose-500/15 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {isOpen && (
                        <div className={`px-3.5 pb-3.5 pt-2 border-t space-y-3 ${isDark ? 'border-zinc-800' : 'border-slate-200'}`}>
                          <pre
                            className={`text-[11px] font-mono p-3 rounded-xl overflow-x-auto max-h-56 ${
                              isDark ? 'bg-zinc-900 text-zinc-300' : 'bg-white border border-slate-200 text-slate-800'
                            }`}
                          >
                            {JSON.stringify(d.raw, null, 2)}
                          </pre>

                          {/* Inline custom field updater */}
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={rawFieldDraft.key}
                              onChange={(e) => setRawFieldDraft({ ...rawFieldDraft, key: e.target.value })}
                              placeholder="Field key (e.g. role, deliveryRange)"
                              className={`flex-1 min-w-[130px] px-2.5 py-1.5 rounded-lg border text-[11px] font-mono ${inputBg}`}
                            />
                            <input
                              type="text"
                              value={rawFieldDraft.value}
                              onChange={(e) => setRawFieldDraft({ ...rawFieldDraft, value: e.target.value })}
                              placeholder="New value"
                              className={`flex-1 min-w-[130px] px-2.5 py-1.5 rounded-lg border text-[11px] font-mono ${inputBg}`}
                            />
                            <button
                              type="button"
                              disabled={isBusyAction}
                              onClick={() => handleSaveRawField(d.docPath)}
                              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] cursor-pointer"
                            >
                              Set Field
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Safe Delete Confirmation Modal */}
      {deleteModal.open && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            className={`w-full max-w-md rounded-2xl border p-5 space-y-4 shadow-2xl ${
              isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-500/15 text-rose-500 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className={`text-base font-black ${textPrimary}`}>{deleteModal.title}</h3>
                <p className={`text-xs mt-1 ${textMuted}`}>
                  Choose which Firestore document(s) to permanently delete. This action cannot be undone.
                </p>
              </div>
            </div>

            <div className="max-h-56 overflow-y-auto space-y-1.5">
              {deleteModal.docs.map((d) => {
                const checked = deleteModal.selectedPaths.has(d.docPath);
                return (
                  <label
                    key={d.docPath}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer ${
                      checked
                        ? isDark
                          ? 'border-rose-500/40 bg-rose-500/10'
                          : 'border-rose-300 bg-rose-50'
                        : isDark
                          ? 'border-zinc-800 bg-zinc-950/40'
                          : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        const next = new Set(deleteModal.selectedPaths);
                        if (e.target.checked) next.add(d.docPath);
                        else next.delete(d.docPath);
                        setDeleteModal({ ...deleteModal, selectedPaths: next });
                      }}
                      className="rounded text-rose-500"
                    />
                    <span className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold border ${SOURCE_BADGE_STYLES[d.collectionKey].cls}`}>
                      {SOURCE_BADGE_STYLES[d.collectionKey].label}
                    </span>
                    <code className={`text-[11px] font-mono truncate ${textPrimary}`}>{d.docPath}</code>
                  </label>
                );
              })}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setDeleteModal({ open: false, title: '', docs: [], selectedPaths: new Set() })}
                className={`px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                  isDark ? 'border-zinc-700 text-zinc-300' : 'border-slate-300 text-slate-700'
                }`}
              >
                Cancel
              </button>
              <button
                disabled={isDeleting || deleteModal.selectedPaths.size === 0}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-black cursor-pointer disabled:opacity-50"
              >
                {isDeleting ? 'Deleting...' : `Delete (${deleteModal.selectedPaths.size})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Direct SMS Modal */}
      {quickSmsTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            className={`w-full max-w-md rounded-2xl border p-5 space-y-4 shadow-2xl ${
              isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className={`text-base font-black ${textPrimary}`}>Send Quick SMS</h3>
                <p className={`text-xs ${textMuted}`}>
                  To: <strong>{quickSmsTarget.name}</strong> ({quickSmsTarget.phone})
                </p>
              </div>
              <button onClick={() => setQuickSmsTarget(null)} className="text-zinc-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <textarea
              rows={4}
              value={quickSmsText}
              onChange={(e) => setQuickSmsText(e.target.value)}
              placeholder="Write your SMS message..."
              className={`w-full p-3 rounded-xl border text-xs ${inputBg}`}
            />

            <div className="flex justify-end gap-2">
              <button
                onClick={() => setQuickSmsTarget(null)}
                className={`px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                  isDark ? 'border-zinc-700 text-zinc-300' : 'border-slate-300 text-slate-700'
                }`}
              >
                Cancel
              </button>
              <button
                disabled={isSendingQuickSms || !quickSmsText.trim()}
                onClick={handleSendQuickSms}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                {isSendingQuickSms ? 'Sending...' : 'Send SMS'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
