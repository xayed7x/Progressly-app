import { Skeleton } from "@/components/ui/skeleton";

/** Route-transition fallback: skeleton blocks, never a full-screen spinner. */
export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-2xl space-y-5 px-4 pb-8 pt-8" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-9 w-48" />
      <Skeleton className="h-28 w-full rounded-3xl" />
      <Skeleton className="h-40 w-full rounded-3xl" />
      <Skeleton className="h-24 w-full rounded-3xl" />
    </div>
  );
}
