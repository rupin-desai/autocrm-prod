import { useEffect, useState } from "react";
import { CheckCircle2, Printer, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { labelsHtml, printLabels } from "@/lib/barcodeLabel";

// Shows the label as it will print, and checks a scan against it: scan (or type) the code and it says which part it found.
export function LabelPreviewDialog({
  product,
  onClose,
  onCloseAutoFocus,
}: {
  product: any;
  onClose: () => void;
  onCloseAutoFocus?: (e: Event) => void;
}) {
  const [code, setCode] = useState("");
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  useEffect(() => {
    setCode("");
    setResult(null);
  }, [product?._id]);

  const check = async (raw: string) => {
    const barcode = raw.trim().toUpperCase();
    if (!barcode) return;
    const res = await fetch(
      `/api/products/barcode/${encodeURIComponent(barcode)}`,
      { credentials: "include" },
    );
    if (!res.ok)
      return setResult({
        ok: false,
        text: `No part has the barcode ${barcode}`,
      });
    const found = await res.json();
    setResult(
      found._id === product._id
        ? { ok: true, text: `Correct: ${found.productName}` }
        : {
            ok: false,
            text: `Wrong part: this code belongs to ${found.productName}`,
          },
    );
    setCode("");
  };

  return (
    <Dialog open={!!product} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md" onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>Label preview</DialogTitle>
          <DialogDescription>
            {product?.productName} · {product?.barcode}
          </DialogDescription>
        </DialogHeader>
        {product && (
          <div className="space-y-4">
            <div className="flex justify-center rounded-md border bg-white p-3">
              <iframe
                title="Label preview"
                srcDoc={labelsHtml([product])}
                className="border-0"
                style={{ width: 222, height: 154 }}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="label-test-scan">
                Test scan: scan the label on screen or type the code, then Enter
              </Label>
              <Input
                id="label-test-scan"
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    check(code);
                  }
                }}
                data-testid="input-label-test-scan"
              />
              {result && (
                <p
                  className={`flex items-center gap-2 text-sm font-medium ${result.ok ? "text-green-600" : "text-destructive"}`}
                  data-testid="label-test-result"
                >
                  {result.ok ? (
                    <CheckCircle2 className="h-4 w-4" />
                  ) : (
                    <XCircle className="h-4 w-4" />
                  )}
                  {result.text}
                </p>
              )}
            </div>
            <Button className="w-full" onClick={() => printLabels([product])}>
              <Printer className="h-4 w-4 mr-2" />
              Print this label
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
