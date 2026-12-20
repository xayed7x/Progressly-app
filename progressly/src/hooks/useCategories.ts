import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { Category } from "@/lib/types";

export function useCategories() {
  return useSWR<Category[]>("/api/categories", fetcher);
}
