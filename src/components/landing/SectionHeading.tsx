export function SectionHeading({
  title,
  accent,
  description,
  align = "center",
  size = "md",
}: {
  title: string;
  accent?: string;
  description?: string;
  align?: "center" | "left";
  size?: "md" | "lg";
}) {
  const centered = align === "center";
  return (
    <div className={centered ? "mx-auto max-w-[920px] text-center" : "max-w-[600px]"}>
      <h2
        className={
          size === "lg"
            ? "text-balance text-[40px] font-semibold leading-[0.95] tracking-[-0.045em] text-ink sm:text-[58px] lg:text-[72px]"
            : "text-balance text-[36px] font-semibold leading-[0.97] tracking-[-0.045em] text-ink sm:text-[48px] lg:text-[60px]"
        }
      >
        {title}
        {accent ? <span className="block text-info">{accent}</span> : null}
      </h2>
      {description ? (
        <p
          className={`mt-5 text-pretty text-[15px] leading-[1.65] text-muted sm:text-[16px] ${
            centered ? "mx-auto max-w-[580px]" : "max-w-[520px]"
          }`}
        >
          {description}
        </p>
      ) : null}
    </div>
  );
}
