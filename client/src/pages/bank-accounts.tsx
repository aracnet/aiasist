import { useState } from "react";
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
import { Plus, Landmark, Pencil, Trash2, Star } from "lucide-react";
import type { BankAccount } from "@shared/schema";

function BankAccountForm({ account, onClose }: { account?: BankAccount; onClose: () => void }) {
  const { toast } = useToast();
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

  return (
    <div className="p-4 space-y-4 max-w-4xl mx-auto">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold" data-testid="text-bank-title">Bank Accounts</h1>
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

      {isLoading ? (
        <div className="space-y-2">{[1, 2].map(i => <Skeleton key={i} className="h-24 w-full" />)}</div>
      ) : (!accounts || accounts.length === 0) ? (
        <Card>
          <CardContent className="p-8 text-center">
            <Landmark className="w-12 h-12 mx-auto mb-3 text-muted-foreground" />
            <p className="text-muted-foreground">No bank accounts yet. Add your payment details!</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {accounts.map(acc => (
            <Card key={acc.id}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="font-medium" data-testid={`text-bank-name-${acc.id}`}>{acc.bankName}</p>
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
