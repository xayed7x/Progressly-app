"use server";

import { revalidatePath } from "next/cache";
import { action } from "@/server/route";
import { createCategory as createCategoryRecord } from "@/server/categories";

// --- Action to CREATE a new category (returns the existing one if the name is taken) ---
export async function createCategory(formData: FormData) {
  const name = formData.get("name");
  const color = formData.get("color");
  if (!name) return { success: false as const, error: "Category name is required." };

  const result = await action((ctx) =>
    createCategoryRecord(ctx, { name: String(name), color: color ? String(color) : undefined })
  );
  if (result.success) revalidatePath("/dashboard");
  return result;
}
