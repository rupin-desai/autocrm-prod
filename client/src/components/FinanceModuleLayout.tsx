import {
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  Link2,
  ChartNoAxesCombined,
  ClipboardList,
  FileText,
  Package,
  Receipt,
  Settings,
  Smartphone,
  Wallet,
} from "lucide-react";
import { Link, useLocation, useSearch } from "wouter";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import type { ComponentType, ReactNode } from "react";

export interface FinanceNavItem {
  title: string;
  url: string;
  icon: ComponentType<{ className?: string }>;
}

export interface FinanceNavSection {
  slug: string;
  title: string;
  items: FinanceNavItem[];
}

// Client-approved finance menu. Other accounting pages still exist and open by direct link.
export const financeSections: FinanceNavSection[] = [
  {
    slug: "vouchers",
    title: "Vouchers",
    items: [
      { title: "Sales Voucher", url: "/accounting/sales", icon: Receipt },
      {
        title: "Purchase Voucher",
        url: "/accounting/purchase/bills",
        icon: FileText,
      },
      {
        title: "Debit Note Voucher",
        url: "/accounting/inventory/purchase-returns",
        icon: Receipt,
      },
      {
        title: "Credit Note Voucher",
        url: "/accounting/inventory/sales-returns",
        icon: Receipt,
      },
      {
        title: "Contra Voucher",
        url: "/accounting/vouchers?type=contra",
        icon: ArrowLeftRight,
      },
      {
        title: "Journal Voucher",
        url: "/accounting/vouchers?type=journal",
        icon: BookOpen,
      },
      {
        title: "Payment Voucher",
        url: "/accounting/vouchers?type=payment",
        icon: Wallet,
      },
      {
        title: "Supplier Payments",
        url: "/accounting/purchase/payments",
        icon: Wallet,
      },
    ],
  },
  {
    slug: "reports",
    title: "Books & Reports",
    items: [
      {
        title: "Balance Sheet",
        url: "/accounting/reports?type=balance-sheet",
        icon: BarChart3,
      },
      {
        title: "Profit & Loss Account",
        url: "/accounting/reports?type=profit-loss",
        icon: ChartNoAxesCombined,
      },
      {
        title: "Ledger Book",
        url: "/accounting/reports?type=general-ledger",
        icon: BookOpen,
      },
      {
        title: "Cash Book",
        url: "/accounting/reports?type=cash-book",
        icon: Wallet,
      },
      {
        title: "Bank Book",
        url: "/accounting/reports?type=bank-book",
        icon: Building2,
      },
      { title: "Bank Receipts", url: "/accounting/upi", icon: Smartphone },
      {
        title: "Day Book",
        url: "/accounting/reports?type=day-book",
        icon: Calendar,
      },
      { title: "Trial Balance", url: "/accounting/reports?type=trial-balance", icon: BarChart3 },
      { title: "Sales Register", url: "/accounting/reports?type=register-sales", icon: Receipt },
      { title: "Purchase Register", url: "/accounting/reports?type=register-purchase", icon: Receipt },
      { title: "Receipt Register", url: "/accounting/reports?type=register-receipts", icon: Receipt },
      { title: "Payment Register", url: "/accounting/reports?type=register-payments", icon: Receipt },
      { title: "All Vouchers Register", url: "/accounting/reports?type=register-all", icon: Receipt },
      {
        title: "Stock Query",
        url: "/accounting/stock-query",
        icon: Package,
      },
    ],
  },
  {
    slug: "setup",
    title: "Setup",
    items: [
      { title: "Companies", url: "/accounting/companies", icon: Building2 },
      {
        title: "Financial Years",
        url: "/accounting/financial-years",
        icon: Calendar,
      },
      {
        title: "Account Groups",
        url: "/accounting/account-groups",
        icon: FileText,
      },
      {
        title: "Suppliers",
        url: "/accounting/purchase/suppliers",
        icon: Building2,
      },
      { title: "Ledgers", url: "/accounting/ledgers", icon: BookOpen },
      {
        title: "Sales Mappings",
        url: "/accounting/sales-mappings",
        icon: Link2,
      },
      {
        title: "Purchase Mappings",
        url: "/accounting/purchase/mappings",
        icon: Link2,
      },
      {
        title: "Reconciliation",
        url: "/accounting/reconciliation",
        icon: ClipboardList,
      },
      {
        title: "Opening Balances",
        url: "/accounting/opening-balances",
        icon: ClipboardList,
      },
      {
        title: "Accounting Settings",
        url: "/accounting/settings",
        icon: Settings,
      },
    ],
  },
];

// Menu links may carry ?type=...; match path always, and the query when the link has one.
export function isFinanceItemActive(itemUrl: string, location: string, search: string) {
  const [path, query] = itemUrl.split("?");
  return path === location && (!query || search.replace(/^\?/, "") === query);
}

export function FinanceModuleLayout({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const search = useSearch();
  const pathname = location;
  const isActive = (url: string) => isFinanceItemActive(url, pathname, search);
  const selectedSectionSlug =
    new URLSearchParams(search).get("section") || financeSections[0].slug;
  const activeItem = financeSections
    .flatMap((section) => section.items)
    .find((item) => isActive(item.url));
  const activeSection = financeSections.find(
    (section) =>
      section.slug === selectedSectionSlug ||
      section.items.some((item) => isActive(item.url)),
  );
  const section = activeSection || financeSections[0];
  const sectionHref = `/accounting?section=${section.slug}`;

  return (
    <div className="min-h-[calc(100vh-7rem)]">
      <Breadcrumb className="mb-4">
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link href="/accounting?section=vouchers">Finance</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            {activeItem ? (
              <BreadcrumbLink asChild>
                <Link href={sectionHref}>{section.title}</Link>
              </BreadcrumbLink>
            ) : (
              <BreadcrumbPage>{section.title}</BreadcrumbPage>
            )}
          </BreadcrumbItem>
          {activeItem && (
            <>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage>{activeItem.title}</BreadcrumbPage>
              </BreadcrumbItem>
            </>
          )}
        </BreadcrumbList>
      </Breadcrumb>
      {children}
    </div>
  );
}
