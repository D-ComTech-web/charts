import { Suspense } from "react";
import { AssistantClient } from "@/components/assistant-client";
import { Skeleton } from "@/components/ui";

export const metadata = {
  title: "AI Assistant",
};

export default function AssistantPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-9 w-64" />
          <Skeleton className="h-16 w-full rounded-2xl" />
          <div className="grid gap-4 xl:grid-cols-[280px_minmax(0,1fr)]">
            <Skeleton className="h-[420px] rounded-2xl" />
            <Skeleton className="h-[520px] rounded-2xl" />
          </div>
        </div>
      }
    >
      <AssistantClient />
    </Suspense>
  );
}
