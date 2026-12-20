import { Skeleton } from '@/components/ui/skeleton';

/** Home skeleton: same blocks and heights as the loaded screen, so nothing shifts. */
export function DashboardLoading() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-8 pt-6" aria-busy="true" aria-label="Loading your day">
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-8">
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div className="space-y-2">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-11 w-44" />
            </div>
            <Skeleton className="h-24 w-24 rounded-full" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-11 w-36" />
            <Skeleton className="h-11 w-40" />
          </div>
          <Skeleton className="h-[236px] w-full rounded-3xl" />
          <div className="space-y-3">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        </div>
        <div className="mt-6 lg:mt-0">
          <Skeleton className="h-[360px] w-full rounded-3xl" />
        </div>
      </div>
    </div>
  );
}
