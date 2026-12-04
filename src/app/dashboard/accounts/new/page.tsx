"use client";

import { formCardClass } from "@/shared/components/FormLayout";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { authService } from "@/features/auth/services/authService";
import { isRelationshipManager } from "@/features/auth/types/auth.types";
import AccountForm from "@/features/accounts/components/AccountForm";
import { AccountService } from "@/features/accounts/services/AccountService";
import type { CreateAccountPayload } from "@/features/accounts/types/account.types";

export default function NewAccountPage() {
  const router = useRouter();

  // A Relationship Manager can view companies but not create them.
  useEffect(() => {
    if (isRelationshipManager(authService.getSessionUser())) router.replace("/dashboard/accounts");
  }, [router]);

  async function handleSubmit(payload: CreateAccountPayload) {
    const account = await AccountService.createAccount(payload);
    router.push(`/dashboard/accounts?created=${account.id}`);
  }

  return (
    <div className={formCardClass}>
      <AccountForm mode="create" onSubmit={handleSubmit} onCancel={() => router.back()} />
    </div>
  );
}
