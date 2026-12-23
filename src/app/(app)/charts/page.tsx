import { Suspense } from "react";
import { ChartPageClient } from "@/components/chart/ChartPageClient";
import { Skeleton } from "@/components/ui";

export const metadata = {
  title: "Chart Terminal",
};

export default function ChartsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-3">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-[calc(100vh-280px)] min-h-[520px] w-full rounded-xl" />
        </div>
      }
    >
      <ChartPageClient />
    </Suspense>
  );
}
