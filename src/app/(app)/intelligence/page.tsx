import { Suspense } from "react";
import { IntelligenceClient } from "@/components/intelligence-client";
import { Skeleton } from "@/components/ui";

export const metadata = {
  title: "Intelligence",
};

export default function IntelligencePage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-9 w-64" />
          <Skeleton className="h-16 w-full rounded-2xl" />
          <Skeleton className="h-[420px] w-full rounded-2xl" />
        </div>
      }
    >
      <IntelligenceClient />
    </Suspense>
  );
}
