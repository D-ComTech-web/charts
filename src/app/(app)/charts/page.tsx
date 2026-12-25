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
          <Skeleton className="h-9 w-56 rounded-full" />
          <Skeleton className="h-[calc(100vh-210px)] min-h-[420px] w-full rounded-[18px]" />
        </div>
      }
    >
      <ChartPageClient />
    </Suspense>
  );
}
