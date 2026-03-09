import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Save, Plus, X, Tag, Coins, Receipt, Package } from "lucide-react";
import type { AppSettings } from "@shared/schema";

export default function Settings() {
  const { toast } = useToast();
  const [taxTypes, setTaxTypes] = useState<string[]>([]);
  const [defaultCurrency, setDefaultCurrency] = useState("TRY");
  const [customerTags, setCustomerTags] = useState<string[]>([]);
  const [productTags, setProductTags] = useState<string[]>([]);
  const [newTaxType, setNewTaxType] = useState("");
  const [newTag, setNewTag] = useState("");
  const [newProductTag, setNewProductTag] = useState("");

  const { data: settings, isLoading } = useQuery<AppSettings>({
    queryKey: ["/api/settings"],
  });

  useEffect(() => {
    if (settings) {
      setTaxTypes(settings.taxTypes || []);
      setDefaultCurrency(settings.defaultCurrency || "TRY");
      setCustomerTags(settings.customerTags || []);
      setProductTags(settings.productTags || []);
    }
  }, [settings]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/settings", {
        taxTypes,
        defaultCurrency,
        customerTags,
        productTags,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/settings"] });
      toast({ title: "Settings saved" });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const addTaxType = () => {
    const trimmed = newTaxType.trim();
    if (trimmed && !taxTypes.includes(trimmed)) {
      setTaxTypes([...taxTypes, trimmed]);
      setNewTaxType("");
    }
  };

  const removeTaxType = (t: string) => {
    setTaxTypes(taxTypes.filter(x => x !== t));
  };

  const addTag = () => {
    const trimmed = newTag.trim();
    if (trimmed && !customerTags.includes(trimmed)) {
      setCustomerTags([...customerTags, trimmed]);
      setNewTag("");
    }
  };

  const removeTag = (t: string) => {
    setCustomerTags(customerTags.filter(x => x !== t));
  };

  const addProductTag = () => {
    const trimmed = newProductTag.trim();
    if (trimmed && !productTags.includes(trimmed)) {
      setProductTags([...productTags, trimmed]);
      setNewProductTag("");
    }
  };

  const removeProductTag = (t: string) => {
    setProductTags(productTags.filter(x => x !== t));
  };

  if (isLoading) {
    return <div className="p-4 max-w-2xl mx-auto space-y-4"><Skeleton className="h-64 w-full" /></div>;
  }

  return (
    <div className="p-4 space-y-4 max-w-2xl mx-auto">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold" data-testid="text-settings-title">Settings</h1>
        <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending} data-testid="button-save-settings">
          <Save className="w-4 h-4 mr-1" />
          {saveMutation.isPending ? "Saving..." : "Save"}
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Receipt className="w-5 h-5" />
            Tax Types
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">Define the tax types available when creating products and quotes.</p>
          <div className="flex flex-wrap gap-2">
            {taxTypes.map(t => (
              <Badge key={t} variant="secondary" className="text-sm py-1 px-2 gap-1">
                {t}
                <button onClick={() => removeTaxType(t)} className="ml-1 hover:text-destructive" data-testid={`button-remove-tax-${t.replace(/\s/g, "-")}`}>
                  <X className="w-3 h-3" />
                </button>
              </Badge>
            ))}
          </div>
          <div className="flex gap-2">
            <Input
              value={newTaxType}
              onChange={e => setNewTaxType(e.target.value)}
              placeholder="e.g. KDV %8"
              onKeyDown={e => e.key === "Enter" && addTaxType()}
              data-testid="input-new-tax-type"
            />
            <Button variant="outline" size="sm" onClick={addTaxType} disabled={!newTaxType.trim()} data-testid="button-add-tax-type">
              <Plus className="w-4 h-4" />
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Coins className="w-5 h-5" />
            Default Currency
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground mb-3">The default currency used for new products and quotes.</p>
          <Select value={defaultCurrency} onValueChange={setDefaultCurrency}>
            <SelectTrigger className="w-40" data-testid="select-default-currency">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="TRY">TRY - Turkish Lira</SelectItem>
              <SelectItem value="USD">USD - US Dollar</SelectItem>
              <SelectItem value="EUR">EUR - Euro</SelectItem>
              <SelectItem value="GBP">GBP - British Pound</SelectItem>
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Tag className="w-5 h-5" />
            Customer Tags
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">Define tags you can assign to customers for categorization.</p>
          <div className="flex flex-wrap gap-2">
            {customerTags.map(t => (
              <Badge key={t} variant="outline" className="text-sm py-1 px-2 gap-1">
                {t}
                <button onClick={() => removeTag(t)} className="ml-1 hover:text-destructive" data-testid={`button-remove-tag-${t.replace(/\s/g, "-")}`}>
                  <X className="w-3 h-3" />
                </button>
              </Badge>
            ))}
            {customerTags.length === 0 && (
              <p className="text-sm text-muted-foreground">No tags defined yet.</p>
            )}
          </div>
          <div className="flex gap-2">
            <Input
              value={newTag}
              onChange={e => setNewTag(e.target.value)}
              placeholder="e.g. VIP, Wholesale, Retail"
              onKeyDown={e => e.key === "Enter" && addTag()}
              data-testid="input-new-tag"
            />
            <Button variant="outline" size="sm" onClick={addTag} disabled={!newTag.trim()} data-testid="button-add-tag">
              <Plus className="w-4 h-4" />
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Package className="w-5 h-5" />
            Product Tags
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">Define tags you can assign to products for categorization.</p>
          <div className="flex flex-wrap gap-2">
            {productTags.map(t => (
              <Badge key={t} variant="outline" className="text-sm py-1 px-2 gap-1">
                {t}
                <button onClick={() => removeProductTag(t)} className="ml-1 hover:text-destructive" data-testid={`button-remove-product-tag-${t.replace(/\s/g, "-")}`}>
                  <X className="w-3 h-3" />
                </button>
              </Badge>
            ))}
            {productTags.length === 0 && (
              <p className="text-sm text-muted-foreground">No product tags defined yet.</p>
            )}
          </div>
          <div className="flex gap-2">
            <Input
              value={newProductTag}
              onChange={e => setNewProductTag(e.target.value)}
              placeholder="e.g. Featured, New Arrival, Clearance"
              onKeyDown={e => e.key === "Enter" && addProductTag()}
              data-testid="input-new-product-tag"
            />
            <Button variant="outline" size="sm" onClick={addProductTag} disabled={!newProductTag.trim()} data-testid="button-add-product-tag">
              <Plus className="w-4 h-4" />
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
