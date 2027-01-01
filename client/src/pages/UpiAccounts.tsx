import { useMemo, useState } from "react";
import {
  PeriodFilter,
  periodToQuery,
  type PeriodValue,
} from "@/components/PeriodFilter";
import { UpiBook } from "@/components/UpiBook";

// Finance → Bank Receipts: one tab per bank account, with hand entry of money received.
export default function UpiAccounts() {
  const [period, setPeriod] = useState<PeriodValue>({ period: "month" });
  const qs = useMemo(() => periodToQuery(period), [period]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Bank Receipts</h1>
          <p className="text-sm text-muted-foreground">
            Money received in each bank account (Finance ledger). Add an entry when money arrives
            that has no invoice yet.
          </p>
        </div>
        <PeriodFilter value={period} onChange={setPeriod} />
      </div>
      <UpiBook qs={qs} />
    </div>
  );
}
