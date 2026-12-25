import { Sparkles } from "lucide-react";

export function SectionHeading({
  eyebrow,
  title,
  accent,
  description,
  align = "center",
}: {
  eyebrow: string;
  title: string;
  accent: string;
  description?: string;
  align?: "center" | "left";
}) {
  const centered = align === "center";
  return (
    <div className={centered ? "mx-auto max-w-[760px] text-center" : "max-w-[560px]"}>
      <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
        <Sparkles size={11} className="text-info" aria-hidden="true" />
        {eyebrow}
      </span>
      <h2 className="mt-5 text-balance text-[32px] font-medium leading-[1.08] tracking-[-0.03em] text-ink sm:text-[40px] lg:text-[46px]">
        {title} <span className="block text-info">{accent}</span>
      </h2>
      {description ? (
        <p className={centered ? "mx-auto mt-4 max-w-[600px] text-pretty text-[15px] leading-[1.65] text-muted" : "mt-4 text-pretty text-[15px] leading-[1.65] text-muted"}>
          {description}
        </p>
      ) : null}
    </div>
  );
}
