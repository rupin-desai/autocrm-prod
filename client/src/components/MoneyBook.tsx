import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChevronDown, ChevronUp } from "lucide-react";

// Cash and bank balances for the dashboard's selected period. Reads the same
// window as the cards above, and refreshes by itself as payments are entered.

const money = (n: number) =>
  `₹${(Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
const TYPE_LABEL: Record<string, string> = {
  cash: "Cash",
  bank: "Bank / UPI",
  loan: "Loan",
};

export function useMoney(qs: string) {
  return useQuery<any>({
    queryKey: ["/api/dashboard/money", qs],
    queryFn: async () => {
      const res = await fetch(`/api/dashboard/money?${qs}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to load cash and bank book");
      return res.json();
    },
    staleTime: 0,
    refetchInterval: 30_000,
  });
}

export function MoneyBook({ qs }: { qs: string }) {
  const [showLedger, setShowLedger] = useState(false);
  const { data } = useMoney(qs);
  if (!data) return null;

  return (
    <div className="space-y-3" data-testid="money-book">
      <div className="rounded-lg border p-4">
        <h3 className="mb-2 text-sm font-medium">Cash &amp; bank accounts</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-1.5 font-medium">Account</th>
                <th className="text-right font-medium">Opening</th>
                <th className="text-right font-medium">In</th>
                <th className="text-right font-medium">Out</th>
                <th className="text-right font-medium">Balance</th>
              </tr>
            </thead>
            <tbody>
              {data.accounts.map((a: any) => (
                <tr key={a.name} className="border-b last:border-0">
                  <td className="py-1.5">
                    {a.name}{" "}
                    <Badge variant="outline" className="ml-1 text-[10px]">
                      {TYPE_LABEL[a.type] || a.type}
                    </Badge>
                  </td>
                  <td className="text-right tabular-nums">
                    {money(a.opening)}
                  </td>
                  <td className="text-right tabular-nums text-green-600">
                    {money(a.in)}
                  </td>
                  <td className="text-right tabular-nums text-red-600">
                    {money(a.out)}
                  </td>
                  <td className="text-right font-medium tabular-nums">
                    {money(a.closing)}
                    {a.type === "loan" ? " owed" : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-lg border p-4">
        <Button
          variant="ghost"
          size="sm"
          className="-ml-2 h-7"
          onClick={() => setShowLedger((v) => !v)}
        >
          {showLedger ? (
            <ChevronUp className="mr-1 h-4 w-4" />
          ) : (
            <ChevronDown className="mr-1 h-4 w-4" />
          )}
          Cash ledger ({data.cashLedger.length} entries)
        </Button>
        {showLedger &&
          (data.cashLedger.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              No cash movement in this period.
            </p>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="py-1.5 font-medium">Date</th>
                    <th className="font-medium">Details</th>
                    <th className="text-right font-medium">In</th>
                    <th className="text-right font-medium">Out</th>
                    <th className="text-right font-medium">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b text-muted-foreground">
                    <td className="py-1.5" colSpan={4}>
                      Opening balance
                    </td>
                    <td className="text-right tabular-nums">
                      {money(data.cash.opening)}
                    </td>
                  </tr>
                  {data.cashLedger.map((e: any, i: number) => (
                    <tr key={i} className="border-b last:border-0">
                      <td className="py-1.5 whitespace-nowrap">
                        {day(e.date)}
                      </td>
                      <td>
                        {e.source}
                        {e.text ? ` · ${e.text}` : ""}
                      </td>
                      <td className="text-right tabular-nums text-green-600">
                        {e.amount > 0 ? money(e.amount) : ""}
                      </td>
                      <td className="text-right tabular-nums text-red-600">
                        {e.amount < 0 ? money(-e.amount) : ""}
                      </td>
                      <td className="text-right tabular-nums">
                        {money(e.balance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
      </div>
    </div>
  );
}
