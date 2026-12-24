import { z } from "zod";
import { INDICATOR_DEFS, type IndicatorType } from "@/lib/indicators";
import { normalizeChartIndicator, type ChartIndicator } from "@/lib/chart/indicator-model";

const INDICATOR_TYPES = INDICATOR_DEFS.map((d) => d.type) as [IndicatorType, ...IndicatorType[]];
const IDENTIFIER_RE = /^[A-Za-z_][A-Za-z0-9_]{0,39}$/;

export const IndicatorTypeSchema = z.enum(INDICATOR_TYPES);

export const IndicatorStyleSchema = z.object({
  colors: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
  lineWidth: z.number().int().min(1).max(4).optional(),
  lineStyle: z.enum(["solid", "dashed", "dotted"]).optional(),
  opacity: z.number().min(0.1).max(1).optional(),
  plots: z.record(z.string().regex(IDENTIFIER_RE), z.boolean()).optional(),
  pane: z.enum(["auto", "main", "own"]).optional(),
});

export const ChartIndicatorSchema = z.object({
  id: z.string().trim().min(1).max(120),
  type: IndicatorTypeSchema,
  params: z.record(z.string().regex(IDENTIFIER_RE), z.number().finite()).default({}),
  visible: z.boolean().default(true),
  style: IndicatorStyleSchema.optional(),
  scriptId: z.string().trim().min(1).max(120).optional(),
});

export const IndicatorPresetDataSchema = z.array(ChartIndicatorSchema).max(40);

/** Validate untrusted preset data (from Supabase) with Zod, then normalise each indicator. */
export function sanitizePresetIndicators(data: unknown): ChartIndicator[] {
  const parsed = IndicatorPresetDataSchema.safeParse(data);
  if (!parsed.success) return [];
  return parsed.data
    .map((item, index) => normalizeChartIndicator(item, index))
    .filter((item): item is ChartIndicator => item !== null);
}

/** Validate and serialise indicator instances before writing them to the `indicator_presets` table. */
export function presetIndicatorsToRow(indicators: ChartIndicator[]): unknown {
  const parsed = IndicatorPresetDataSchema.safeParse(indicators);
  if (!parsed.success) {
    throw new Error(`Invalid indicator preset data: ${parsed.error.issues[0]?.message ?? "schema validation failed"}`);
  }
  return parsed.data;
}
