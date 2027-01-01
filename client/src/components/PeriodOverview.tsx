import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useLocation } from "wouter";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  PeriodFilter,
  periodToQuery,
  type PeriodValue,
} from "@/components/PeriodFilter";
import { EmptyState } from "@/components/PageShell";
import { MoneyBook, useMoney } from "@/components/MoneyBook";
import { cn } from "@/lib/utils";
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  CreditCard,
  IndianRupee,
  Scale,
  ShoppingCart,
  Smartphone,
  Users,
  Wallet,
} from "lucide-react";

// Requirement 4: date/period-wise dashboard figures and customer analytics.
// Everything below reads from one resolved window, so changing the date,
// month, year or range updates every figure together.

const money = (n: number) =>
  `₹${(Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

const localDay = (iso: string) => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

function Delta({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined) return null;
  const up = value >= 0;
  return (
    <span
      className={`inline-flex items-center text-xs ${up ? "text-green-600" : "text-red-600"}`}
    >
      {up ? (
        <ArrowUpRight className="h-3 w-3" />
      ) : (
        <ArrowDownRight className="h-3 w-3" />
      )}
      {Math.abs(value)}%
    </span>
  );
}

export function PeriodOverview() {
  const [, setLocation] = useLocation();
  const [period, setPeriod] = useState<PeriodValue>({ period: "today" });

  const qs = useMemo(() => periodToQuery(period), [period]);

  const { data, isLoading } = useQuery<any>({
    queryKey: ["/api/dashboard/period", qs],
    queryFn: async () => {
      const res = await fetch(`/api/dashboard/period?${qs}&compare=true`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to load dashboard data");
      return res.json();
    },
    staleTime: 0,
    refetchInterval: 30_000,
  });

  const { data: analytics } = useQuery<any>({
    queryKey: ["/api/dashboard/customer-analytics", qs],
    queryFn: async () => {
      const res = await fetch(`/api/dashboard/customer-analytics?${qs}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to load customer analytics");
      return res.json();
    },
    staleTime: 0,
    refetchInterval: 30_000,
  });

  // The overview is worked out by the server from sales, bank receipts, unpaid bills and expenses.
  const { data: book, isLoading: bookLoading } = useMoney(qs);
  const ov = book?.overview;
  const row = (
    label: string,
    value: number,
    opts: {
      bold?: boolean;
      sub?: boolean;
      testid?: string;
      onClick?: () => void;
    } = {},
  ) => (
    <div
      key={label}
      onClick={opts.onClick}
      data-testid={opts.testid}
      className={cn(
        "flex items-center justify-between gap-4 border-b border-border/50 py-2 last:border-0",
        opts.sub && "pl-4 text-sm",
        opts.bold && "text-lg font-semibold",
        opts.onClick && "cursor-pointer hover:text-primary",
      )}
    >
      <span className={cn(!opts.bold && "text-muted-foreground")}>{label}</span>
      <span className="tabular-nums">{money(value)}</span>
    </div>
  );

  const series = useMemo(() => {
    const added = analytics?.series?.added || [];
    const visited = analytics?.series?.visited || [];
    const buckets = Array.from(
      new Set([...added, ...visited].map((r: any) => r.bucket)),
    ).sort();
    return buckets.map((b) => ({
      bucket: b,
      added: added.find((r: any) => r.bucket === b)?.count || 0,
      visited: visited.find((r: any) => r.bucket === b)?.count || 0,
    }));
  }, [analytics]);

  // Open the customer list already filtered to this period's window.
  const registrationLink = data?.range
    ? `/registration-dashboard?from=${localDay(data.range.from)}&to=${localDay(data.range.to)}`
    : "/registration-dashboard";

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <CardTitle className="text-lg">Business Overview</CardTitle>
            <p className="text-sm text-muted-foreground mt-0.5">
              {data?.range?.label || "Loading..."}
            </p>
          </div>
          <PeriodFilter value={period} onChange={setPeriod} />
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        {isLoading || bookLoading ? (
          <Skeleton className="h-[220px] w-full rounded-lg" />
        ) : ov ? (
          <div
            className="max-w-xl rounded-lg border p-4"
            data-testid="business-overview"
          >
            {row("Total Sales", ov.totalSales, {
              bold: true,
              testid: "overview-sales",
            })}
            {ov.banks.length === 0 && (
              <div className="py-2 pl-4 text-sm text-muted-foreground">
                No bank receipts in this period
              </div>
            )}
            {ov.banks.map((b: any) => row(b.name, b.amount, { sub: true }))}
            {row("Pending (unpaid bills)", ov.pending, {
              testid: "overview-pending",
              onClick: () => setLocation("/invoices"),
            })}
            {row("Expenses", ov.expenses, {
              testid: "overview-expenses",
              onClick: () => setLocation("/expenses"),
            })}
            <div className="mt-2 rounded-md bg-muted/50 px-3">
              {row("Cash (sales − banks − pending − expenses)", ov.cash, {
                bold: true,
                testid: "overview-cash",
              })}
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            The business overview is shown to the Admin, Manager and Cashier.
          </p>
        )}

        <MoneyBook qs={qs} />

        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-lg border p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-medium">
                Customers added vs visited
              </h3>
              <Badge variant="outline" className="text-xs">
                by {analytics?.groupBy || "day"}
              </Badge>
            </div>
            {series.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No customer activity"
                description="Nothing was recorded in this period. Try a wider date range."
                className="h-[220px] py-0"
              />
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={series}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    className="stroke-muted"
                  />
                  <XAxis dataKey="bucket" fontSize={11} />
                  <YAxis allowDecimals={false} fontSize={11} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="added"
                    name="Added"
                    stroke="#0ea5e9"
                    strokeWidth={2}
                  />
                  <Line
                    type="monotone"
                    dataKey="visited"
                    name="Visited"
                    stroke="#22c55e"
                    strokeWidth={2}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="rounded-lg border p-4 space-y-3">
            <h3 className="text-sm font-medium">In this period</h3>
            <div className="space-y-2 text-sm">
              {[
                {
                  label: "Customers added",
                  value: data?.customers?.added ?? 0,
                  to: registrationLink,
                },
                {
                  label: "Customers visited",
                  value: data?.customers?.visited ?? 0,
                  to: "/visits",
                },
                { label: "Verified", value: analytics?.totals?.verified ?? 0 },
                {
                  label: "Unverified",
                  value: analytics?.totals?.unverified ?? 0,
                },
                {
                  label: "Service visits",
                  value: data?.services?.total ?? 0,
                  to: "/visits",
                },
                {
                  label: "Inquiries",
                  value: data?.inquiries?.count ?? 0,
                  to: "/inquiries",
                },
                {
                  label: "Quotations",
                  value: data?.quotations?.count ?? 0,
                  to: "/quotations",
                },
                {
                  label: "Advances",
                  value: money(data?.advances?.amount ?? 0),
                  to: "/advance-payments",
                },
                {
                  label: "Open warranty items",
                  value: data?.warranties?.open ?? 0,
                  to: "/warranty-claims",
                },
              ].map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between border-b border-border/50 pb-1.5 last:border-0 last:pb-0"
                >
                  <span className="text-muted-foreground">{row.label}</span>
                  {row.to ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 px-2 font-semibold tabular-nums hover:text-primary"
                      onClick={() => setLocation(row.to!)}
                    >
                      {row.value}
                    </Button>
                  ) : (
                    <span className="font-semibold tabular-nums">
                      {row.value}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {(analytics?.byReferralSource?.length ?? 0) > 0 && (
          <div className="rounded-lg border p-4">
            <h3 className="text-sm font-medium mb-3">How they found us</h3>
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={analytics.byReferralSource}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis dataKey="source" fontSize={11} />
                <YAxis allowDecimals={false} fontSize={11} />
                <Tooltip />
                <Bar
                  dataKey="count"
                  name="Customers"
                  fill="#8b5cf6"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
