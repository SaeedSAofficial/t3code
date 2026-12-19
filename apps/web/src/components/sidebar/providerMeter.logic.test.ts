import { expect, it } from "vite-plus/test";
import { usageTone, dailyTokens } from "./providerMeter.logic";
it("distinguishes missing readings and the two limit thresholds", () => {
  expect([undefined, 74, 75, 89, 90].map(usageTone)).toEqual([
    "text-muted-foreground",
    "text-foreground",
    "text-amber-500",
    "text-amber-500",
    "text-red-500",
  ]);
  expect(dailyTokens([], "kiro", "2026-12-19")).toBeNull();
});
