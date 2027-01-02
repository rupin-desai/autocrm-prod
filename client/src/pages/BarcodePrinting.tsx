import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Eye, Printer, Search } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { printLabels } from "@/lib/barcodeLabel";
import { LabelPreviewDialog } from "@/components/LabelPreviewDialog";

// Pick products, set how many labels each, print. Labels need a barcode on the product.
export default function BarcodePrinting() {
  const [q, setQ] = useState("");
  const [preview, setPreview] = useState<any>(null);
  const [copies, setCopies] = useState<Record<string, number>>({});
  const { data: products = [], isLoading } = useQuery<any[]>({
    queryKey: [`/api/products?q=${encodeURIComponent(q.trim())}&limit=100`],
  });

  // From a purchase bill: ?items=productId:qty,... pre-fills one label per unit bought.
  const [billProducts, setBillProducts] = useState<any[]>([]);
  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("items");
    if (!raw) return;
    const pairs = raw.split(",").map((x) => x.split(":"));
    Promise.all(
      pairs.map(([id]) =>
        fetch(`/api/products/${encodeURIComponent(id)}`, {
          credentials: "include",
        }).then((r) => (r.ok ? r.json() : null)),
      ),
    ).then((found) => {
      setBillProducts(found.filter(Boolean));
      setCopies(
        Object.fromEntries(
          pairs.map(([id, n]) => [id, Math.min(500, Number(n) || 0)]),
        ),
      );
    });
  }, []);

  const shown = [
    ...billProducts,
    ...products.filter((p) => !billProducts.some((b) => b._id === p._id)),
  ];
  const picked = shown.filter((p) => (copies[p._id] || 0) > 0 && p.barcode);
  const total = picked.reduce((n, p) => n + copies[p._id], 0);

  return (
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Barcode Printing</h1>
        <Button
          disabled={!total}
          onClick={() =>
            printLabels(picked.flatMap((p) => Array(copies[p._id]).fill(p)))
          }
          data-testid="button-print-labels"
        >
          <Printer className="mr-2 h-4 w-4" />
          Print {total || ""} label{total === 1 ? "" : "s"}
        </Button>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Choose items and number of labels
          </CardTitle>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Search by name or barcode"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading...</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {shown.map((p) => (
                <li
                  key={p._id}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">
                      {p.productName || p.name}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {p.barcode || "No barcode - add one on the product"}
                    </span>
                  </span>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Preview label and test scan"
                      disabled={!p.barcode}
                      onClick={() => setPreview(p)}
                    >
                      <Eye className="h-4 w-4" />
                    </Button>
                    <Input
                      type="number"
                      min={0}
                      max={500}
                      className="w-20"
                      disabled={!p.barcode}
                      value={copies[p._id] || ""}
                      placeholder="0"
                      aria-label={`Labels for ${p.productName || p.name}`}
                      onChange={(e) =>
                        setCopies({
                          ...copies,
                          [p._id]: Math.max(
                            0,
                            Math.min(500, Number(e.target.value) || 0),
                          ),
                        })
                      }
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <LabelPreviewDialog product={preview} onClose={() => setPreview(null)} />
    </div>
  );
}
