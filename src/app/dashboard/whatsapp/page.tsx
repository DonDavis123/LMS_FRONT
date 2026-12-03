"use client";

import { Suspense } from "react";
import WhatsAppInbox from "@/features/whatsapp/components/WhatsAppInbox";
import { useRequireAdmin } from "@/features/auth/hooks/useRequireAdmin";

function WhatsAppInboxPageInner() {
  // Admin and superadmin only: anyone else is redirected to /dashboard. The backend
  // enforces the same rule on every request.
  const { isAllowed } = useRequireAdmin();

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
