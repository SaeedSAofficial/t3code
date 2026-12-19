import { useEffect, useState } from "react";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { localDate } from "./projectMemory.logic";

export function DecisionTimer({ answering }: { answering: boolean }) {
  const gt = useGT();
  const [day, setDay] = useState(() => localDate(new Date()));
  const [seconds, setSeconds] = useLocalStorage("decision-time:" + day, 0, Schema.Number);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- count foreground time only and reset on local date changes
  useEffect(() => {
    const id = window.setInterval(
      () => {
        const now = localDate(new Date());
        if (day !== now) {
          setDay(now);
          return;
        }
        if (answering && document.hasFocus() && document.visibilityState === "visible")
          setSeconds((n) => n + 1);
      },
      answering ? 1000 : 60000,
    );
    return () => window.clearInterval(id);
  }, [answering, day, setSeconds]);
  return (
    <span className={seconds >= 3000 ? "text-warning-foreground" : "text-muted-foreground"}>
      {gt`Decisions`} {Math.floor(seconds / 60)}/60 {gt`min`}
    </span>
  );
}
