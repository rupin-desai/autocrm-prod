import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useMoney } from "@/components/MoneyBook";

// UPI money received, split by account (one tab each), with a hand-entry form.
// Used under the dashboard's UPI card and on Finance → UPI Accounts.

const money = (n: number) =>
  `₹${(Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
const today = () => new Date().toISOString().slice(0, 10);

export function UpiBook({ qs }: { qs: string }) {
  const { toast } = useToast();
  const { user } = useAuth();
  const { data } = useMoney(qs);
  const accounts = useQuery<{ _id: string; name: string; type?: string }[]>({
    queryKey: ["/api/payment-accounts"],
  });
  const [tab, setTab] = useState("All");
  const [form, setForm] = useState({
    account: "",
    amount: "",
    note: "",
    date: today(),
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/dashboard/money"] });
    queryClient.invalidateQueries({ queryKey: ["/api/dashboard/period"] });
  };
  const add = useMutation({
    mutationFn: async () =>
      (
        await apiRequest("POST", "/api/money-receipts", {
          ...form,
          amount: Number(form.amount),
          paymentMode: "UPI",
        })
      ).json(),
    onSuccess: () => {
      refresh();
      setForm({ ...form, amount: "", note: "" });
      toast({ title: "Receipt added" });
    },
    onError: (e: Error) =>
      toast({
        title: "Not saved",
        description: e.message,
        variant: "destructive",
      }),
  });
  const remove = useMutation({
    mutationFn: async (id: string) =>
      (await apiRequest("DELETE", `/api/money-receipts/${id}`)).json(),
    onSuccess: refresh,
    onError: (e: Error) =>
      toast({
        title: "Not deleted",
        description: e.message,
        variant: "destructive",
      }),
  });

  if (!data) return null;
  const upi = data.upi;
  // Every UPI/bank account gets a tab, even when it has received nothing yet.
  const names: string[] = Array.from(
    new Set([
      ...(accounts.data || [])
        .filter((a) => a.type !== "cash" && a.type !== "loan")
        .map((a) => a.name),
      ...upi.byAccount.map((r: any) => r.account),
    ]),
  );
  const totalOf = (name: string) =>
    upi.byAccount.find((r: any) => r.account === name)?.amount || 0;
  const rows =
    tab === "All"
      ? upi.history
      : upi.history.filter((h: any) => h.account === tab);

  return (
    <div className="space-y-3 rounded-lg border p-4" data-testid="upi-book">
      <div className="flex flex-wrap gap-2">
        {["All", ...names].map((n) => (
          <Button
            key={n}
            size="sm"
            variant={tab === n ? "default" : "outline"}
            onClick={() => setTab(n)}
          >
            {n} · {money(n === "All" ? upi.total : totalOf(n))}
          </Button>
        ))}
      </div>

      <form
        className="grid items-end gap-2 sm:grid-cols-5"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        <div>
          <Label className="text-xs">Received in</Label>
          <select
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
            value={form.account}
            onChange={(e) => setForm({ ...form, account: e.target.value })}
            required
          >
            <option value="">Select account</option>
            {names.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </div>
        <div>
          <Label className="text-xs">Amount ₹</Label>
          <Input
            type="number"
            min="0.01"
            step="0.01"
            value={form.amount}
            onChange={(e) => setForm({ ...form, amount: e.target.value })}
            required
          />
        </div>
        <div>
          <Label className="text-xs">Date</Label>
          <Input
            type="date"
            value={form.date}
            onChange={(e) => setForm({ ...form, date: e.target.value })}
            required
          />
        </div>
        <div>
          <Label className="text-xs">Note (optional)</Label>
          <Input
            value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value })}
            placeholder="Who paid / for what"
          />
        </div>
        <Button type="submit" disabled={add.isPending}>
          Add bank receipt
        </Button>
      </form>
      {!names.length && (
        <p className="text-xs text-muted-foreground">
          Create your bank accounts first in Finance → Ledger management (type: Bank).
        </p>
      )}

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No bank receipts in this period.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-1.5 font-medium">Date</th>
                <th className="font-medium">Account</th>
                <th className="font-medium">Details</th>
                <th className="text-right font-medium">Amount</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((h: any, i: number) => (
                <tr key={h.id || i} className="border-b last:border-0">
                  <td className="py-1.5 whitespace-nowrap">{day(h.date)}</td>
                  <td>{h.account}</td>
                  <td>
                    {h.source}
                    {h.text ? ` · ${h.text}` : ""}
                  </td>
                  <td className="text-right tabular-nums text-green-600">
                    {money(h.amount)}
                  </td>
                  <td className="w-8 text-right">
                    {h.id && user?.role === "Admin" && (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7"
                        onClick={() => remove.mutate(h.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
