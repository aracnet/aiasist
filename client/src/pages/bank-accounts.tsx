import { useState, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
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
import { Plus, Landmark, Pencil, Trash2, Star, Search, ArrowUpDown } from "lucide-react";
import type { BankAccount } from "@shared/schema";

type SortField = "name" | "currency" | "created";
type SortDir = "asc" | "desc";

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
        <Input value={nickname} onChange={e => setNickname(e.target.value)} placeholder="e.g. Main TRY Account" data-testid="input-bank-nickname" />
      </div>
      <div>
        <Label>Bank Name *</Label>
        <Input value={bankName} onChange={e => setBankName(e.target.value)} placeholder="e.g. Ziraat Bankasi" data-testid="input-bank-name" />
      </div>
      <div>
        <Label>Branch Name</Label>
        <Input value={branchName} onChange={e => setBranchName(e.target.value)} placeholder="Branch name" data-testid="input-bank-branch" />
      </div>
      <div>
        <Label>IBAN *</Label>
        <Input value={iban} onChange={e => setIban(e.target.value.toUpperCase())} placeholder="TR00 0000 0000 0000 0000 0000 00" data-testid="input-bank-iban" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>SWIFT Code</Label>
          <Input value={swiftCode} onChange={e => setSwiftCode(e.target.value.toUpperCase())} placeholder="TCZBTR2A" data-testid="input-bank-swift" />
        </div>
        <div>
          <Label>Account Number</Label>
          <Input value={accountNumber} onChange={e => setAccountNumber(e.target.value)} placeholder="Account #" data-testid="input-bank-accno" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Currency</Label>
          <Select value={currency} onValueChange={setCurrency}>
            <SelectTrigger data-testid="select-bank-currency"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="TRY">TRY</SelectItem>
              <SelectItem value="USD">USD</SelectItem>
              <SelectItem value="EUR">EUR</SelectItem>
              <SelectItem value="GBP">GBP</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-end gap-2 pb-2">
          <Switch checked={isDefault} onCheckedChange={setIsDefault} id="default-switch" data-testid="switch-bank-default" />
          <Label htmlFor="default-switch">Default Account</Label>
        </div>
      </div>

      <Button className="w-full" onClick={() => mutation.mutate()} disabled={!bankName || !iban || mutation.isPending} data-testid="button-save-bank">
        {mutation.isPending ? "Saving..." : (account ? "Update Account" : "Add Account")}
      </Button>
    </div>
  );
}

export default function BankAccounts() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editAccount, setEditAccount] = useState<BankAccount | undefined>();
  const [search, setSearch] = useState("");
  const [sortField, setSortField] = useState<SortField>("name");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [filterCurrency, setFilterCurrency] = useState("all");
  const { toast } = useToast();

  const { data: accounts, isLoading } = useQuery<BankAccount[]>({
    queryKey: ["/api/bank-accounts"],
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/bank-accounts/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/bank-accounts"] });
      toast({ title: "Account deleted" });
    },
  });

  const filtered = useMemo(() => {
    let list = accounts || [];

    if (search) {
      const q = search.toLowerCase();
      list = list.filter(a =>
        a.bankName.toLowerCase().includes(q) ||
        (a.nickname && a.nickname.toLowerCase().includes(q)) ||
        a.iban.toLowerCase().includes(q) ||
        (a.branchName && a.branchName.toLowerCase().includes(q))
      );
    }

    if (filterCurrency !== "all") {
      list = list.filter(a => a.currency === filterCurrency);
    }

    list = [...list].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case "name": cmp = a.bankName.localeCompare(b.bankName); break;
        case "currency": cmp = a.currency.localeCompare(b.currency); break;
        case "created": cmp = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(); break;
      }
      return sortDir === "asc" ? cmp : -cmp;
    });

    return list;
  }, [accounts, search, filterCurrency, sortField, sortDir]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortDir("asc");
    }
  };

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" data-testid="text-bank-title">Bank Accounts</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Payment information for your invoices</p>
        </div>
        <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) setEditAccount(undefined); }}>
          <DialogTrigger asChild>
            <Button size="sm" data-testid="button-add-bank">
              <Plus className="w-4 h-4 mr-1" />
              Add
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-md" aria-describedby={undefined}>
            <DialogHeader>
              <DialogTitle>{editAccount ? "Edit Account" : "New Bank Account"}</DialogTitle>
            </DialogHeader>
            <BankAccountForm account={editAccount} onClose={() => { setDialogOpen(false); setEditAccount(undefined); }} />
          </DialogContent>
        </Dialog>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          type="search"
          placeholder="Search bank accounts..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="pl-9"
          data-testid="input-search-banks"
        />
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        <Select value={filterCurrency} onValueChange={setFilterCurrency}>
          <SelectTrigger className="w-32 h-8 text-xs" data-testid="filter-bank-currency">
            <SelectValue placeholder="Currency" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Currencies</SelectItem>
            <SelectItem value="TRY">TRY</SelectItem>
            <SelectItem value="USD">USD</SelectItem>
            <SelectItem value="EUR">EUR</SelectItem>
            <SelectItem value="GBP">GBP</SelectItem>
          </SelectContent>
        </Select>

        <div className="flex gap-1 ml-auto">
          {(["name", "currency", "created"] as SortField[]).map(f => (
            <Button
              key={f}
              variant={sortField === f ? "default" : "ghost"}
              size="sm"
              className="h-8 text-xs px-2"
              onClick={() => toggleSort(f)}
              data-testid={`sort-bank-${f}`}
            >
              {f === "created" ? "Date" : f.charAt(0).toUpperCase() + f.slice(1)}
              {sortField === f && <ArrowUpDown className="w-3 h-3 ml-1" />}
            </Button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-2.5">{[1, 2].map(i => <Skeleton key={i} className="h-24 w-full rounded-lg" />)}</div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center">
            <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
              <Landmark className="w-7 h-7 text-muted-foreground" />
            </div>
            <p className="font-medium mb-1">No bank accounts found</p>
            <p className="text-sm text-muted-foreground">Add a bank account to include payment info in your documents.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {filtered.map(acc => (
            <Card key={acc.id} className="transition-all duration-200 hover:shadow-md">
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {acc.nickname && <p className="font-medium text-primary" data-testid={`text-bank-nickname-${acc.id}`}>{acc.nickname}</p>}
                      <p className={acc.nickname ? "text-sm text-muted-foreground" : "font-medium"} data-testid={`text-bank-name-${acc.id}`}>{acc.bankName}</p>
                      {acc.isDefault && <Badge variant="default" className="text-xs"><Star className="w-3 h-3 mr-1" />Default</Badge>}
                      <Badge variant="secondary" className="text-xs">{acc.currency}</Badge>
                    </div>
                    {acc.branchName && <p className="text-sm text-muted-foreground">{acc.branchName}</p>}
                    <p className="text-sm font-mono mt-1" data-testid={`text-bank-iban-${acc.id}`}>{acc.iban}</p>
                    <div className="text-xs text-muted-foreground flex gap-3 mt-1">
                      {acc.swiftCode && <span>SWIFT: {acc.swiftCode}</span>}
                      {acc.accountNumber && <span>Acc: {acc.accountNumber}</span>}
                    </div>
                  </div>
                  <div className="flex gap-1 flex-shrink-0">
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => { setEditAccount(acc); setDialogOpen(true); }}
                      data-testid={`button-edit-bank-${acc.id}`}
                    >
                      <Pencil className="w-4 h-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => { if (confirm("Delete this account?")) deleteMutation.mutate(acc.id); }}
                      data-testid={`button-delete-bank-${acc.id}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
