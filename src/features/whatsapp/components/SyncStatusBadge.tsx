import type { WhatsAppLastSyncStatus } from "@/features/whatsapp/types/whatsapp.types";

const TONES: Record<string, { label: string; className: string }> = {
  SUCCESS: { label: "Success", className: "bg-success-soft text-success" },
  PARTIAL: { label: "Partial", className: "bg-amber/20 text-amber-dark" },
  FAILED: { label: "Failed", className: "bg-danger-soft text-danger" },
  PREVIEW: { label: "Preview", className: "bg-slate-light text-slate" },
};

export default function SyncStatusBadge({ status }: { status: WhatsAppLastSyncStatus }) {
  const tone = status ? TONES[status] : undefined;
  const label = tone?.label ?? "Never synced";
  const className = tone?.className ?? "bg-paper text-ink-soft";
  return (
    <span className={`inline-block shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${className}`}>{label}</span>
  );
}
