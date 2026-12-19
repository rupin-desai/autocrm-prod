import { FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Trash2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";

const KEY = ["/api/service-prices"];
type Row = { _id: string; name: string; amount: number };

export default function ServicePriceSettings() {
  const { toast } = useToast();
  const { data = [] } = useQuery<Row[]>({ queryKey: KEY });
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
        <CardTitle>Service price list</CardTitle>
        <CardDescription>
          Fitting and labour services staff can pick at registration. Adding a name that exists updates its price.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={submit} className="flex gap-2">
          <Input name="name" placeholder="Service name" required />
          <Input name="amount" type="number" min="0" placeholder="Amount" className="w-32" required />
          <Button type="submit" disabled={save.isPending}>Save</Button>
        </form>
        <ul className="divide-y rounded-md border">
          {data.map((r) => (
            <li key={r._id} className="flex items-center justify-between px-3 py-2 text-sm">
              <span>{r.name}</span>
              <span className="flex items-center gap-3">
                ₹{r.amount.toLocaleString("en-IN")}
                <Button size="icon" variant="ghost" aria-label={`Delete ${r.name}`} onClick={() => remove.mutate(r._id)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
