import { FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";

const FIELDS = [
  ["accountHolder", "Account holder name"],
  ["bankName", "Bank name"],
  ["accountNumber", "Account number"],
  ["branch", "Branch"],
  ["ifsc", "IFSC code"],
] as const;

const KEY = ["/api/settings/invoice-bank"];

export default function InvoiceBankSettings() {
  const { toast } = useToast();
  const { data, isLoading, isError } = useQuery<Record<string, string>>({
    queryKey: KEY,
  });

  const save = useMutation({
    mutationFn: async (body: Record<string, FormDataEntryValue>) =>
      (await apiRequest("PUT", KEY[0], body)).json(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: KEY });
      toast({ title: "Bank details saved", description: "New bills will show them." });
    },
    onError: (error: Error) =>
      toast({ title: "Not saved", description: error.message, variant: "destructive" }),
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    save.mutate(Object.fromEntries(new FormData(event.currentTarget)));
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Invoice bank details</CardTitle>
        <CardDescription>
          Printed on every new bill. Customers pay into this account, so check the
          number twice.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading...</p>
        ) : isError || !data ? (
          <p className="text-sm text-destructive">Could not load the bank details.</p>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {FIELDS.map(([name, label]) => (
                <div key={name} className="space-y-2">
                  <Label htmlFor={name}>{label}</Label>
                  <Input
                    id={name}
                    name={name}
                    defaultValue={data[name] || ""}
                    autoComplete="off"
                    data-testid={`input-bank-${name}`}
                  />
                </div>
              ))}
            </div>
            <Button type="submit" disabled={save.isPending} data-testid="button-save-bank">
              {save.isPending ? "Saving..." : "Save bank details"}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
