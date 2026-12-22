import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const MODES = ["Cash", "UPI", "Card", "Net Banking", "Cheque"];

/** The hand-over button for the job's current phase, plus the final amount. */
export function ServiceNextStep({
  visit,
  role,
  workers,
  onDone,
}: {
  visit: any;
  role: string;
  workers: any[];
  onDone: (visit: any) => void;
}) {
  const { toast } = useToast();
  const [worker, setWorker] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payMode, setPayMode] = useState("Cash");
  const [paying, setPaying] = useState(false);

  const run = useMutation({
    mutationFn: async (call: () => Promise<Response>) => (await call()).json(),
    onSuccess: (data, _call) => {
      queryClient.invalidateQueries({ queryKey: ["/api/service-visits"] });
      onDone(data?.visit || data);
    },
    onError: (e: Error) =>
      toast({ title: "Could not update", description: e.message, variant: "destructive" }),
  });
  const patch = (body: object) => run.mutate(() => apiRequest("PATCH", `/api/service-visits/${visit._id}`, body));

  const pay = useMutation({
    mutationFn: async () =>
      (
        await apiRequest("POST", "/api/advance-payments", {
          customerId: visit.customerId?._id || visit.customerId,
          vehicleNumber: visit.vehicleReg,
          serviceVisitId: visit._id,
          itemOrService: `Service job ${visit.vehicleReg}`,
          amount: Number(payAmount),
          paymentMode: payMode,
        })
      ).json(),
    onSuccess: () => {
      toast({ title: "Payment recorded", description: `${inr(Number(payAmount))} by ${payMode}` });
      setPaying(false);
      setPayAmount("");
    },
    onError: (e: Error) =>
      toast({ title: "Could not record payment", description: e.message, variant: "destructive" }),
  });

  const sees = ["Admin", "Manager", "Cashier", "Sales Executive"].includes(role);
  const atCounter = ["Admin", "Manager", "Cashier"].includes(role);
  if (role === "Service Staff") return null;

  const parts = (visit.partsUsed || []).reduce(
    (sum: number, p: any) => sum + (Number(p.price) || 0) * (Number(p.quantity) || 0),
    0,
  );
  const labour = Number(visit.fittingCharge) || 0;
  const busy = run.isPending;

  return (
    <div className="rounded-lg border bg-muted/30 p-4 space-y-3" data-testid="next-step">
      {sees && (
        <div className="flex flex-wrap items-baseline justify-between gap-2" data-testid="final-amount">
          <span className="text-sm text-muted-foreground">
            Parts {inr(parts)} + Labour {inr(labour)}
          </span>
          <span className="text-lg font-semibold">Final amount {inr(parts + labour)}</span>
        </div>
      )}

      {visit.status === "inquired" && (
        <Button disabled={busy} onClick={() => patch({ status: "charges" })} data-testid="button-send-cashier">
          Send to cashier for scanning
        </Button>
      )}

      {visit.status === "charges" &&
        (atCounter ? (
          <Button disabled={busy} onClick={() => patch({ status: "ready" })} data-testid="button-scan-done">
            Scanning done, send to salesman
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">With the cashier for scanning.</p>
        ))}

      {visit.status === "ready" && (
        <div className="space-y-3">
          <div className="flex gap-2">
            <Select value={worker} onValueChange={setWorker}>
              <SelectTrigger data-testid="select-worker">
                <SelectValue placeholder="Choose the worker" />
              </SelectTrigger>
              <SelectContent>
                {workers.map((w) => (
                  <SelectItem key={w._id} value={w._id}>
                    {w.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              disabled={busy || !worker}
              onClick={() => patch({ status: "working", handlerIds: [worker] })}
              data-testid="button-send-labour"
            >
              Send to labour
            </Button>
          </div>
          {atCounter &&
            (paying ? (
              <div className="flex flex-wrap items-end gap-2">
                <div>
                  <Label className="text-xs">Amount received</Label>
                  <Input type="number" min="1" className="w-32" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
                </div>
                <Select value={payMode} onValueChange={setPayMode}>
                  <SelectTrigger className="w-36">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MODES.map((m) => (
                      <SelectItem key={m} value={m}>
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button disabled={pay.isPending || !(Number(payAmount) > 0)} onClick={() => pay.mutate()} data-testid="button-record-payment">
                  Record payment
                </Button>
              </div>
            ) : (
              <Button variant="outline" size="sm" onClick={() => setPaying(true)} data-testid="button-pay-now">
                Customer paying now
              </Button>
            ))}
        </div>
      )}

      {["working", "waiting"].includes(visit.status) && (
        <div className="flex flex-wrap items-center gap-2">
          {visit.scanRequested ? (
            <Badge variant="outline">Waiting for the cashier to scan new items</Badge>
          ) : (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => run.mutate(() => apiRequest("POST", `/api/service-visits/${visit._id}/request-scan`, {}))}
              data-testid="button-request-scan"
            >
              Send added items to cashier for scanning
            </Button>
          )}
        </div>
      )}

      {visit.status === "completed" && (
        <p className="text-sm text-muted-foreground">Work complete. Ready for billing: generate the invoice.</p>
      )}
    </div>
  );
}
