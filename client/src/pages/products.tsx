import { useState, useRef, useMemo } from "react";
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
import { Plus, Search, Package, Pencil, Trash2, Upload, X, ImageIcon, ArrowUpDown, ExternalLink, Tag, Lock } from "lucide-react";
import { useCan } from "@/hooks/use-can";
import type { Product, AppSettings } from "@shared/schema";

const COUNTRIES = [
  "Turkey", "China", "Germany", "USA", "Italy", "France", "Japan", "South Korea",
  "India", "UK", "Netherlands", "Spain", "Taiwan", "Brazil", "Vietnam",
];

const STOCK_UNITS = ["Adet", "Metre", "Set", "Kg", "Litre", "Paket", "Kutu", "Palet", "Ton", "M2", "M3"];

type SortField = "name" | "price" | "stock" | "created";
type SortDir = "asc" | "desc";

function ProductForm({ product, onClose }: { product?: Product; onClose: () => void }) {
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  // FLS gating: hide cost inputs from roles that cannot view product cost
  // (Sales Rep). Backend strips writes, but the UI should also not surface
  // the controls so the form matches what the role is actually able to do.
  const { canViewField } = useCan();
  const canSeeCost = canViewField("products", "unit_cost");
  const [name, setName] = useState(product?.name || "");
  const [description, setDescription] = useState(product?.description || "");
  const [sku, setSku] = useState(product?.sku || "");
  const [hsCode, setHsCode] = useState(product?.hsCode || "");
  const [imageUrl, setImageUrl] = useState(product?.imageUrl || "");
  const [productUrl, setProductUrl] = useState(product?.productUrl || "");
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
  const [tags, setTags] = useState<string[]>(product?.tags || []);
  const [costPrice, setCostPrice] = useState(product?.costPrice ? Number(product.costPrice) : 0);
  const [costCurrency, setCostCurrency] = useState(product?.costCurrency || "TRY");

  const { data: settings } = useQuery<AppSettings>({ queryKey: ["/api/settings"] });
  const taxTypes = settings?.taxTypes || ["KDV %1", "KDV %10", "KDV %18", "KDV %20", "Stopaj %10", "Stopaj %20", "Tax Free"];
  const productTags = settings?.productTags || [];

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
        imageUrl: imageUrl || null, productUrl: productUrl || null,
        listPrice: listPrice.toFixed(3), priceCurrency, taxType,
        stockQuantity, minStockQuantity, stockUnit,
        width: width || null, height: height || null, depth: depth || null, dimensionUnit,
        netWeight: netWeight || null, grossWeight: grossWeight || null, weightUnit,
        originCountry: originCountry || null,
        tags,
        // Only send cost fields if the role can view/edit them — otherwise
        // omit so the backend's stripFlsForWrite doesn't even need to act.
        ...(canSeeCost
          ? {
              costPrice: costPrice > 0 ? costPrice.toFixed(3) : null,
              costCurrency,
            }
          : {}),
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
      <div>
        <Label>Product URL</Label>
        <Input value={productUrl} onChange={e => setProductUrl(e.target.value)} placeholder="https://example.com/product" data-testid="input-product-url" />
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
              {taxTypes.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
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
      {canSeeCost && (
        <div className="grid grid-cols-2 gap-3" data-testid="row-product-cost-fields">
          <div>
            <Label>Cost Price</Label>
            <Input type="number" step="0.001" value={costPrice} onChange={e => setCostPrice(Number(e.target.value))} min={0} data-testid="input-product-cost" placeholder="0" />
          </div>
          <div>
            <Label>Cost Currency</Label>
            <Select value={costCurrency} onValueChange={setCostCurrency}>
              <SelectTrigger data-testid="select-product-cost-currency"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="TRY">TRY</SelectItem>
                <SelectItem value="USD">USD</SelectItem>
                <SelectItem value="EUR">EUR</SelectItem>
                <SelectItem value="GBP">GBP</SelectItem>
                <SelectItem value="AED">AED</SelectItem>
                <SelectItem value="SAR">SAR</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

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

      {productTags.length > 0 && (
        <div>
          <Label>Tags</Label>
          <div className="flex flex-wrap gap-1.5 mt-1.5">
            {productTags.map((tag) => {
              const selected = tags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setTags(selected ? tags.filter(t => t !== tag) : [...tags, tag])}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium border transition-all duration-150 ${selected ? "bg-primary text-primary-foreground border-primary" : "bg-background text-muted-foreground border-border hover:border-primary/50"}`}
                  data-testid={`tag-toggle-${tag}`}
                >
                  <Tag className="w-2.5 h-2.5" />
                  {tag}
                </button>
              );
            })}
          </div>
        </div>
      )}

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

function StockIndicator({ quantity, minQuantity }: { quantity: number; minQuantity: number }) {
  if (minQuantity <= 0) return null;
  if (quantity <= 0) {
    return <span className="inline-block w-3 h-3 rounded-full bg-red-500 flex-shrink-0" title="Out of stock" data-testid="indicator-stock-critical" />;
  }
  if (quantity < minQuantity) {
    return <span className="inline-block w-3 h-3 rounded-full bg-red-500 flex-shrink-0" title="Below minimum stock" data-testid="indicator-stock-critical" />;
  }
  if (quantity === minQuantity) {
    return <span className="inline-block w-3 h-3 rounded-full bg-yellow-500 flex-shrink-0" title="At minimum stock level" data-testid="indicator-stock-warning" />;
  }
  return null;
}

export default function Products() {
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editProduct, setEditProduct] = useState<Product | undefined>();
  const [sortField, setSortField] = useState<SortField>("created");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [filterCurrency, setFilterCurrency] = useState("all");
  const [filterStock, setFilterStock] = useState("all");
  const [filterTag, setFilterTag] = useState("all");
  const { toast } = useToast();
  const { canViewField, can } = useCan();
  const canSeeProductCost = canViewField("products", "unit_cost");
  const canCreateProduct = can("products", "create");
  const canEditProduct = can("products", "edit");
  const canDeleteProduct = can("products", "delete");

  const { data: allProducts, isLoading } = useQuery<Product[]>({
    queryKey: ["/api/products"],
  });

  const { data: settings } = useQuery<AppSettings>({ queryKey: ["/api/settings"] });
  const productTags = settings?.productTags || [];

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

  const filtered = useMemo(() => {
    let list = allProducts || [];

    if (search) {
      const q = search.toLowerCase();
      list = list.filter(p =>
        p.name.toLowerCase().includes(q) ||
        (p.sku && p.sku.toLowerCase().includes(q)) ||
        (p.hsCode && p.hsCode.includes(search))
      );
    }

    if (filterCurrency !== "all") {
      list = list.filter(p => p.priceCurrency === filterCurrency);
    }

    if (filterStock === "low") {
      list = list.filter(p => p.minStockQuantity > 0 && p.stockQuantity <= p.minStockQuantity);
    } else if (filterStock === "instock") {
      list = list.filter(p => p.stockQuantity > 0);
    } else if (filterStock === "outofstock") {
      list = list.filter(p => p.stockQuantity <= 0);
    }

    if (filterTag !== "all") {
      list = list.filter(p => (p.tags || []).includes(filterTag));
    }

    list = [...list].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case "name": cmp = a.name.localeCompare(b.name); break;
        case "price": cmp = Number(a.listPrice) - Number(b.listPrice); break;
        case "stock": cmp = a.stockQuantity - b.stockQuantity; break;
        case "created": cmp = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(); break;
      }
      return sortDir === "asc" ? cmp : -cmp;
    });

    return list;
  }, [allProducts, search, filterCurrency, filterStock, filterTag, sortField, sortDir]);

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
          <h1 className="text-2xl font-bold tracking-tight" data-testid="text-products-title">Products & Services</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Your product catalog and inventory</p>
        </div>
        <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) setEditProduct(undefined); }}>
          {/*
            Hide the Add button entirely for roles without products.create
            (e.g. Sales Rep). Edit dialogs still open via per-row buttons,
            which are independently gated below.
          */}
          {(canCreateProduct || (editProduct && canEditProduct)) && (
            <DialogTrigger asChild>
              <Button size="sm" data-testid="button-add-product">
                <Plus className="w-4 h-4 mr-1" />
                Add
              </Button>
            </DialogTrigger>
          )}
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

      <div className="flex flex-wrap gap-2 items-center">
        <Select value={filterCurrency} onValueChange={setFilterCurrency}>
          <SelectTrigger className="w-32 h-8 text-xs" data-testid="filter-currency">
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

        <Select value={filterStock} onValueChange={setFilterStock}>
          <SelectTrigger className="w-32 h-8 text-xs" data-testid="filter-stock">
            <SelectValue placeholder="Stock" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Stock</SelectItem>
            <SelectItem value="low">Low Stock</SelectItem>
            <SelectItem value="instock">In Stock</SelectItem>
            <SelectItem value="outofstock">Out of Stock</SelectItem>
          </SelectContent>
        </Select>

        {productTags.length > 0 && (
          <Select value={filterTag} onValueChange={setFilterTag}>
            <SelectTrigger className="w-36 h-8 text-xs" data-testid="filter-tag">
              <Tag className="w-3 h-3 mr-1 text-muted-foreground" />
              <SelectValue placeholder="All Tags" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Tags</SelectItem>
              {productTags.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
            </SelectContent>
          </Select>
        )}

        <div className="flex gap-1 ml-auto">
          {(["name", "price", "stock", "created"] as SortField[]).map(f => (
            <Button
              key={f}
              variant={sortField === f ? "default" : "ghost"}
              size="sm"
              className="h-8 text-xs px-2"
              onClick={() => toggleSort(f)}
              data-testid={`sort-${f}`}
            >
              {f === "created" ? "Date" : f.charAt(0).toUpperCase() + f.slice(1)}
              {sortField === f && <ArrowUpDown className="w-3 h-3 ml-1" />}
            </Button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-2.5">{[1, 2, 3].map(i => <Skeleton key={i} className="h-24 w-full rounded-lg" />)}</div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center">
            <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
              <Package className="w-7 h-7 text-muted-foreground" />
            </div>
            <p className="font-medium mb-1">No products found</p>
            <p className="text-sm text-muted-foreground">Add your first product or service.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {filtered.map(product => (
            <Card key={product.id} className="transition-all duration-200 hover:shadow-md">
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
                      <StockIndicator quantity={product.stockQuantity} minQuantity={product.minStockQuantity} />
                      {product.productUrl && /^https?:\/\//i.test(product.productUrl) && (
                        <a href={product.productUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                    <div className="text-sm text-muted-foreground mt-1 flex flex-wrap gap-x-3 gap-y-0">
                      <span>{Number(product.listPrice).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 3 })} {product.priceCurrency}</span>
                      {product.costPrice != null && Number(product.costPrice) > 0 && canSeeProductCost && (
                        <span className="text-emerald-600 dark:text-emerald-400">Cost: {Number(product.costPrice).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 3 })} {product.costCurrency}</span>
                      )}
                      {product.costPrice != null && Number(product.costPrice) > 0 && canSeeProductCost === false && (
                        <span className="text-muted-foreground inline-flex items-center gap-1" data-testid={`text-product-cost-masked-${product.id}`}>
                          <Lock className="w-3 h-3" /> Cost
                        </span>
                      )}
                      <span>Stock: {product.stockQuantity} {product.stockUnit}</span>
                      {product.originCountry && product.originCountry !== "none" && <span>Origin: {product.originCountry}</span>}
                      {product.taxType && <span>{product.taxType}</span>}
                    </div>
                    {product.tags && product.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {product.tags.map(tag => (
                          <span key={tag} className="inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-medium bg-primary/10 text-primary" data-testid={`tag-${tag}-${product.id}`}>
                            <Tag className="w-2.5 h-2.5" />
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                    {product.description && (
                      <p className="text-sm text-muted-foreground mt-1 line-clamp-1">{product.description}</p>
                    )}
                  </div>
                  <div className="flex gap-1 flex-shrink-0">
                    {canEditProduct && (
                      <Button size="icon" variant="ghost" onClick={() => { setEditProduct(product); setDialogOpen(true); }} data-testid={`button-edit-product-${product.id}`}>
                        <Pencil className="w-4 h-4" />
                      </Button>
                    )}
                    {canDeleteProduct && (
                      <Button size="icon" variant="ghost" onClick={() => { if (confirm("Delete this product?")) deleteMutation.mutate(product.id); }} data-testid={`button-delete-product-${product.id}`}>
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    )}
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
