"use client";

import WhatsAppSettings from "@/features/whatsapp/components/WhatsAppSettings";
import { useRequireAdmin } from "@/features/auth/hooks/useRequireAdmin";

export default function WhatsAppSettingsPage() {
  // Admin and superadmin only: anyone else is redirected to /dashboard. The backend
  // enforces the same rule on every request.
  const { isAllowed } = useRequireAdmin();

  if (!isAllowed) return null;

  return <WhatsAppSettings />;
}
