import React, { useState, useEffect } from 'react';
import { Tag, Check, Pencil, Home, Briefcase, Building2, X } from 'lucide-react';
import { SavedLocation } from '../store/useLocationStore';

interface AddressLabelPromptProps {
  location: SavedLocation;
  onSaveLabel: (label: string) => void;
  /** Optional callback to expose live draft text so parent form submit can auto-save it */
  onDraftChange?: (draft: string) => void;
  compact?: boolean;
}

const QUICK_LABELS = [
  { label: 'Home', icon: Home },
  { label: 'Office', icon: Briefcase },
  { label: 'Hostel', icon: Building2 },
];

export const AddressLabelPrompt: React.FC<AddressLabelPromptProps> = ({
  location,
  onSaveLabel,
  onDraftChange,
  compact = false,
}) => {
  const existingLabel = location.specificInstructions?.trim() || '';
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(existingLabel);
  const [justSaved, setJustSaved] = useState(false);

  // Keep draft synced when the user switches to a different saved address
  useEffect(() => {
    const next = location.specificInstructions?.trim() || '';
    setDraft(next);
    setIsEditing(false);
    onDraftChange?.(next);
  }, [location.id, location.address, location.specificInstructions]);

  const commitLabel = (value: string) => {
    const trimmed = value.trim();
    onSaveLabel(trimmed);
    setDraft(trimmed);
    onDraftChange?.(trimmed);
    setIsEditing(false);
    if (trimmed) {
      setJustSaved(true);
      window.setTimeout(() => setJustSaved(false), 1800);
    }
  };

  // Named state (unless actively editing): quiet, neat pill
  if (existingLabel && !isEditing) {
    return (
      <div className="flex items-center gap-2 flex-wrap">
        <span
          className="notranslate inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20"
          translate="no"
        >
          <Tag className="w-3 h-3 shrink-0" />
          <span className="truncate max-w-[220px]">{existingLabel}</span>
        </span>
        {justSaved ? (
          <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-0.5">
            <Check className="w-3 h-3" /> Saved for reuse
          </span>
        ) : (
          <button
            type="button"
            onClick={() => {
              setDraft(existingLabel);
              setIsEditing(true);
            }}
            className="text-[10px] font-semibold text-muted-foreground hover:text-primary inline-flex items-center gap-1 transition-colors cursor-pointer"
          >
            <Pencil className="w-2.5 h-2.5" />
            Rename
          </button>
        )}
      </div>
    );
  }

  // Unnamed (or editing) state: ultra-light, optional 1-tap chips + quick inline input
  return (
    <div
      className={`${
        compact ? 'mt-2 pt-2' : 'mt-3 pt-2.5'
      } border-t border-border/50 space-y-2`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-[11px] text-muted-foreground font-medium flex items-center gap-1.5">
          <Tag className="w-3 h-3 text-primary/80 shrink-0" />
          <span>
            {isEditing
              ? 'Update spot name for easy reuse:'
              : 'Name this spot for faster reorders (optional):'}
          </span>
        </span>
        <div className="flex items-center gap-1">
          {QUICK_LABELS.map(({ label, icon: Icon }) => (
            <button
              key={label}
              type="button"
              onClick={() => commitLabel(label)}
              className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-muted/90 dark:bg-zinc-800 text-foreground dark:text-zinc-100 border border-border dark:border-zinc-700 hover:bg-primary dark:hover:bg-primary hover:text-white dark:hover:text-white hover:border-primary dark:hover:border-primary transition-all cursor-pointer active:scale-95"
            >
              <Icon className="w-2.5 h-2.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            onDraftChange?.(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (draft.trim()) commitLabel(draft);
            } else if (e.key === 'Escape' && isEditing) {
              setDraft(existingLabel);
              setIsEditing(false);
            }
          }}
          placeholder="e.g. Home, near NSSF office, Gate B..."
          className="flex-1 min-w-0 h-8 px-2.5 rounded-lg text-xs bg-background border border-border focus:outline-none focus:ring-1 focus:ring-primary/60 focus:border-primary/60 text-foreground placeholder:text-muted-foreground/70 transition-all"
        />
        {draft.trim() && draft.trim() !== existingLabel && (
          <button
            type="button"
            onClick={() => commitLabel(draft)}
            className="h-8 px-2.5 rounded-lg bg-primary text-primary-foreground text-[11px] font-bold inline-flex items-center gap-1 hover:bg-primary/90 transition-all shrink-0 cursor-pointer active:scale-95"
          >
            <Check className="w-3 h-3" />
            Save
          </button>
        )}
        {isEditing && (
          <button
            type="button"
            onClick={() => {
              setDraft(existingLabel);
              onDraftChange?.(existingLabel);
              setIsEditing(false);
            }}
            title="Cancel"
            className="h-8 w-8 rounded-lg bg-muted hover:bg-muted/80 text-muted-foreground inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};
