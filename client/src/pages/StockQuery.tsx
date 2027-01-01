import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const inr = (n = 0) => `₹${Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const day = (d: string) => (d ? new Date(d).toLocaleDateString("en-IN") : "—");

// Finance → Stock Query: pick an item to see its stock, godown, suppliers with rates,
// and the customers who bought it with rates.
export default function StockQuery() {
  const [search, setSearch] = useState("");
  const [productId, setProductId] = useState("");
  const matches = useQuery<any[]>({
    queryKey: [`/api/products?q=${encodeURIComponent(search)}&limit=15`],
    enabled: search.trim().length >= 2,
  });
  const data = useQuery<any>({ queryKey: [`/api/stock-query/${productId}`], enabled: !!productId });
  const d = data.data;

  const list = (title: string, rows: any[], cols: [string, (r: any) => any][]) => (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing recorded yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                {cols.map(([h]) => (
                  <TableHead key={h}>{h}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r, i) => (
                <TableRow key={i}>
                  {cols.map(([h, f]) => (
                    <TableCell key={h}>{f(r)}</TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold">Stock Query</h1>
        <p className="text-sm text-muted-foreground">Select a stock item to see its supplier rates, stock and sales.</p>
      </div>
      <div className="max-w-md space-y-2">
        <Label>Stock item</Label>
        <Input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setProductId("");
          }}
          placeholder="Type at least 2 letters of the item name"
          data-testid="input-stock-query"
        />
        {!productId && (matches.data || []).length > 0 && (
          <div className="rounded-md border">
            {(matches.data || []).map((p: any) => (
              <button
                key={p._id}
                type="button"
                className="block w-full px-3 py-2 text-left text-sm hover:bg-muted"
                onClick={() => {
                  setProductId(p._id);
                  setSearch(p.productName || p.name);
                }}
              >
                {p.productName || p.name} <span className="text-muted-foreground">· {p.brand}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {d && (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            {[
              ["Available stock", d.product.stockQty],
              ["Godown", d.product.godown || "—"],
              ["Purchase rate", d.product.purchaseRate ? inr(d.product.purchaseRate) : "—"],
              ["Selling price", inr(d.product.sellingPrice)],
            ].map(([k, v]) => (
              <div key={String(k)} className="rounded-lg border p-3">
                <div className="text-xs text-muted-foreground">{k}</div>
                <div className="text-lg font-semibold">{v}</div>
              </div>
            ))}
          </div>
          {d.locations.length > 0 &&
            list("Stock by warehouse", d.locations, [
              ["Warehouse", (r) => r.warehouse],
              ["Quantity", (r) => r.quantity],
            ])}
          {list("Supplier details and rate", d.purchases, [
            ["Supplier", (r) => r.supplier],
            ["Contact", (r) => r.contact || "—"],
            ["Bill", (r) => r.billNumber],
            ["Date", (r) => day(r.date)],
            ["Qty", (r) => r.quantity],
            ["Rate", (r) => inr(r.rate)],
          ])}
          {list("Customers who bought this item", d.sales, [
            ["Customer", (r) => r.customer],
            ["Invoice", (r) => r.invoiceNumber],
            ["Date", (r) => day(r.date)],
            ["Qty", (r) => r.quantity],
            ["Rate", (r) => inr(r.rate)],
          ])}
        </>
      )}
    </div>
  );
}
