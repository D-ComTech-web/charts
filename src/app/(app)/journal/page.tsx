import { Suspense } from "react";
import JournalPage from "@/components/journal-client";
import { Skeleton } from "@/components/ui";

export const metadata = {
  title: "Trade Journal",
};

export default function JournalRoute() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-9 w-56" />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-[108px] rounded-2xl" />
            ))}
          </div>
          <Skeleton className="h-[420px] w-full rounded-2xl" />
        </div>
      }
    >
      <JournalPage />
    </Suspense>
  );
}
