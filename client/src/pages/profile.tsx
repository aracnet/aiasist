import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Building2, Upload, Save, X } from "lucide-react";
import type { CompanyProfile } from "@shared/schema";

export default function Profile() {
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  const { data: profile, isLoading } = useQuery<CompanyProfile | null>({
    queryKey: ["/api/profile"],
  });

  const [companyName, setCompanyName] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [taxId, setTaxId] = useState("");
  const [logoUrl, setLogoUrl] = useState("");

  useEffect(() => {
    if (profile) {
      setCompanyName(profile.companyName || "");
      setAddress(profile.address || "");
      setCity(profile.city || "");
      setCountry(profile.country || "");
      setPostalCode(profile.postalCode || "");
      setPhone(profile.phone || "");
      setEmail(profile.email || "");
      setWebsite(profile.website || "");
      setTaxId(profile.taxId || "");
      setLogoUrl(profile.logoUrl || "");
    }
  }, [profile]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/profile", {
        companyName,
        address: address || null,
        city: city || null,
        country: country || null,
        postalCode: postalCode || null,
        phone: phone || null,
        email: email || null,
        website: website || null,
        taxId: taxId || null,
        logoUrl: logoUrl || null,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile"] });
      toast({ title: "Profile saved" });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast({ title: "File too large", description: "Max 2MB", variant: "destructive" });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setLogoUrl(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  if (isLoading) {
    return (
      <div className="p-4 max-w-4xl mx-auto space-y-4">
        <h1 className="text-2xl font-bold">Company Profile</h1>
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  return (
    <div className="p-4 space-y-4 max-w-4xl mx-auto pb-8">
      <h1 className="text-2xl font-bold" data-testid="text-profile-title">Company Profile</h1>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Logo</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-4">
            {logoUrl ? (
              <div className="relative">
                <img src={logoUrl} alt="Company logo" className="h-20 w-auto max-w-[200px] object-contain border rounded-md p-1" data-testid="img-logo" />
                <Button
                  size="icon"
                  variant="ghost"
                  className="absolute -top-2 -right-2 h-6 w-6 rounded-full bg-destructive text-destructive-foreground"
                  onClick={() => setLogoUrl("")}
                  data-testid="button-remove-logo"
                >
                  <X className="w-3 h-3" />
                </Button>
              </div>
            ) : (
              <div className="h-20 w-32 border-2 border-dashed rounded-md flex items-center justify-center text-muted-foreground">
                <Building2 className="w-8 h-8" />
              </div>
            )}
            <div>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
              <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} data-testid="button-upload-logo">
                <Upload className="w-4 h-4 mr-1" />
                Upload Logo
              </Button>
              <p className="text-xs text-muted-foreground mt-1">PNG, JPG - Max 2MB</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Company Information</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <Label>Company Name *</Label>
            <Input value={companyName} onChange={e => setCompanyName(e.target.value)} placeholder="Your company name" data-testid="input-company-name" />
          </div>
          <div>
            <Label>Tax ID / VKN</Label>
            <Input value={taxId} onChange={e => setTaxId(e.target.value)} placeholder="Tax ID" data-testid="input-tax-id" />
          </div>
          <div>
            <Label>Address</Label>
            <Input value={address} onChange={e => setAddress(e.target.value)} placeholder="Full address" data-testid="input-address" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label>City</Label>
              <Input value={city} onChange={e => setCity(e.target.value)} placeholder="City" data-testid="input-city" />
            </div>
            <div>
              <Label>Country</Label>
              <Input value={country} onChange={e => setCountry(e.target.value)} placeholder="Country" data-testid="input-country" />
            </div>
            <div>
              <Label>Postal Code</Label>
              <Input value={postalCode} onChange={e => setPostalCode(e.target.value)} placeholder="Zip" data-testid="input-postal" />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Contact Details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Phone</Label>
              <Input value={phone} onChange={e => setPhone(e.target.value)} placeholder="+90 212 123 4567" data-testid="input-profile-phone" />
            </div>
            <div>
              <Label>Email</Label>
              <Input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="info@company.com" data-testid="input-profile-email" />
            </div>
          </div>
          <div>
            <Label>Website</Label>
            <Input value={website} onChange={e => setWebsite(e.target.value)} placeholder="https://www.company.com" data-testid="input-website" />
          </div>
        </CardContent>
      </Card>

      <Button
        className="w-full"
        onClick={() => saveMutation.mutate()}
        disabled={!companyName || saveMutation.isPending}
        data-testid="button-save-profile"
      >
        <Save className="w-4 h-4 mr-1" />
        {saveMutation.isPending ? "Saving..." : "Save Profile"}
      </Button>
    </div>
  );
}
