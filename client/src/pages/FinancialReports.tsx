import { useEffect, useState } from "react";
import { useSearch } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
const get = async (url: string) => {
  const response = await fetch(url, { credentials: "include" });
  if (!response.ok)
    throw new Error(
      (await response.json().catch(() => ({}))).error ||
        "Report request failed",
    );
  return response.json();
};
const money = (paise = 0) =>
  `₹${(Number(paise) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`;
const reports: Record<string, string> = {
  "trial-balance": "Trial Balance",
  "profit-loss": "Profit & Loss",
  "balance-sheet": "Balance Sheet",
  "cash-flow": "Cash Flow",
  "general-ledger": "General Ledger",
  "day-book": "Day Book",
  "cash-book": "Cash Book",
  "bank-book": "Bank Book",
  receivables: "Receivables",
  payables: "Payables",
  "inventory-valuation": "Inventory Valuation",
  "gst-summary": "GST Summary",
  advances: "Advances",
  clearing: "Clearing Accounts",
  "register-all": "Register: All Vouchers",
  "register-receipts": "Register: Receipts",
  "register-payments": "Register: Payments",
  "register-purchase": "Register: Purchase",
  "register-sales": "Register: Sales",
  "register-contra": "Register: Contra",
  "register-journal": "Register: Journal",
  "register-debit-note": "Register: Debit Notes",
  "register-credit-note": "Register: Credit Notes",
};
export default function FinancialReports() {
  const [type, setType] = useState("trial-balance");
  // Menu links open a specific report via ?type=; follow the link when it changes.
  const urlType = new URLSearchParams(useSearch()).get("type");
  useEffect(() => {
    if (urlType && urlType in reports) setType(urlType);
  }, [urlType]);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  // Party-wise ledger: pick one ledger (customer, supplier, bank...) for the General Ledger.
  const [ledgerId, setLedgerId] = useState("");
  const ledgers = useQuery<any>({
    queryKey: ["/api/accounting/ledgers", "report-picker"],
    queryFn: () => get("/api/accounting/ledgers?limit=100"),
    enabled: type === "general-ledger",
  });
  const context = useQuery<any>({
    queryKey: ["/api/accounting/context"],
    queryFn: () => get("/api/accounting/context"),
  });
  const params = new URLSearchParams({
    financialYearId: context.data?.financialYear?._id || "",
    page: "1",
    limit: "100",
  });
  if (fromDate) params.set("fromDate", fromDate);
  if (toDate) params.set("toDate", toDate);
  if (type === "general-ledger" && ledgerId)
    params.set("ledgerAccountId", ledgerId);
  const report = useQuery<any>({
    queryKey: ["/api/accounting/reports", type, fromDate, toDate, ledgerId],
    queryFn: () => get(`/api/accounting/reports/${type}?${params}`),
    enabled: Boolean(context.data?.financialYear?._id),
  });
  const data = report.data || {};
  const rows = data.rows || data.items || [];
  const exportCsv = () =>
    window.open(
      `/api/accounting/reports/${type}?${params}&format=csv`,
      "_blank",
    );
  const qc = useQueryClient();
  // Posts every invoice, payment, advance, expense and receipt that is not in the books yet.
  const sync = useMutation({
    mutationFn: async () => {
      const r = await fetch("/api/accounting/sync", {
        method: "POST",
        credentials: "include",
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Sync failed");
      return d as {
        posted: number;
        failed: { kind: string; ref: string; error: string }[];
        skipped: number;
      };
    },
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ["/api/accounting/reports"] }),
  });
  const exportPdf = () =>
    window.open(
      `/api/accounting/reports/${type}?${params}&format=pdf`,
      "_blank",
    );
  return (
    <div className="space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold">Finance Reports</h1>
        <p className="text-muted-foreground">
          Company: {context.data?.company?.name || "Loading"} · FY:{" "}
          {context.data?.financialYear?.label || "Loading"}
        </p>
      </div>
      <Card>
        <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
          <CardTitle>Books sync</CardTitle>
          <Button
            size="sm"
            onClick={() => sync.mutate()}
            disabled={sync.isPending}
            data-testid="button-sync-books"
          >
            {sync.isPending ? "Syncing…" : "Sync to books"}
          </Button>
        </CardHeader>
        <CardContent className="text-sm">
          <p className="text-muted-foreground">
            Invoices, payments, advances, expenses and receipts post to the
            books automatically. Use this to post anything still waiting.
          </p>
          {sync.error && (
            <p className="mt-2 text-destructive">
              {(sync.error as Error).message}
            </p>
          )}
          {sync.data && (
            <div className="mt-2 space-y-1" data-testid="sync-result">
              <p>
                Posted {sync.data.posted}
                {sync.data.skipped
                  ? ` · ${sync.data.skipped} skipped (no company)`
                  : ""}
                {sync.data.failed.length
                  ? ` · ${sync.data.failed.length} could not be posted`
                  : " · nothing failed"}
              </p>
              {sync.data.failed.slice(0, 10).map((f, i) => (
                <p key={i} className="text-destructive">
                  {f.kind} {f.ref}: {f.error}
                </p>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Report selection and filters</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-4">
          <div>
            <Label>Report</Label>
            <select
              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              {Object.entries(reports).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label>From date</Label>
            <Input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>
          <div>
            <Label>To date</Label>
            <Input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>
          {type === "general-ledger" && (
            <div className="md:col-span-2">
              <Label>Ledger (leave empty for all)</Label>
              <select
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                value={ledgerId}
                onChange={(e) => setLedgerId(e.target.value)}
              >
                <option value="">All ledgers</option>
                {(ledgers.data?.items || []).map((l: any) => (
                  <option key={l._id} value={l._id}>
                    {l.alias ? `${l.alias} — ` : ""}
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="flex items-end gap-2">
            <Button variant="outline" onClick={exportCsv}>
              Export CSV
            </Button>
            <Button variant="outline" onClick={exportPdf}>
              Download PDF
            </Button>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{reports[type]}</CardTitle>
        </CardHeader>
        <CardContent>
          {report.isLoading ? (
            <p>Loading…</p>
          ) : report.isError ? (
            <p className="text-destructive">
              {(report.error as Error).message}
            </p>
          ) : type === "profit-loss" ? (
            <div className="grid gap-3 md:grid-cols-4">
              <div>
                Revenue
                <br />
                <strong>{money(data.revenuePaise)}</strong>
              </div>
              <div>
                Expenses
                <br />
                <strong>{money(data.expensesPaise)}</strong>
              </div>
              <div>
                Net profit/loss
                <br />
                <strong>{money(data.netProfitPaise)}</strong>
              </div>
              <div>
                Unclassified
                <br />
                <Badge
                  variant={
                    data.unclassified?.length ? "destructive" : "default"
                  }
                >
                  {data.unclassified?.length || 0}
                </Badge>
              </div>
            </div>
          ) : type === "balance-sheet" ? (
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                {[
                  {
                    title: "Liabilities & Equity",
                    sections: data.liabilitySections,
                    total: data.liabilitiesAndEquityPaise,
                  },
                  {
                    title: "Assets",
                    sections: data.assetSections,
                    total: data.assetTotalPaise,
                  },
                ].map((side) => (
                  <div key={side.title} className="rounded-lg border p-3">
                    <h3 className="mb-2 font-semibold">{side.title}</h3>
                    {(side.sections || []).length === 0 && (
                      <p className="text-sm text-muted-foreground">
                        Nothing posted yet.
                      </p>
                    )}
                    {(side.sections || []).map((section: any) => (
                      <div key={section.name} className="mb-3">
                        <div className="flex justify-between border-b py-1 font-medium">
                          <span>{section.name}</span>
                          <span>{money(section.totalPaise)}</span>
                        </div>
                        {section.rows.map((row: any, i: number) => (
                          <div
                            key={i}
                            className="flex justify-between py-0.5 pl-3 text-sm text-muted-foreground"
                          >
                            <span>
                              {row.name}
                              {row.groupName && row.groupName !== section.name
                                ? ` (${row.groupName})`
                                : ""}
                            </span>
                            <span>{money(row.amountPaise)}</span>
                          </div>
                        ))}
                      </div>
                    ))}
                    <div className="flex justify-between border-t pt-2 font-semibold">
                      <span>Total</span>
                      <span>{money(side.total)}</span>
                    </div>
                  </div>
                ))}
              </div>
              <Badge variant={data.balanced ? "default" : "destructive"}>
                {data.balanced
                  ? "Balanced"
                  : `Difference ${money(data.differencePaise)}`}
              </Badge>
            </div>
          ) : type === "cash-flow" ? (
            <div className="grid gap-3 md:grid-cols-4">
              <div>
                Opening
                <br />
                <strong>{money(data.openingCashPaise)}</strong>
              </div>
              <div>
                Net movement
                <br />
                <strong>{money(data.netMovementPaise)}</strong>
              </div>
              <div>
                Closing
                <br />
                <strong>{money(data.closingCashPaise)}</strong>
              </div>
              <div className="text-amber-700">{data.limitation}</div>
            </div>
          ) : type === "trial-balance" ? (
            <>
              <div className="mb-3 flex gap-4">
                <span>Total debit: {money(data.totalDebitPaise)}</span>
                <span>Total credit: {money(data.totalCreditPaise)}</span>
                <Badge variant={data.balanced ? "default" : "destructive"}>
                  {data.balanced
                    ? "Balanced"
                    : `Difference ${money(data.differencePaise)}`}
                </Badge>
              </div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Alias</TableHead>
                    <TableHead>Ledger</TableHead>
                    <TableHead>Opening Dr</TableHead>
                    <TableHead>Opening Cr</TableHead>
                    <TableHead>Period Dr</TableHead>
                    <TableHead>Period Cr</TableHead>
                    <TableHead>Closing Dr</TableHead>
                    <TableHead>Closing Cr</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row: any) => (
                    <TableRow key={row.ledgerAccountId}>
                      <TableCell>{row.alias || "—"}</TableCell>
                      <TableCell>{row.name}</TableCell>
                      <TableCell>{money(row.openingDebitPaise)}</TableCell>
                      <TableCell>{money(row.openingCreditPaise)}</TableCell>
                      <TableCell>{money(row.periodDebitPaise)}</TableCell>
                      <TableCell>{money(row.periodCreditPaise)}</TableCell>
                      <TableCell>{money(row.closingDebitPaise)}</TableCell>
                      <TableCell>{money(row.closingCreditPaise)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </>
          ) : !rows.length ? (
            <p className="text-muted-foreground">
              No posted accounting records found.
            </p>
          ) : (
            <>
              {data.openingPaise !== undefined && (
                <p className="mb-2 text-sm">
                  {data.ledgerName}: opening {money(data.openingPaise)} ·
                  closing {money(data.closingPaise)}
                </p>
              )}
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Voucher</TableHead>
                    <TableHead>Ledger/Reference</TableHead>
                    <TableHead>Debit</TableHead>
                    <TableHead>Credit</TableHead>
                    <TableHead>Balance/Value</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row: any, index: number) => (
                    <TableRow
                      key={
                        row.voucherId || row.ledgerAccountId || row._id || index
                      }
                    >
                      <TableCell>
                        {row.date
                          ? new Date(row.date).toLocaleDateString("en-IN")
                          : "—"}
                      </TableCell>
                      <TableCell>
                        {row.voucherNumber || row.voucherType || "—"}
                      </TableCell>
                      <TableCell>
                        {row.ledgerName ||
                          row.name ||
                          row.referenceNumber ||
                          row.productId?.productName ||
                          "—"}
                      </TableCell>
                      <TableCell>
                        {money(
                          row.debitPaise ||
                            row.totalDebitPaise ||
                            row.inventoryValuePaise,
                        )}
                      </TableCell>
                      <TableCell>
                        {money(row.creditPaise || row.totalCreditPaise)}
                      </TableCell>
                      <TableCell>
                        {money(
                          row.runningBalancePaise ||
                            row.totalValuePaise ||
                            row.closingDebitPaise ||
                            row.closingCreditPaise,
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
