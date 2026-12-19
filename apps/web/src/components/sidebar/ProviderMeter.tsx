import { useAtomValue } from "@effect/atom-react";
import { UsageDay } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { useEffect, useState } from "react";
import { environmentPresentations } from "../../state/presentation";
import { useUsage } from "../../state/usage";
import { usageTone, dailyTokens } from "./providerMeter.logic";

function today() {
  const date = new Date();
  return UsageDay.make(
    [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-"),
  );
}

export function ProviderMeter() {
  const gt = useGT();
  const [day, setDay] = useState(today);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keep the local usage window aligned with midnight after sleep
  useEffect(() => {
    const timer = window.setInterval(() => setDay(today()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const providers = useAtomValue(environmentPresentations.providersByEnvironmentAtom);
  const usage = useUsage({
    sinceDay: day,
    untilDay: day,
    timeZone: new Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  const missing = gt`not available`;
  const rows = usage.environments.flatMap((env) => {
    if (!env.isConnected) return [];
    const enabled = (providers.get(env.environmentId) ?? []).filter(
      (p) =>
        p.enabled &&
        p.installed &&
        p.status !== "disabled" &&
        p.status !== "error" &&
        p.auth.status !== "unauthenticated",
    );
    return enabled.map((p) => {
      const limit = p.usageLimits?.windows.toSorted((a, b) => b.usedPercent - a.usedPercent)[0];
      const total =
        enabled.filter((other) => other.driver === p.driver).length === 1
          ? dailyTokens(env.summary?.buckets ?? [], p.driver, day)
          : null;
      return (
        <div
          key={JSON.stringify([env.environmentId, p.instanceId])}
          className="py-1"
          aria-label={[env.label, p.instanceId, limit?.label].filter(Boolean).join(" / ")}
        >
          <div className="flex justify-between gap-1">
            <span className="truncate font-medium">{p.displayName ?? p.instanceId}</span>
            <span className={usageTone(limit?.usedPercent)}>
              {limit ? Math.round(limit.usedPercent) + "%" : missing}
            </span>
          </div>
          <div className="flex flex-wrap justify-between gap-1 text-muted-foreground">
            <span>
              {gt`Reset`}{" "}
              {limit?.resetsAt
                ? new Date(limit.resetsAt).toLocaleString(undefined, {
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })
                : missing}
            </span>
            <span>
              {gt`Tokens today`} {total?.toLocaleString() ?? missing}
            </span>
          </div>
        </div>
      );
    });
  });
  return rows.length ? (
    <section
      aria-label={gt`Provider usage`}
      className="max-h-44 overflow-auto border-t px-3 text-2xs tabular-nums"
    >
      {rows}
    </section>
  ) : null;
}
