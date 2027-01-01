import { FormEvent, useState } from "react";
import { ScanBarcode } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

// A barcode scanner types the code then Enter; looks the product up and hands it to the caller.
export function BarcodeScanInput({
  onProduct,
  placeholder = "Scan item barcode to add to the bill",
}: {
  onProduct: (product: any) => void;
  placeholder?: string;
}) {
  const { toast } = useToast();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation(); // do not submit the surrounding invoice form
    const value = code.trim();
    if (!value) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/products/barcode/${encodeURIComponent(value)}`, { credentials: "include" });
      if (!res.ok) throw new Error(res.status === 404 ? `No product with barcode ${value}` : "Lookup failed");
      onProduct(await res.json());
      setCode("");
    } catch (err: any) {
      toast({ title: "Scan failed", description: err.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex gap-2">
      <div className="relative flex-1">
        <ScanBarcode className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="pl-9"
          placeholder={placeholder}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit(e)}
          data-testid="input-scan-invoice-item"
        />
      </div>
      <Button type="button" variant="outline" disabled={busy} onClick={submit}>Scan</Button>
    </div>
  );
}
