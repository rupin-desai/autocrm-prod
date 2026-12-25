import { FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Trash2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";

const KEY = ["/api/payment-accounts"];

export default function PaymentAccountSettings() {
  const { toast } = useToast();
  const { data = [] } = useQuery<{ _id: string; name: string; type?: string; openingBalance?: number }[]>({ queryKey: KEY });
  const done = () => queryClient.invalidateQueries({ queryKey: KEY });
  const fail = (e: Error) => toast({ title: "Not saved", description: e.message, variant: "destructive" });
  const save = useMutation({
    mutationFn: async (body: Record<string, FormDataEntryValue>) => (await apiRequest("POST", KEY[0], body)).json(),
    onSuccess: done,
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => (await apiRequest("DELETE", `${KEY[0]}/${id}`)).json(),
    onSuccess: done,
    onError: fail,
  });
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    save.mutate(Object.fromEntries(new FormData(form)), { onSuccess: () => form.reset() });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Payment accounts</CardTitle>
        <CardDescription>
          Accounts money is received in or paid from. The cashier picks one when recording a payment or expense. Use a short
          label such as "Google Pay ••1493", never a full account number. Type: Cash is the drawer, Bank covers bank, UPI and
          wallets, Loan is money we owe (opening balance = amount owed today).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={submit} className="flex flex-wrap gap-2">
          <Input name="name" placeholder="e.g. Paytm, Shahu Bank ••0176" required className="min-w-48 flex-1" />
          <select name="type" defaultValue="bank" className="h-9 rounded-md border bg-background px-2 text-sm" aria-label="Account type">
            <option value="bank">Bank / UPI</option>
            <option value="cash">Cash</option>
            <option value="loan">Loan</option>
          </select>
          <Input name="openingBalance" type="number" min="0" step="0.01" placeholder="Opening ₹" className="w-32" />
          <Button type="submit" disabled={save.isPending}>
            Add
          </Button>
        </form>
        <ul className="divide-y rounded-md border">
          {data.map((r) => (
            <li key={r._id} className="flex items-center justify-between px-3 py-2 text-sm">
              <span>
                {r.name} <span className="text-muted-foreground">· {r.type || "bank"}</span>
                {r.openingBalance ? <span className="text-muted-foreground"> · opening ₹{r.openingBalance}</span> : null}
              </span>
              <Button size="icon" variant="ghost" aria-label={`Delete ${r.name}`} onClick={() => remove.mutate(r._id)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
