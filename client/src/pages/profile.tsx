import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Textarea } from "@/components/ui/textarea";
import { User, Save, Lock, Mail, Eye, EyeOff, Send } from "lucide-react";

export default function Profile() {
  const { toast } = useToast();

  const { data: user, isLoading } = useQuery<{ id: number; email: string; name: string }>({
    queryKey: ["/api/auth/me"],
  });

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState("587");
  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [smtpFrom, setSmtpFrom] = useState("");
  const [emailSignature, setEmailSignature] = useState("");
  const [showSmtpPass, setShowSmtpPass] = useState(false);
  const [smtpPassSet, setSmtpPassSet] = useState(false);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setEmail(user.email);
    }
  }, [user]);

  const { data: smtpData, isLoading: smtpLoading } = useQuery<{
    smtpHost: string;
    smtpPort: number;
    smtpUser: string;
    smtpFrom: string;
    smtpPassSet: boolean;
    emailSignature: string;
  }>({
    queryKey: ["/api/profile/smtp"],
  });

  useEffect(() => {
    if (smtpData) {
      setSmtpHost(smtpData.smtpHost || "");
      setSmtpPort(String(smtpData.smtpPort || 587));
      setSmtpUser(smtpData.smtpUser || "");
      setSmtpFrom(smtpData.smtpFrom || "");
      setSmtpPassSet(smtpData.smtpPassSet);
      setEmailSignature(smtpData.emailSignature || "");
    }
  }, [smtpData]);

  const updateMutation = useMutation({
    mutationFn: async (data: Record<string, string>) => {
      const res = await apiRequest("PATCH", "/api/auth/me", data);
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
      toast({ title: "Profile updated" });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message.replace(/^\d+:\s*/, ""), variant: "destructive" });
    },
  });

  const smtpMutation = useMutation({
    mutationFn: async (data: Record<string, string | number>) => {
      const res = await apiRequest("PATCH", "/api/profile/smtp", data);
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/profile/smtp"] });
      toast({ title: "SMTP settings saved" });
      setSmtpPass("");
      setSmtpPassSet(true);
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message.replace(/^\d+:\s*/, ""), variant: "destructive" });
    },
  });

  const testSmtpMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/profile/smtp/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
      });
      const text = await res.text();
      let json: { error?: string; success?: boolean } | null = null;
      try { json = JSON.parse(text); } catch { }
      if (json === null) throw new Error("Unexpected server response. Please try again.");
      if (!res.ok) throw new Error(json.error || `Server error (${res.status})`);
      return json;
    },
    onSuccess: () => {
      toast({ title: "Test email sent", description: `A test message was sent to ${smtpUser}` });
    },
    onError: (err: Error) => {
      toast({ title: "Test failed", description: err.message, variant: "destructive" });
    },
  });

  const handleSaveInfo = () => {
    if (!name.trim()) return;
    updateMutation.mutate({ name: name.trim(), email: email.trim() });
  };

  const handleChangePassword = () => {
    if (!currentPassword || !newPassword) return;
    if (newPassword.length < 6) {
      toast({ title: "New password must be at least 6 characters", variant: "destructive" });
      return;
    }
    if (newPassword !== confirmPassword) {
      toast({ title: "New passwords do not match", variant: "destructive" });
      return;
    }
    updateMutation.mutate({ currentPassword, newPassword });
  };

  const handleSaveSMTP = () => {
    const data: Record<string, string | number> = {
      smtpHost: smtpHost.trim(),
      smtpPort: parseInt(smtpPort) || 587,
      smtpUser: smtpUser.trim(),
      smtpFrom: smtpFrom.trim(),
      emailSignature: emailSignature,
    };
    if (smtpPass) data.smtpPass = smtpPass;
    smtpMutation.mutate(data);
  };

  if (isLoading) {
    return (
      <div className="p-4 max-w-2xl mx-auto space-y-4">
        <h1 className="text-2xl font-bold">My Profile</h1>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-2xl mx-auto pb-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight" data-testid="text-profile-title">My Profile</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Manage your account and security settings</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <User className="w-5 h-5" />
            Account Information
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <Label>Full Name</Label>
            <Input value={name} onChange={e => setName(e.target.value)} placeholder="Your name" data-testid="input-profile-name" />
          </div>
          <div>
            <Label>Email</Label>
            <Input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="your@email.com" data-testid="input-profile-email" />
          </div>
          <Button
            onClick={handleSaveInfo}
            disabled={!name.trim() || updateMutation.isPending}
            data-testid="button-save-profile-info"
          >
            <Save className="w-4 h-4 mr-1" />
            {updateMutation.isPending ? "Saving..." : "Save"}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Lock className="w-5 h-5" />
            Change Password
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <Label>Current Password</Label>
            <Input type="password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} placeholder="Enter current password" data-testid="input-current-password" />
          </div>
          <div>
            <Label>New Password</Label>
            <Input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="At least 6 characters" data-testid="input-new-password" />
          </div>
          <div>
            <Label>Confirm New Password</Label>
            <Input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="Repeat new password" data-testid="input-confirm-password" />
          </div>
          <Button
            onClick={handleChangePassword}
            disabled={!currentPassword || !newPassword || !confirmPassword || updateMutation.isPending}
            variant="outline"
            data-testid="button-change-password"
          >
            <Lock className="w-4 h-4 mr-1" />
            Change Password
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Mail className="w-5 h-5" />
            Email (SMTP) Settings
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Configure your SMTP server to send emails directly from the app. Each user can use their own email account.
          </p>
          {smtpLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 sm:col-span-1">
                  <Label>SMTP Host</Label>
                  <Input
                    value={smtpHost}
                    onChange={e => setSmtpHost(e.target.value)}
                    placeholder="smtp.gmail.com"
                    data-testid="input-smtp-host"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <Label>Port</Label>
                  <Input
                    type="number"
                    value={smtpPort}
                    onChange={e => setSmtpPort(e.target.value)}
                    placeholder="587"
                    data-testid="input-smtp-port"
                  />
                </div>
              </div>
              <div>
                <Label>Username / Email</Label>
                <Input
                  type="email"
                  value={smtpUser}
                  onChange={e => setSmtpUser(e.target.value)}
                  placeholder="you@gmail.com"
                  data-testid="input-smtp-user"
                />
              </div>
              <div>
                <Label>Password</Label>
                <div className="relative">
                  <Input
                    type={showSmtpPass ? "text" : "password"}
                    value={smtpPass}
                    onChange={e => setSmtpPass(e.target.value)}
                    placeholder={smtpPassSet ? "••••••••  (saved — leave blank to keep)" : "App password or SMTP password"}
                    className="pr-10"
                    data-testid="input-smtp-pass"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSmtpPass(v => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showSmtpPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <Label>Sender Name (optional)</Label>
                <Input
                  value={smtpFrom}
                  onChange={e => setSmtpFrom(e.target.value)}
                  placeholder="Your Name or Company"
                  data-testid="input-smtp-from"
                />
              </div>
              <div>
                <Label>Email Signature (optional)</Label>
                <p className="text-xs text-muted-foreground mb-1">Appended to every email you send. Supports plain text or simple HTML.</p>
                <Textarea
                  value={emailSignature}
                  onChange={e => setEmailSignature(e.target.value)}
                  placeholder={"Best regards,\nYour Name\nYour Title | Company\nphone@email.com"}
                  rows={5}
                  data-testid="textarea-email-signature"
                />
              </div>
              <div className="flex gap-2 flex-wrap">
                <Button
                  onClick={handleSaveSMTP}
                  disabled={smtpMutation.isPending}
                  data-testid="button-save-smtp"
                >
                  <Save className="w-4 h-4 mr-1" />
                  {smtpMutation.isPending ? "Saving..." : "Save SMTP Settings"}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => testSmtpMutation.mutate()}
                  disabled={testSmtpMutation.isPending || !smtpPassSet}
                  data-testid="button-test-smtp"
                >
                  <Send className="w-4 h-4 mr-1" />
                  {testSmtpMutation.isPending ? "Sending..." : "Send Test Email"}
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
