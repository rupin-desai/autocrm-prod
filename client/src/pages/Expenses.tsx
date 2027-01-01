import { FormEvent, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { PeriodFilter, periodToQuery, type PeriodValue } from "@/components/PeriodFilter";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth";
import { apiRequest, queryClient } from "@/lib/queryClient";

const CATEGORIES = ["Shop rent", "Salary", "Electricity bill", "Other"];
const money = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Shop running costs. Stock and parts bought come from purchase bills, not from here.
export default function Expenses() {
  const { toast } = useToast();
  const { user } = useAuth();
  const [period, setPeriod] = useState<PeriodValue>({ period: "month" });
  const key = `/api/expenses?${periodToQuery(period)}`;
  const { data } = useQuery<{ items: any[]; total: number }>({ queryKey: [key] });
  const { data: accounts = [] } = useQuery<any[]>({ queryKey: ["/api/payment-accounts"] });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: [key] });
    queryClient.invalidateQueries({ queryKey: ["/api/dashboard/period"] });
  };
  const fail = (e: Error) => toast({ title: "Not saved", description: e.message, variant: "destructive" });
  const add = useMutation({
    mutationFn: async (body: Record<string, FormDataEntryValue>) => (await apiRequest("POST", "/api/expenses", body)).json(),
    onSuccess: refresh,
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => (await apiRequest("DELETE", `/api/expenses/${id}`)).json(),
    onSuccess: refresh,
    onError: fail,
  });

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    add.mutate(Object.fromEntries(new FormData(form)), { onSuccess: () => form.reset() });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Expenses</h1>
        <PeriodFilter value={period} onChange={setPeriod} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Add expense</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="grid gap-3 sm:grid-cols-5 items-end">
            <div>
              <Label>Type</Label>
              <select name="category" className="h-9 w-full rounded-md border bg-background px-2 text-sm" required>
                {CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <Label>Amount</Label>
              <Input name="amount" type="number" min="0.01" step="0.01" required data-testid="input-expense-amount" />
            </div>
            <div>
              <Label>Date</Label>
              <Input name="date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} />
            </div>
            <div>
              <Label>Paid from</Label>
              <select name="account" className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm">
                {accounts.length === 0 && <option value="">Cash</option>}
                {accounts.map((a) => (
                  <option key={a._id} value={a.name}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>Note</Label>
              <Input name="note" placeholder="Optional" />
            </div>
            <Button type="submit" disabled={add.isPending} className="sm:col-span-5 sm:w-fit">
              Save expense
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Total: {money(data?.total || 0)}</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="divide-y rounded-md border">
            {(data?.items || []).map((e) => (
              <li key={e._id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span>
                  <span className="font-medium">{e.category}</span>{" "}
                  <span className="text-muted-foreground">
                    {new Date(e.date).toLocaleDateString("en-IN")}
                    {e.account ? ` · ${e.account}` : ""}
                    {e.note ? ` · ${e.note}` : ""}
                  </span>
                </span>
                <span className="flex items-center gap-2 tabular-nums">
                  {money(e.amount)}
                  {user?.role === "Admin" && (
                    <Button size="icon" variant="ghost" aria-label="Delete expense" onClick={() => remove.mutate(e._id)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </span>
              </li>
            ))}
            {!data?.items?.length && <li className="px-3 py-4 text-sm text-muted-foreground">No expenses in this period.</li>}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
