import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { Input } from "@/components/ui/input";

export type ServiceRow = { name: string; charge: number };

// Pick the services (ledger heads) this customer's work needs and set a custom
// price for each. The choices are Finance ledgers ticked "Show in Register Customer".
export function VehicleServicesPicker({
  value = [],
  onChange,
}: {
  value?: ServiceRow[];
  onChange: (rows: ServiceRow[]) => void;
}) {
  const { data: prices = [] } = useQuery<{ _id: string; name: string; alias?: string }[]>({
    queryKey: ["/api/service-ledgers"],
  });
  const left = prices.filter((p) => !value.some((v) => v.name === p.name));
  const total = value.reduce((n, v) => n + (Number(v.charge) || 0), 0);

  return (
    <div className="space-y-2" data-testid="vehicle-services-picker">
      <select
        className="h-9 w-full rounded-md border bg-background px-3 text-sm"
        value=""
        onChange={(e) => {
          const p = prices.find((x) => x._id === e.target.value);
          if (p) onChange([...value, { name: p.name, charge: 0 }]);
        }}
        data-testid="select-service-price"
      >
        <option value="">Select a service ledger to add...</option>
        {left.map((p) => (
          <option key={p._id} value={p._id}>
            {p.alias ? `${p.alias} — ` : ""}
            {p.name}
          </option>
        ))}
      </select>
      {value.map((row, i) => (
        <div key={row.name} className="flex items-center gap-2">
          <span className="flex-1 text-sm">{row.name}</span>
          <span className="text-xs text-muted-foreground">₹</span>
          <Input
            type="number"
            min="0"
            step="0.01"
            className="h-8 w-28"
            value={row.charge}
            onChange={(e) =>
              onChange(value.map((v, n) => (n === i ? { ...v, charge: Number(e.target.value) || 0 } : v)))
            }
            aria-label={`Price for ${row.name}`}
          />
          <button type="button" onClick={() => onChange(value.filter((_, n) => n !== i))} aria-label={`Remove ${row.name}`}>
            <X className="h-4 w-4 text-muted-foreground" />
          </button>
        </div>
      ))}
      {prices.length === 0 && (
        <p className="text-xs text-muted-foreground">
          No service ledgers yet. Create one in Finance → Ledger management and tick “Show in Register Customer”.
        </p>
      )}
      {value.length > 0 && <p className="text-xs text-muted-foreground">Total: ₹{total.toLocaleString("en-IN")}</p>}
    </div>
  );
}
