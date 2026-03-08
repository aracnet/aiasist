import { useState, useRef } from "react";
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
import { Plus, Search, Package, Pencil, Trash2, AlertTriangle, Upload, X, ImageIcon } from "lucide-react";
import type { Product } from "@shared/schema";

const COUNTRIES = [
  "Turkey", "China", "Germany", "USA", "Italy", "France", "Japan", "South Korea",
  "India", "UK", "Netherlands", "Spain", "Taiwan", "Brazil", "Vietnam",
];

const STOCK_UNITS = ["Adet", "Metre", "Set", "Kg", "Litre", "Paket", "Kutu", "Palet", "Ton", "M2", "M3"];

function ProductForm({ product, onClose }: { product?: Product; onClose: () => void }) {
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(product?.name || "");
  const [description, setDescription] = useState(product?.description || "");
  const [sku, setSku] = useState(product?.sku || "");
  const [hsCode, setHsCode] = useState(product?.hsCode || "");
  const [imageUrl, setImageUrl] = useState(product?.imageUrl || "");
  const [listPrice, setListPrice] = useState(product ? Number(product.listPrice) : 0);
  const [priceCurrency, setPriceCurrency] = useState(product?.priceCurrency || "TRY");
  const [taxType, setTaxType] = useState(product?.taxType || "KDV %18");
  const [stockQuantity, setStockQuantity] = useState(product?.stockQuantity || 0);
  const [minStockQuantity, setMinStockQuantity] = useState(product?.minStockQuantity || 0);
  const [stockUnit, setStockUnit] = useState(product?.stockUnit || "Adet");
  const [width, setWidth] = useState(product?.width || 0);
  const [height, setHeight] = useState(product?.height || 0);
  const [depth, setDepth] = useState(product?.depth || 0);
  const [dimensionUnit, setDimensionUnit] = useState(product?.dimensionUnit || "cm");
  const [netWeight, setNetWeight] = useState(product?.netWeight || 0);
  const [grossWeight, setGrossWeight] = useState(product?.grossWeight || 0);
  const [weightUnit, setWeightUnit] = useState(product?.weightUnit || "kg");
  const [originCountry, setOriginCountry] = useState(product?.originCountry || "");

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast({ title: "File too large", description: "Max 2MB", variant: "destructive" });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setImageUrl(reader.result as string);
    reader.readAsDataURL(file);
  };

  const mutation = useMutation({
    mutationFn: async () => {
      const data = {
        name, description: description || null, sku: sku || null, hsCode: hsCode || null,
        imageUrl: imageUrl || null,
        listPrice: listPrice.toFixed(3), priceCurrency, taxType,
        stockQuantity, minStockQuantity, stockUnit,
        width: width || null, height: height || null, depth: depth || null, dimensionUnit,
        netWeight: netWeight || null, grossWeight: grossWeight || null, weightUnit,
        originCountry: originCountry || null,
      };
      if (product) {
        await apiRequest("PATCH", `/api/products/${product.id}`, data);
      } else {
        await apiRequest("POST", "/api/products", data);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/products"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
      toast({ title: product ? "Product updated" : "Product created" });
      onClose();
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  return (
    <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
      <div className="flex items-center gap-3">
        {imageUrl ? (
          <div className="relative flex-shrink-0">
            <img src={imageUrl} alt="" className="h-16 w-16 object-cover rounded-md border" />
            <Button size="icon" variant="ghost" className="absolute -top-2 -right-2 h-5 w-5 rounded-full bg-destructive text-destructive-foreground" onClick={() => setImageUrl("")}>
              <X className="w-3 h-3" />
            </Button>
          </div>
        ) : (
          <div className="h-16 w-16 border-2 border-dashed rounded-md flex items-center justify-center text-muted-foreground flex-shrink-0">
            <ImageIcon className="w-6 h-6" />
          </div>
        )}
        <div>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
          <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} data-testid="button-upload-product-image">
            <Upload className="w-4 h-4 mr-1" />
            Image
          </Button>
          <p className="text-xs text-muted-foreground mt-1">Max 2MB</p>
        </div>
      </div>

      <div>
        <Label>Name *</Label>
        <Input value={name} onChange={e => setName(e.target.value)} placeholder="Product / Service name" data-testid="input-product-name" />
      </div>
      <div>
        <Label>Description</Label>
        <Textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="Product description..." data-testid="input-product-desc" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>SKU (Stock Code)</Label>
          <Input value={sku} onChange={e => setSku(e.target.value)} placeholder="e.g. PRD-001" data-testid="input-product-sku" />
        </div>
        <div>
          <Label>HS Code (GTIP)</Label>
          <Input value={hsCode} onChange={e => setHsCode(e.target.value)} placeholder="e.g. 8471.30" data-testid="input-product-hscode" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Tax Type</Label>
          <Select value={taxType} onValueChange={setTaxType}>
            <SelectTrigger data-testid="select-product-tax"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="KDV %1">KDV %1</SelectItem>
              <SelectItem value="KDV %10">KDV %10</SelectItem>
              <SelectItem value="KDV %18">KDV %18</SelectItem>
              <SelectItem value="KDV %20">KDV %20</SelectItem>
              <SelectItem value="Stopaj %10">Stopaj %10</SelectItem>
              <SelectItem value="Stopaj %20">Stopaj %20</SelectItem>
              <SelectItem value="Tax Free">Tax Free</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Stock Unit</Label>
          <Select value={stockUnit} onValueChange={setStockUnit}>
            <SelectTrigger data-testid="select-stock-unit"><SelectValue /></SelectTrigger>
            <SelectContent>
              {STOCK_UNITS.map(u => <SelectItem key={u} value={u}>{u}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>List Price *</Label>
          <Input type="number" step="0.001" value={listPrice} onChange={e => setListPrice(Number(e.target.value))} min={0} data-testid="input-product-price" />
        </div>
        <div>
          <Label>Currency</Label>
          <Select value={priceCurrency} onValueChange={setPriceCurrency}>
            <SelectTrigger data-testid="select-product-currency"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="TRY">TRY</SelectItem>
              <SelectItem value="USD">USD</SelectItem>
              <SelectItem value="EUR">EUR</SelectItem>
              <SelectItem value="GBP">GBP</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Stock Quantity</Label>
          <Input type="number" value={stockQuantity} onChange={e => setStockQuantity(Number(e.target.value))} min={0} data-testid="input-product-stock" />
        </div>
        <div>
          <Label>Min Stock (Alert)</Label>
          <Input type="number" value={minStockQuantity} onChange={e => setMinStockQuantity(Number(e.target.value))} min={0} data-testid="input-product-minstock" />
        </div>
      </div>

      <p className="text-sm font-medium text-muted-foreground pt-2 border-t">Logistics</p>
      <div className="grid grid-cols-4 gap-2">
        <div>
          <Label>Width</Label>
          <Input type="number" value={width} onChange={e => setWidth(Number(e.target.value))} min={0} data-testid="input-product-width" />
        </div>
        <div>
          <Label>Height</Label>
          <Input type="number" value={height} onChange={e => setHeight(Number(e.target.value))} min={0} data-testid="input-product-height" />
        </div>
        <div>
          <Label>Depth</Label>
          <Input type="number" value={depth} onChange={e => setDepth(Number(e.target.value))} min={0} data-testid="input-product-depth" />
        </div>
        <div>
          <Label>Unit</Label>
          <Select value={dimensionUnit} onValueChange={setDimensionUnit}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="cm">cm</SelectItem>
              <SelectItem value="mm">mm</SelectItem>
              <SelectItem value="m">m</SelectItem>
              <SelectItem value="in">in</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div>
          <Label>Net Weight</Label>
          <Input type="number" value={netWeight} onChange={e => setNetWeight(Number(e.target.value))} min={0} data-testid="input-product-netweight" />
        </div>
        <div>
          <Label>Gross Weight</Label>
          <Input type="number" value={grossWeight} onChange={e => setGrossWeight(Number(e.target.value))} min={0} data-testid="input-product-grossweight" />
        </div>
        <div>
          <Label>Unit</Label>
          <Select value={weightUnit} onValueChange={setWeightUnit}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="kg">kg</SelectItem>
              <SelectItem value="g">g</SelectItem>
              <SelectItem value="lb">lb</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div>
        <Label>Origin Country</Label>
        <Select value={originCountry} onValueChange={setOriginCountry}>
          <SelectTrigger data-testid="select-product-origin"><SelectValue placeholder="Select country" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="none">-- None --</SelectItem>
            {COUNTRIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <Button className="w-full" onClick={() => mutation.mutate()} disabled={!name || listPrice <= 0 || mutation.isPending} data-testid="button-save-product">
        {mutation.isPending ? "Saving..." : (product ? "Update Product" : "Create Product")}
      </Button>
    </div>
  );
}

export default function Products() {
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editProduct, setEditProduct] = useState<Product | undefined>();
  const { toast } = useToast();

  const { data: allProducts, isLoading } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/products/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/products"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/stats"] });
      toast({ title: "Product deleted" });
    },
  });

  const filtered = (allProducts || []).filter(p =>
    p.name.toLowerCase().includes(search.toLowerCase()) ||
    (p.sku && p.sku.toLowerCase().includes(search.toLowerCase())) ||
    (p.hsCode && p.hsCode.includes(search))
  );

  return (
    <div className="p-4 space-y-4 max-w-4xl mx-auto">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold" data-testid="text-products-title">Products & Services</h1>
        <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) setEditProduct(undefined); }}>
          <DialogTrigger asChild>
            <Button size="sm" data-testid="button-add-product">
              <Plus className="w-4 h-4 mr-1" />
              Add
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg" aria-describedby={undefined}>
            <DialogHeader>
              <DialogTitle>{editProduct ? "Edit Product" : "New Product / Service"}</DialogTitle>
            </DialogHeader>
            <ProductForm product={editProduct} onClose={() => { setDialogOpen(false); setEditProduct(undefined); }} />
          </DialogContent>
        </Dialog>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          type="search"
          placeholder="Search products, SKU, HS codes..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="pl-9"
          data-testid="input-search-products"
        />
      </div>

      {isLoading ? (
        <div className="space-y-2">{[1, 2, 3].map(i => <Skeleton key={i} className="h-24 w-full" />)}</div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center">
            <Package className="w-12 h-12 mx-auto mb-3 text-muted-foreground" />
            <p className="text-muted-foreground">No products yet. Add your first product or service!</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map(product => {
            const isLowStock = product.minStockQuantity > 0 && product.stockQuantity <= product.minStockQuantity;
            return (
              <Card key={product.id}>
                <CardContent className="p-4">
                  <div className="flex items-start gap-3">
                    {product.imageUrl ? (
                      <img src={product.imageUrl} alt="" className="h-12 w-12 object-cover rounded-md border flex-shrink-0" />
                    ) : (
                      <div className="h-12 w-12 rounded-md border bg-muted flex items-center justify-center flex-shrink-0">
                        <Package className="w-5 h-5 text-muted-foreground" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-medium" data-testid={`text-product-name-${product.id}`}>{product.name}</p>
                        {product.sku && <Badge variant="outline" className="text-xs font-mono">{product.sku}</Badge>}
                        {product.hsCode && <Badge variant="secondary" className="text-xs">HS: {product.hsCode}</Badge>}
                        {isLowStock && (
                          <Badge variant="destructive" className="text-xs">
                            <AlertTriangle className="w-3 h-3 mr-1" />
                            Low Stock
                          </Badge>
                        )}
                      </div>
                      <div className="text-sm text-muted-foreground mt-1 flex flex-wrap gap-x-3 gap-y-0">
                        <span>{Number(product.listPrice).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 3 })} {product.priceCurrency}</span>
                        <span>Stock: {product.stockQuantity} {product.stockUnit}</span>
                        {product.originCountry && product.originCountry !== "none" && <span>Origin: {product.originCountry}</span>}
                        {product.taxType && <span>{product.taxType}</span>}
                      </div>
                      {product.description && (
                        <p className="text-sm text-muted-foreground mt-1 line-clamp-1">{product.description}</p>
                      )}
                    </div>
                    <div className="flex gap-1 flex-shrink-0">
                      <Button size="icon" variant="ghost" onClick={() => { setEditProduct(product); setDialogOpen(true); }} data-testid={`button-edit-product-${product.id}`}>
                        <Pencil className="w-4 h-4" />
                      </Button>
                      <Button size="icon" variant="ghost" onClick={() => { if (confirm("Delete this product?")) deleteMutation.mutate(product.id); }} data-testid={`button-delete-product-${product.id}`}>
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
