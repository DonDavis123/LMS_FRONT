"use client";

import { useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { BellOff, CalendarClock, Check, ChevronDown, ChevronUp, GripVertical, Lock, Palette, Pencil, Trash2, X } from "lucide-react";
import Switch from "@/shared/components/Switch";
import Spinner from "@/shared/components/Spinner";
import OptionColorPicker from "@/features/picklists/components/OptionColorPicker";
import { getOptionColorStyle } from "@/shared/utils/optionColors";
import type { PicklistOption } from "@/features/picklists/types/picklist.types";

interface PicklistOptionRowProps {
  option: PicklistOption;
  /** A save for this row is in flight. */
  isBusy: boolean;
  /** Another reorder is being saved, so moving is paused. */
  isReorderLocked: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  maxLength: number;
  /** The colour shown for this option: the admin's choice, or the built-in default. */
  color: string;
  /** Singular / plural noun of the records using the option (lead, contact, account). */
  recordSingular?: string;
  recordPlural?: string;
  isDragging: boolean;
  isDropTarget: boolean;
  /** Resolves to an error message, or `null` once the rename was saved. */
  onRename: (option: PicklistOption, value: string) => Promise<string | null>;
  /** Only passed for Lead Status: shows the "Stops alerts" switch. */
  onToggleStopsAlerts?: (option: PicklistOption) => void;
  /** Only passed for Lead Status: shows the "Due date" switch. */
  onToggleRequiresDueDate?: (option: PicklistOption) => void;
  onToggleActive: (option: PicklistOption) => void;
  onColorChange: (option: PicklistOption, color: string) => void;
  onDelete: (option: PicklistOption) => void;
  onMove: (option: PicklistOption, direction: -1 | 1) => void;
  onDragStart: (option: PicklistOption) => void;
  onDragOver: (option: PicklistOption) => void;
  onDrop: (option: PicklistOption) => void;
  onDragEnd: () => void;
}

const iconBase =
  "grid h-8 w-8 shrink-0 place-items-center rounded-md text-ink-soft outline-none transition focus-visible:ring-2 focus-visible:ring-slate disabled:cursor-not-allowed disabled:opacity-35";
const iconButton = `${iconBase} enabled:hover:bg-paper enabled:hover:text-fg`;
const iconButtonDanger = `${iconBase} enabled:hover:bg-danger-soft enabled:hover:text-danger`;

function usageLabel(count: number, singular: string, plural: string): string {
  if (count === 0) return "Not used";
  return `${count} ${count === 1 ? singular : plural}`;
}

export default function PicklistOptionRow({
  option,
  isBusy,
  isReorderLocked,
  canMoveUp,
  canMoveDown,
  maxLength,
  color,
  recordSingular = "lead",
  recordPlural = "leads",
  isDragging,
  isDropTarget,
  onRename,
  onToggleStopsAlerts,
  onToggleRequiresDueDate,
  onToggleActive,
  onColorChange,
  onDelete,
  onMove,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: PicklistOptionRowProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(option.value);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isPickingColor, setIsPickingColor] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const usage = option.usage_count;
  const locked = option.is_system;
  const canDrag = !locked && !isEditing && !isBusy && !isReorderLocked;
  const colorStyle = getOptionColorStyle(color);

  useEffect(() => {
    if (isEditing) inputRef.current?.select();
  }, [isEditing]);

  function startEditing() {
    setIsPickingColor(false);
    setDraft(option.value);
    setError(null);
    setIsEditing(true);
  }

  function cancelEditing() {
    setIsEditing(false);
    setError(null);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (isSaving) return;

    const next = draft.split(/\s+/).filter(Boolean).join(" ");
    if (next === option.value) {
      cancelEditing();
      return;
    }
    if (!next) {
      setError("Enter a name for this option.");
      return;
    }

    setIsSaving(true);
    const message = await onRename(option, next);
    setIsSaving(false);
    if (message) {
      setError(message);
      return;
    }
    setIsEditing(false);
    setError(null);
  }

  function handleDragStart(event: DragEvent<HTMLLIElement>) {
    if (!canDrag) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.effectAllowed = "move";
    // Firefox only starts a drag when some data is set.
    event.dataTransfer.setData("text/plain", option.id);
    onDragStart(option);
  }

  function handleDragOver(event: DragEvent<HTMLLIElement>) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    onDragOver(option);
  }

  function handleDrop(event: DragEvent<HTMLLIElement>) {
    event.preventDefault();
    onDrop(option);
  }

  return (
    <li
      draggable={canDrag}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      onDragEnd={onDragEnd}
      className={`group border-b border-line px-3 py-2 last:border-0 sm:px-4 ${
        isDragging ? "opacity-40" : ""
      } ${isDropTarget ? "shadow-[inset_0_2px_0_var(--color-amber)]" : ""} ${
        !option.is_active ? "bg-paper/60" : ""
      }`}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {/* Drag handle / lock */}
        <span
          aria-hidden="true"
          className={`grid h-8 w-6 shrink-0 place-items-center ${
            locked
              ? "text-ink-soft"
              : canDrag
                ? "cursor-grab text-ink-soft active:cursor-grabbing"
                : "text-ink-soft/40"
          }`}
        >
          {locked ? <Lock size={14} /> : <GripVertical size={16} />}
        </span>

        {/* Name / rename form */}
        <div className="min-w-0 flex-1 basis-40">
          {isEditing ? (
            <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
              <input
                ref={inputRef}
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value);
                  if (error) setError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    cancelEditing();
                  }
                }}
                maxLength={maxLength}
                aria-label={`Rename ${option.value}`}
                aria-invalid={error ? true : undefined}
                disabled={isSaving}
                className={`min-w-0 flex-1 rounded-md border bg-surface px-2.5 py-1.5 text-base text-fg outline-none transition focus:border-slate focus:ring-2 focus:ring-slate-light disabled:opacity-60 sm:text-sm ${
                  error ? "border-danger" : "border-line"
                }`}
              />
              <button
                type="submit"
                disabled={isSaving}
                aria-label="Save name"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-ink text-white outline-none transition hover:bg-ink-2 focus-visible:ring-2 focus-visible:ring-slate disabled:opacity-60"
              >
                {isSaving ? <Spinner size="sm" className="border-white/30 border-t-white" /> : <Check size={15} />}
              </button>
              <button
                type="button"
                onClick={cancelEditing}
                disabled={isSaving}
                aria-label="Cancel rename"
                className={iconButton}
              >
                <X size={15} />
              </button>
            </form>
          ) : (
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <span
                className={`min-w-0 truncate text-sm font-medium ${
                  !option.is_active
                    ? "text-ink-soft line-through decoration-ink-soft/40"
                    : colorStyle
                      ? `rounded-full px-2.5 py-0.5 ${colorStyle.pill}`
                      : "text-fg"
                }`}
                title={option.value}
              >
                {option.value}
              </span>
              {locked && (
                <span className="rounded-full border border-line bg-paper px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-soft">
                  Built-in
                </span>
              )}
              {onToggleStopsAlerts && option.stops_inactivity_alerts && (
                <span className="inline-flex items-center gap-1 rounded-full border border-line bg-paper px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-soft">
                  <BellOff size={10} aria-hidden="true" />
                  Alerts off
                </span>
              )}
              {onToggleRequiresDueDate && option.requires_due_date && (
                <span className="inline-flex animate-pop-in items-center gap-1 rounded-full bg-amber/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-dark">
                  <CalendarClock size={10} aria-hidden="true" />
                  Due date required
                </span>
              )}
              {!option.is_active && (
                <span className="rounded-full bg-amber/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-dark">
                  Hidden
                </span>
              )}
              {usage !== null && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    usage > 0 ? "bg-slate-light text-slate" : "text-ink-soft"
                  }`}
                >
                  {usageLabel(usage, recordSingular, recordPlural)}
                </span>
              )}
            </div>
          )}

          {isEditing && error && (
            <p role="alert" className="mt-1 text-xs text-danger">
              {error}
            </p>
          )}
          {isEditing && !error && usage !== null && usage > 0 && (
            <p className="mt-1 text-xs text-ink-soft">
              {usage} {usage === 1 ? `${recordSingular} uses` : `${recordPlural} use`} this option and will be updated to the new name.
            </p>
          )}
        </div>

        {/* Actions */}
        {!locked && !isEditing && (
          <div className="ml-auto flex shrink-0 items-center gap-0.5">
            {/* Arrows are the touch-friendly (and keyboard) way to reorder — drag & drop doesn't work on phones. */}
            <div className="flex items-center">
              <button
                type="button"
                onClick={() => onMove(option, -1)}
                disabled={!canMoveUp || isReorderLocked || isBusy}
                aria-label={`Move ${option.value} up`}
                className={iconButton}
              >
                <ChevronUp size={16} />
              </button>
              <button
                type="button"
                onClick={() => onMove(option, 1)}
                disabled={!canMoveDown || isReorderLocked || isBusy}
                aria-label={`Move ${option.value} down`}
                className={iconButton}
              >
                <ChevronDown size={16} />
              </button>
            </div>

            {onToggleStopsAlerts && (
              <span
                className="mr-1 flex items-center gap-1 text-xs font-medium text-ink-soft"
                title="Leads with this status never trigger follow-up alerts"
              >
                <BellOff size={14} aria-hidden="true" />
                <span className="hidden sm:inline">Stops alerts</span>
                <Switch
                  checked={option.stops_inactivity_alerts}
                  onChange={() => onToggleStopsAlerts(option)}
                  loading={isBusy}
                  ariaLabel={`${option.stops_inactivity_alerts ? "Allow" : "Stop"} follow-up alerts for ${option.value}`}
                />
              </span>
            )}

            {onToggleRequiresDueDate && (
              <span
                className="mr-1 flex items-center gap-1 text-xs font-medium text-ink-soft"
                title="Leads can only move to this status with a next due date"
              >
                <CalendarClock size={14} aria-hidden="true" />
                <span className="hidden sm:inline">Due date</span>
                <Switch
                  checked={option.requires_due_date}
                  onChange={() => onToggleRequiresDueDate(option)}
                  loading={isBusy}
                  ariaLabel={`${option.requires_due_date ? "Don't require" : "Require"} a next due date for ${option.value}`}
                />
              </span>
            )}

            <Switch
              checked={option.is_active}
              onChange={() => onToggleActive(option)}
              loading={isBusy}
              ariaLabel={`${option.is_active ? "Hide" : "Show"} ${option.value}`}
            />

            <button
              type="button"
              onClick={() => setIsPickingColor((open) => !open)}
              disabled={isBusy}
              aria-label={`Change colour of ${option.value}`}
              aria-expanded={isPickingColor}
              title="Colour"
              className={`${iconButton} ${isPickingColor ? "bg-paper text-fg" : ""}`}
            >
              {colorStyle ? (
                <span className={`h-3.5 w-3.5 rounded-full ${colorStyle.dot}`} />
              ) : (
                <Palette size={15} />
              )}
            </button>
            <button
              type="button"
              onClick={startEditing}
              disabled={isBusy}
              aria-label={`Rename ${option.value}`}
              className={iconButton}
            >
              <Pencil size={15} />
            </button>
            <button
              type="button"
              onClick={() => onDelete(option)}
              disabled={isBusy}
              aria-label={`Delete ${option.value}`}
              className={iconButtonDanger}
            >
              <Trash2 size={15} />
            </button>
          </div>
        )}
      </div>

      {isPickingColor && !locked && !isEditing && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-paper/70 px-3 py-2.5 sm:ml-8">
          <span className="text-xs font-medium text-ink-soft">Colour</span>
          <OptionColorPicker
            value={color}
            disabled={isBusy}
            ariaLabel={`Colour of ${option.value}`}
            onChange={(next) => onColorChange(option, next)}
          />
        </div>
      )}
    </li>
  );
}
