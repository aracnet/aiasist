import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Plus, Landmark, Pencil, Trash2, Star, TrendingUp, TrendingDown, ChevronLeft, ChevronRight, Search } from "lucide-react";
import type { BankAccount, Transaction, AppSettings } from "@shared/schema";

type TransactionWithDetails = Transaction & {
  customerName?: string;
  bankAccountName?: string;
  documentNumber?: string;
};

function formatRatesAge(updatedAt: string | Date | null | undefined): string {
  if (!updatedAt) return "Configure rates in Settings to see an estimated total";
  const ts = new Date(updatedAt).getTime();
  if (isNaN(ts)) return "Configure rates in Settings to see an estimated total";
  const diffMs = Date.now() - ts;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Rates updated just now";
  if (mins < 60) return `Rates updated ${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Rates updated ${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `Rates updated ${days}d ago`;
}

function BankAccountForm({ account, onClose }: { account?: BankAccount; onClose: () => void }) {
  const { toast } = useToast();
  const [nickname, setNickname] = useState(account?.nickname || "");
  const [bankName, setBankName] = useState(account?.bankName || "");
  const [branchName, setBranchName] = useState(account?.branchName || "");
  const [iban, setIban] = useState(account?.iban || "");
  const [swiftCode, setSwiftCode] = useState(account?.swiftCode || "");
  const [accountNumber, setAccountNumber] = useState(account?.accountNumber || "");
  const [currency, setCurrency] = useState(account?.currency || "TRY");
  const [isDefault, setIsDefault] = useState(account?.isDefault || false);

  const mutation = useMutation({
    mutationFn: async () => {
      const data = {
        nickname: nickname || null,
        bankName, branchName: branchName || null,
        iban, swiftCode: swiftCode || null,
        accountNumber: accountNumber || null,
        currency, isDefault,
      };
      if (account) {
        await apiRequest("PATCH", `/api/bank-accounts/${account.id}`, data);
      } else {
        await apiRequest("POST", "/api/bank-accounts", data);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/bank-accounts"] });
      toast({ title: account ? "Account updated" : "Account created" });
      onClose();
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  return (
    <div className="space-y-4">
      <div>
        <Label>Nickname</Label>
        <Input value={nickname} onChange={e => setNickname(e.target.value)} placeholder="e.g. Main TRY Account" data-testid="input-finances-bank-nickname" />
      </div>
      <div>
        <Label>Bank Name *</Label>
        <Input value={bankName} onChange={e => setBankName(e.target.value)} placeholder="e.g. Ziraat Bankasi" data-testid="input-finances-bank-name" />
      </div>
      <div>
        <Label>Branch Name</Label>
        <Input value={branchName} onChange={e => setBranchName(e.target.value)} placeholder="Branch name" data-testid="input-finances-bank-branch" />
      </div>
      <div>
        <Label>IBAN *</Label>
        <Input value={iban} onChange={e => setIban(e.target.value.toUpperCase())} placeholder="TR00 0000 0000 0000 0000 0000 00" data-testid="input-finances-bank-iban" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>SWIFT Code</Label>
          <Input value={swiftCode} onChange={e => setSwiftCode(e.target.value.toUpperCase())} placeholder="TCZBTR2A" data-testid="input-finances-bank-swift" />
        </div>
        <div>
          <Label>Account Number</Label>
          <Input value={accountNumber} onChange={e => setAccountNumber(e.target.value)} placeholder="Account #" data-testid="input-finances-bank-accno" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Currency</Label>
          <Select value={currency} onValueChange={setCurrency}>
            <SelectTrigger data-testid="select-finances-bank-currency"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="TRY">TRY</SelectItem>
              <SelectItem value="USD">USD</SelectItem>
              <SelectItem value="EUR">EUR</SelectItem>
              <SelectItem value="GBP">GBP</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-end gap-2 pb-2">
          <Switch checked={isDefault} onCheckedChange={setIsDefault} id="finances-default-switch" data-testid="switch-finances-bank-default" />
          <Label htmlFor="finances-default-switch">Default Account</Label>
        </div>
      </div>
      <Button className="w-full" onClick={() => mutation.mutate()} disabled={!bankName || !iban || mutation.isPending} data-testid="button-save-finances-bank">
        {mutation.isPending ? "Saving..." : (account ? "Update Account" : "Add Account")}
      </Button>
    </div>
  );
}

const TYPE_LABELS: Record<string, { label: string; color: string }> = {
  INVOICE_ISSUED: { label: "Invoice Issued", color: "text-blue-600 dark:text-blue-400" },
  PAYMENT_RECEIVED: { label: "Payment Received", color: "text-emerald-600 dark:text-emerald-400" },
  REFUND_ISSUED: { label: "Refund Issued", color: "text-rose-600 dark:text-rose-400" },
};

const TX_PAGE_SIZE = 20;

export default function FinancesPage() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editAccount, setEditAccount] = useState<BankAccount | undefined>();
  const [txPage, setTxPage] = useState(1);
  const [txCurrency, setTxCurrency] = useState("all");
  const [txDateRange, setTxDateRange] = useState("all");
  const [txCustomFrom, setTxCustomFrom] = useState("");
  const [txCustomTo, setTxCustomTo] = useState("");
  const [txSearch, setTxSearch] = useState("");
  const [txType, setTxType] = useState("all");
  const { toast } = useToast();

  const { data: accounts = [], isLoading: accountsLoading } = useQuery<BankAccount[]>({
    queryKey: ["/api/bank-accounts"],
  });

  const { data: transactions = [], isLoading: txLoading } = useQuery<TransactionWithDetails[]>({
    queryKey: ["/api/transactions"],
  });

  const { data: settings } = useQuery<AppSettings>({
    queryKey: ["/api/settings"],
  });

  const defaultCurrency = settings?.defaultCurrency ?? "TRY";
  const exchangeRates: Record<string, number> = settings?.exchangeRates ?? {};

  const currencyTotals = accounts.reduce<Record<string, number>>((acc, account) => {
    const currency = account.currency;
    const balance = parseFloat(account.currentBalance);
    acc[currency] = (acc[currency] ?? 0) + balance;
    return acc;
  }, {});

  const hasMultipleCurrencies = Object.keys(currencyTotals).length > 1;
  const hasCurrencies = Object.keys(currencyTotals).length > 0;

  const allRatesAvailable = hasCurrencies && Object.keys(currencyTotals).every(
    c => c === defaultCurrency || exchangeRates[c] != null
  );

  const estimatedTotal = allRatesAvailable
    ? Object.entries(currencyTotals).reduce((sum, [currency, total]) => {
        if (currency === defaultCurrency) return sum + total;
        return sum + total * (exchangeRates[currency] ?? 1);
      }, 0)
    : null;

  const canEstimateTotal = hasMultipleCurrencies && allRatesAvailable && estimatedTotal !== null;

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/bank-accounts/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/bank-accounts"] });
      toast({ title: "Account deleted" });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  return (
    <div className="p-6 md:p-8 space-y-8 max-w-5xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold tracking-tight" data-testid="text-finances-title">Finances</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Bank accounts and transaction history</p>
      </div>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Landmark className="w-4 h-4" />
            Bank Accounts
          </h2>
          <Dialog open={dialogOpen} onOpenChange={open => { setDialogOpen(open); if (!open) setEditAccount(undefined); }}>
            <DialogTrigger asChild>
              <Button size="sm" data-testid="button-add-bank-account">
                <Plus className="w-4 h-4 mr-1" />
                Add Bank Account
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-md" aria-describedby={undefined}>
              <DialogHeader>
                <DialogTitle>{editAccount ? "Edit Bank Account" : "New Bank Account"}</DialogTitle>
              </DialogHeader>
              <BankAccountForm account={editAccount} onClose={() => { setDialogOpen(false); setEditAccount(undefined); }} />
            </DialogContent>
          </Dialog>
        </div>

        {accountsLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {[1, 2, 3].map(i => <Skeleton key={i} className="h-28 rounded-lg" />)}
          </div>
        ) : accounts.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center">
              <Landmark className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
              <p className="font-medium">No bank accounts yet</p>
              <p className="text-sm text-muted-foreground mt-1">Add a bank account to track balances and transactions.</p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {accounts.map(acc => (
              <Card key={acc.id} className="relative" data-testid={`card-bank-account-${acc.id}`}>
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {acc.isDefault && <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500 flex-shrink-0" />}
                        <p className="font-semibold text-sm truncate" data-testid={`text-finances-bank-name-${acc.id}`}>
                          {acc.nickname || acc.bankName}
                        </p>
                        <Badge variant="secondary" className="text-xs">{acc.currency}</Badge>
                      </div>
                      {acc.nickname && <p className="text-xs text-muted-foreground truncate">{acc.bankName}</p>}
                      <p className="text-xl font-bold mt-2 tabular-nums" data-testid={`text-finances-balance-${acc.id}`}>
                        {parseFloat(acc.currentBalance).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        <span className="text-sm font-normal text-muted-foreground ml-1">{acc.currency}</span>
                      </p>
                    </div>
                    <div className="flex gap-1 flex-shrink-0">
                      <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => { setEditAccount(acc); setDialogOpen(true); }} data-testid={`button-edit-finances-bank-${acc.id}`}>
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => { if (confirm("Delete this account?")) deleteMutation.mutate(acc.id); }} data-testid={`button-delete-finances-bank-${acc.id}`}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {hasCurrencies && (
          <div className="mt-4" data-testid="div-currency-summary">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
                  Balance Summary
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <div className="flex flex-wrap gap-x-8 gap-y-3 items-end">
                  {Object.entries(currencyTotals).map(([currency, total]) => (
                    <div key={currency} data-testid={`div-currency-total-${currency}`}>
                      <p className="text-xs text-muted-foreground mb-0.5">{currency} Total</p>
                      <p className="text-lg font-bold tabular-nums">
                        {total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        <span className="text-sm font-normal text-muted-foreground ml-1">{currency}</span>
                      </p>
                    </div>
                  ))}
                  {hasMultipleCurrencies && canEstimateTotal && (
                    <div className="border-l pl-8" data-testid="div-estimated-total">
                      <p className="text-xs text-muted-foreground mb-0.5">
                        Estimated Total ({defaultCurrency})
                      </p>
                      <p className="text-lg font-bold tabular-nums text-primary">
                        ≈ {(estimatedTotal as number).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        <span className="text-sm font-normal text-muted-foreground ml-1">{defaultCurrency}</span>
                      </p>
                    </div>
                  )}
                  {hasMultipleCurrencies && !canEstimateTotal && (
                    <div className="border-l pl-8" data-testid="div-estimated-total-unavailable">
                      <p className="text-xs text-muted-foreground mb-0.5">Estimated Total</p>
                      <p className="text-sm text-muted-foreground italic">
                        Configure exchange rates in Settings to see a total.
                      </p>
                    </div>
                  )}
                </div>
                {hasMultipleCurrencies && (
                  <p className="text-xs text-muted-foreground mt-3" data-testid="text-rates-updated">
                    {formatRatesAge(settings?.exchangeRatesUpdatedAt)}
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </section>

      <section className="space-y-4">
        {(() => {
          const availableCurrencies = Array.from(new Set(transactions.map(tx => tx.currency))).sort();
          const effectiveCurrency = txCurrency !== "all" && !availableCurrencies.includes(txCurrency) ? "all" : txCurrency;

          const now = new Date();
          const startOfDay = (d: Date) => { const r = new Date(d); r.setHours(0, 0, 0, 0); return r; };
          const getDateBounds = (): { from: Date | null; to: Date | null } => {
            if (txDateRange === "last30") {
              const from = new Date(now); from.setDate(from.getDate() - 30); return { from: startOfDay(from), to: null };
            }
            if (txDateRange === "thisMonth") {
              return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: null };
            }
            if (txDateRange === "last3months") {
              const from = new Date(now); from.setMonth(from.getMonth() - 3); return { from: startOfDay(from), to: null };
            }
            if (txDateRange === "thisYear") {
              return { from: new Date(now.getFullYear(), 0, 1), to: null };
            }
            if (txDateRange === "custom") {
              const from = txCustomFrom ? startOfDay(new Date(txCustomFrom)) : null;
              const to = txCustomTo ? new Date(new Date(txCustomTo).setHours(23, 59, 59, 999)) : null;
              return { from, to };
            }
            return { from: null, to: null };
          };
          const { from: dateFrom, to: dateTo } = getDateBounds();

          const searchTerm = txSearch.trim().toLowerCase();
          const filtered = transactions.filter(tx => {
            if (effectiveCurrency !== "all" && tx.currency !== effectiveCurrency) return false;
            const txDate = new Date(tx.date);
            if (dateFrom && txDate < dateFrom) return false;
            if (dateTo && txDate > dateTo) return false;
            if (searchTerm) {
              const matchesCustomer = tx.customerName?.toLowerCase().includes(searchTerm);
              const matchesDoc = tx.documentNumber?.toLowerCase().includes(searchTerm);
              if (!matchesCustomer && !matchesDoc) return false;
            }
            if (txType !== "all" && tx.type !== txType) return false;
            return true;
          });

          const anyFilterActive = effectiveCurrency !== "all" || txDateRange !== "all" || !!searchTerm || txType !== "all";

          return (
            <>
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-4">
                  <h2 className="text-base font-semibold">All Transactions</h2>
                  {filtered.length > 0 && (
                    <p className="text-sm text-muted-foreground whitespace-nowrap" data-testid="text-tx-count">
                      {filtered.length} transaction{filtered.length !== 1 ? "s" : ""}
                    </p>
                  )}
                </div>
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
                  <Input
                    className="h-8 pl-8 text-sm"
                    placeholder="Search by customer name or document number…"
                    value={txSearch}
                    onChange={e => { setTxSearch(e.target.value); setTxPage(1); }}
                    data-testid="input-tx-search"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    value={txDateRange}
                    onValueChange={val => { setTxDateRange(val); setTxPage(1); }}
                  >
                    <SelectTrigger className="h-8 w-[150px] text-sm" data-testid="select-tx-date-range">
                      <SelectValue placeholder="All time" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All time</SelectItem>
                      <SelectItem value="last30">Last 30 days</SelectItem>
                      <SelectItem value="thisMonth">This month</SelectItem>
                      <SelectItem value="last3months">Last 3 months</SelectItem>
                      <SelectItem value="thisYear">This year</SelectItem>
                      <SelectItem value="custom">Custom range</SelectItem>
                    </SelectContent>
                  </Select>
                  {txDateRange === "custom" && (
                    <>
                      <Input
                        type="date"
                        className="h-8 w-[140px] text-sm"
                        value={txCustomFrom}
                        onChange={e => { setTxCustomFrom(e.target.value); setTxPage(1); }}
                        data-testid="input-tx-date-from"
                      />
                      <span className="text-sm text-muted-foreground">to</span>
                      <Input
                        type="date"
                        className="h-8 w-[140px] text-sm"
                        value={txCustomTo}
                        onChange={e => { setTxCustomTo(e.target.value); setTxPage(1); }}
                        data-testid="input-tx-date-to"
                      />
                    </>
                  )}
                  <Select
                    value={txType}
                    onValueChange={val => { setTxType(val); setTxPage(1); }}
                  >
                    <SelectTrigger className="h-8 w-[170px] text-sm" data-testid="select-tx-type">
                      <SelectValue placeholder="All types" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All types</SelectItem>
                      {Object.entries(TYPE_LABELS).map(([key, { label }]) => (
                        <SelectItem key={key} value={key}>{label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {availableCurrencies.length > 0 && (
                    <Select
                      value={effectiveCurrency}
                      onValueChange={val => { setTxCurrency(val); setTxPage(1); }}
                    >
                      <SelectTrigger className="h-8 w-[140px] text-sm" data-testid="select-tx-currency">
                        <SelectValue placeholder="All currencies" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All currencies</SelectItem>
                        {availableCurrencies.map(c => (
                          <SelectItem key={c} value={c}>{c}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  {anyFilterActive && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 text-xs text-muted-foreground"
                      onClick={() => { setTxDateRange("all"); setTxCurrency("all"); setTxCustomFrom(""); setTxCustomTo(""); setTxSearch(""); setTxType("all"); setTxPage(1); }}
                      data-testid="button-clear-tx-filters"
                    >
                      Clear filters
                    </Button>
                  )}
                </div>
              </div>

        {txLoading ? (
          <div className="space-y-2">{[1, 2, 3, 4, 5].map(i => <Skeleton key={i} className="h-12 w-full" />)}</div>
        ) : filtered.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center">
              <p className="text-muted-foreground">
                {transactions.length === 0 ? "No transactions recorded yet." : "No transactions match the selected filters."}
              </p>
            </CardContent>
          </Card>
        ) : (() => {
          const sorted = [...filtered].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
          const totalPages = Math.ceil(sorted.length / TX_PAGE_SIZE);
          const safePage = Math.min(txPage, totalPages);
          const paginated = sorted.slice((safePage - 1) * TX_PAGE_SIZE, safePage * TX_PAGE_SIZE);
          return (
            <>
              <Card>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/40">
                        <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Date</th>
                        <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Customer</th>
                        <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Type</th>
                        <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Linked Doc</th>
                        <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Bank Account</th>
                        <th className="px-4 py-2.5 text-right font-medium text-muted-foreground">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginated.map(tx => {
                        const typeInfo = TYPE_LABELS[tx.type] || { label: tx.type, color: "text-foreground" };
                        const isCredit = tx.type === "PAYMENT_RECEIVED";
                        const isDebit = tx.type === "REFUND_ISSUED";
                        return (
                          <tr key={tx.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors" data-testid={`row-transaction-${tx.id}`}>
                            <td className="px-4 py-2.5 text-muted-foreground whitespace-nowrap">
                              {new Date(tx.date).toLocaleDateString()}
                            </td>
                            <td className="px-4 py-2.5">
                              {tx.customerName || <span className="text-muted-foreground">—</span>}
                            </td>
                            <td className="px-4 py-2.5">
                              <div className={`flex items-center gap-1 ${typeInfo.color}`}>
                                {isCredit && <TrendingUp className="w-3.5 h-3.5" />}
                                {isDebit && <TrendingDown className="w-3.5 h-3.5" />}
                                <span className="text-xs font-medium">{typeInfo.label}</span>
                              </div>
                            </td>
                            <td className="px-4 py-2.5 text-muted-foreground text-xs">
                              {tx.documentNumber || (tx.documentId ? `#${tx.documentId}` : "—")}
                            </td>
                            <td className="px-4 py-2.5 text-muted-foreground text-xs">
                              {tx.bankAccountName || (tx.bankAccountId ? `#${tx.bankAccountId}` : "—")}
                            </td>
                            <td className={`px-4 py-2.5 text-right font-medium tabular-nums ${isCredit ? "text-emerald-600 dark:text-emerald-400" : isDebit ? "text-rose-600 dark:text-rose-400" : ""}`}>
                              {isDebit ? "-" : isCredit ? "+" : ""}
                              {parseFloat(tx.amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              <span className="text-xs text-muted-foreground ml-1">{tx.currency}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-1" data-testid="div-tx-pagination">
                  <p className="text-sm text-muted-foreground">
                    Page {safePage} of {totalPages} &middot; {filtered.length} transactions
                  </p>
                  <div className="flex gap-1">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 px-2"
                      onClick={() => setTxPage(p => Math.max(1, p - 1))}
                      disabled={safePage <= 1}
                      data-testid="button-tx-prev"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 px-2"
                      onClick={() => setTxPage(p => Math.min(totalPages, p + 1))}
                      disabled={safePage >= totalPages}
                      data-testid="button-tx-next"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              )}
            </>
          );
        })()}
            </>
          );
        })()}
      </section>
    </div>
  );
}
