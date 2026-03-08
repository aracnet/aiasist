import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Plus, Search, Users, Pencil, Trash2, Building2, User } from "lucide-react";
import type { Customer } from "@shared/schema";

function CustomerForm({ customer, onClose }: { customer?: Customer; onClose: () => void }) {
  const { toast } = useToast();
  const [type, setType] = useState(customer?.type || "corporate");
  const [name, setName] = useState(customer?.name || "");
  const [contactPerson, setContactPerson] = useState(customer?.contactPerson || "");
  const [email, setEmail] = useState(customer?.email || "");
  const [phone, setPhone] = useState(customer?.phone || "");
  const [address, setAddress] = useState(customer?.address || "");
  const [city, setCity] = useState(customer?.city || "");
  const [country, setCountry] = useState(customer?.country || "");
  const [postalCode, setPostalCode] = useState(customer?.postalCode || "");
  const [taxId, setTaxId] = useState(customer?.taxId || "");
  const [notes, setNotes] = useState(customer?.notes || "");

  const mutation = useMutation({
    mutationFn: async () => {
      const data = {
        type, name,
        contactPerson: contactPerson || null,
        email: email || null, phone: phone || null,
        address: address || null, city: city || null,
        country: country || null, postalCode: postalCode || null,
        taxId: taxId || null, notes: notes || null,
      };
      if (customer) {
        await apiRequest("PATCH", `/api/customers/${customer.id}`, data);
      } else {
        await apiRequest("POST", "/api/customers", data);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
      toast({ title: customer ? "Customer updated" : "Customer created" });
      onClose();
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  return (
    <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
      <div>
        <Label>Type</Label>
        <Select value={type} onValueChange={setType}>
          <SelectTrigger data-testid="select-customer-type"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="corporate">Corporate</SelectItem>
            <SelectItem value="individual">Individual</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div>
        <Label>{type === "corporate" ? "Company Name" : "Full Name"} *</Label>
        <Input value={name} onChange={e => setName(e.target.value)} placeholder={type === "corporate" ? "Company name" : "Full name"} data-testid="input-customer-name" />
      </div>
      {type === "corporate" && (
        <div>
          <Label>Contact Person</Label>
          <Input value={contactPerson} onChange={e => setContactPerson(e.target.value)} placeholder="Contact person" data-testid="input-customer-contact" />
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Email</Label>
          <Input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="email@example.com" data-testid="input-customer-email" />
        </div>
        <div>
          <Label>Phone</Label>
          <Input value={phone} onChange={e => setPhone(e.target.value)} placeholder="+90 555 123 4567" data-testid="input-customer-phone" />
        </div>
      </div>
      <div>
        <Label>Tax ID / VKN</Label>
        <Input value={taxId} onChange={e => setTaxId(e.target.value)} placeholder="Tax ID" data-testid="input-customer-taxid" />
      </div>
      <div>
        <Label>Address</Label>
        <Input value={address} onChange={e => setAddress(e.target.value)} placeholder="Full address" data-testid="input-customer-address" />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div>
          <Label>City</Label>
          <Input value={city} onChange={e => setCity(e.target.value)} placeholder="City" data-testid="input-customer-city" />
        </div>
        <div>
          <Label>Country</Label>
          <Input value={country} onChange={e => setCountry(e.target.value)} placeholder="Country" data-testid="input-customer-country" />
        </div>
        <div>
          <Label>Postal Code</Label>
          <Input value={postalCode} onChange={e => setPostalCode(e.target.value)} placeholder="Zip" data-testid="input-customer-postal" />
        </div>
      </div>
      <div>
        <Label>Notes</Label>
        <Textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Additional notes..." data-testid="input-customer-notes" />
      </div>

      <Button className="w-full" onClick={() => mutation.mutate()} disabled={!name || mutation.isPending} data-testid="button-save-customer">
        {mutation.isPending ? "Saving..." : (customer ? "Update Customer" : "Add Customer")}
      </Button>
    </div>
  );
}

export default function Customers() {
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editCustomer, setEditCustomer] = useState<Customer | undefined>();
  const { toast } = useToast();

  const { data: allCustomers, isLoading } = useQuery<Customer[]>({
    queryKey: ["/api/customers"],
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/customers/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/customers"] });
      toast({ title: "Customer deleted" });
    },
  });

  const filtered = (allCustomers || []).filter(c =>
    c.name.toLowerCase().includes(search.toLowerCase()) ||
    (c.contactPerson && c.contactPerson.toLowerCase().includes(search.toLowerCase())) ||
    (c.email && c.email.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="p-4 space-y-4 max-w-4xl mx-auto">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold" data-testid="text-customers-title">Customers</h1>
        <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) setEditCustomer(undefined); }}>
          <DialogTrigger asChild>
            <Button size="sm" data-testid="button-add-customer">
              <Plus className="w-4 h-4 mr-1" />
              Add
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg" aria-describedby={undefined}>
            <DialogHeader>
              <DialogTitle>{editCustomer ? "Edit Customer" : "New Customer"}</DialogTitle>
            </DialogHeader>
            <CustomerForm customer={editCustomer} onClose={() => { setDialogOpen(false); setEditCustomer(undefined); }} />
          </DialogContent>
        </Dialog>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          type="search"
          placeholder="Search customers..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="pl-9"
          data-testid="input-search-customers"
        />
      </div>

      {isLoading ? (
        <div className="space-y-2">{[1, 2, 3].map(i => <Skeleton key={i} className="h-20 w-full" />)}</div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center">
            <Users className="w-12 h-12 mx-auto mb-3 text-muted-foreground" />
            <p className="text-muted-foreground">No customers yet. Add your first customer!</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map(customer => (
            <Card key={customer.id}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {customer.type === "corporate" ? <Building2 className="w-4 h-4 text-muted-foreground flex-shrink-0" /> : <User className="w-4 h-4 text-muted-foreground flex-shrink-0" />}
                      <p className="font-medium" data-testid={`text-customer-name-${customer.id}`}>{customer.name}</p>
                      <Badge variant="secondary" className="text-xs">{customer.type === "corporate" ? "Corporate" : "Individual"}</Badge>
                    </div>
                    <div className="text-sm text-muted-foreground mt-1 flex flex-wrap gap-x-3">
                      {customer.contactPerson && <span>{customer.contactPerson}</span>}
                      {customer.email && <span>{customer.email}</span>}
                      {customer.phone && <span>{customer.phone}</span>}
                    </div>
                    {customer.address && (
                      <p className="text-xs text-muted-foreground mt-1">{[customer.address, customer.city, customer.country].filter(Boolean).join(", ")}</p>
                    )}
                  </div>
                  <div className="flex gap-1 flex-shrink-0">
                    <Button size="icon" variant="ghost" onClick={() => { setEditCustomer(customer); setDialogOpen(true); }} data-testid={`button-edit-customer-${customer.id}`}>
                      <Pencil className="w-4 h-4" />
                    </Button>
                    <Button size="icon" variant="ghost" onClick={() => { if (confirm("Delete this customer?")) deleteMutation.mutate(customer.id); }} data-testid={`button-delete-customer-${customer.id}`}>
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
