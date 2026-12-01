"use client";

import { Suspense } from "react";
import WhatsAppInbox from "@/features/whatsapp/components/WhatsAppInbox";
import { useRequireSuperAdmin } from "@/features/auth/hooks/useRequireSuperAdmin";

function WhatsAppInboxPageInner() {
  // Superadmin-only: anyone else is redirected to /dashboard. The backend
  // enforces the same rule on every request.
  const { isAllowed } = useRequireSuperAdmin();

  if (!isAllowed) return null;

  return <WhatsAppInbox />;
}

export default function WhatsAppInboxPage() {
  return (
    <Suspense fallback={null}>
      <WhatsAppInboxPageInner />
    </Suspense>
  );
}
