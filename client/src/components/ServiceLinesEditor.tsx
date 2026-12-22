import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type ServiceLine = { name: string; charge: number };

export const toServiceLines = (raw: any[] = []): ServiceLine[] =>
  raw.map((s) => ({ name: s.name || "", charge: Number(s.charge) || 0 }));

// Drops blank rows so an empty "add service" row never reaches the server.
export const cleanServiceLines = (lines: ServiceLine[]) =>
  lines.filter((l) => l.name.trim());

export const servicesSignature = (lines: ServiceLine[]) =>
  JSON.stringify(cleanServiceLines(lines).map((l) => [l.name.trim(), l.charge]));

/** Counter step: the work the labour must do, and what each part of it costs. */
export function ServiceLinesEditor({
  lines,
  onChange,
  showCharge,
  disabled,
}: {
  lines: ServiceLine[];
  onChange: (lines: ServiceLine[]) => void;
  showCharge: boolean;
  disabled?: boolean;
}) {
  const { data: prices = [] } = useQuery<{ name: string; amount: number }[]>({
    queryKey: ["/api/service-prices"],
  });
  const set = (i: number, patch: Partial<ServiceLine>) =>
    onChange(lines.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  // Picking a service from the price list fills its usual charge.
  const setName = (i: number, name: string) => {
    const listed = prices.find((p) => p.name === name);
    set(i, listed ? { name, charge: listed.amount } : { name });
  };
  const total = lines.reduce((sum, l) => sum + l.charge, 0);

  return (
    <div className="space-y-2" data-testid="service-lines">
      <Label>Services to do{showCharge ? " and labour charge" : ""}</Label>
      <datalist id="service-price-names">
        {prices.map((p) => (
          <option key={p.name} value={p.name} />
        ))}
      </datalist>
      {lines.map((line, i) => (
        <div key={i} className="flex gap-2">
          <Input
            list="service-price-names"
            placeholder="Service name"
            value={line.name}
            onChange={(e) => setName(i, e.target.value)}
            disabled={disabled}
            data-testid={`input-service-name-${i}`}
          />
          {showCharge && (
            <Input
              type="number"
              min="0"
              className="w-32"
              placeholder="Labour ₹"
              value={line.charge}
              onChange={(e) => set(i, { charge: Math.max(0, Number(e.target.value) || 0) })}
              disabled={disabled}
              data-testid={`input-service-charge-${i}`}
            />
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => onChange(lines.filter((_, idx) => idx !== i))}
            disabled={disabled}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ))}
      <div className="flex items-center justify-between">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange([...lines, { name: "", charge: 0 }])}
          disabled={disabled}
          data-testid="button-add-service"
        >
          <Plus className="h-4 w-4 mr-1" /> Add service
        </Button>
        {showCharge && (
          <span className="text-sm text-muted-foreground">
            Labour total: ₹{total.toLocaleString("en-IN")}
          </span>
        )}
      </div>
    </div>
  );
}
