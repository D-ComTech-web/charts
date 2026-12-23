import { Suspense } from "react";
import { AlertsClient } from "@/components/alerts-client";
import { Skeleton } from "@/components/ui";

export const metadata = {
  title: "Alerts",
};

export default function AlertsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-9 w-48" />
          <Skeleton className="h-20 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      }
    >
      <AlertsClient />
    </Suspense>
  );
}
