"use client";

import WhatsAppSettings from "@/features/whatsapp/components/WhatsAppSettings";
import { useRequireSuperAdmin } from "@/features/auth/hooks/useRequireSuperAdmin";

export default function WhatsAppSettingsPage() {
  // Superadmin-only: anyone else is redirected to /dashboard. The backend
  // enforces the same rule on every request.
  const { isAllowed } = useRequireSuperAdmin();

  if (!isAllowed) return null;

  return <WhatsAppSettings />;
}
