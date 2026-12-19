import type { UsageBucket } from "@t3tools/contracts";

export function usageTone(percent: number | undefined) {
  if (percent === undefined) return "text-muted-foreground";
  return percent >= 90 ? "text-red-500" : percent >= 75 ? "text-amber-500" : "text-foreground";
}

export function dailyTokens(buckets: readonly UsageBucket[], driver: string, day: string) {
  const provider = driver === "claudeAgent" ? "claude" : driver;
  const matching = buckets.filter((b) => b.provider === provider && b.day === day);
  return matching.length
    ? matching.reduce(
        (total, { totals: t }) =>
          total +
          t.uncachedInputTokens +
          t.cachedInputTokens +
          t.cacheCreationTokens +
          t.outputTokens,
        0,
      )
    : null;
}
