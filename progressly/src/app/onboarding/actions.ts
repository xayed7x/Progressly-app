"use server";

import { getContext } from "@/server/context";
import { hasCompletedOnboarding } from "@/server/user";

/** True once the user has saved at least one goal. */
export async function checkOnboardingStatus(): Promise<boolean> {
  try {
    const ctx = await getContext();
    if (!ctx) return false;
    return await hasCompletedOnboarding(ctx);
  } catch {
    // Safer to send the user through onboarding than to skip it.
    return false;
  }
}
