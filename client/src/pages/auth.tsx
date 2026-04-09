import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { FileText, LogIn, UserPlus, KeyRound, ArrowLeft, ShieldCheck, Copy, Check, MailCheck } from "lucide-react";

type Mode = "login" | "register" | "forgot" | "reset" | "verify-pending";

function parseApiError(err: any): string {
  const msg: string = err?.message || "Unknown error";
  const colonIdx = msg.indexOf(": ");
  if (colonIdx > -1) {
    const jsonStr = msg.slice(colonIdx + 2);
    try {
      const parsed = JSON.parse(jsonStr);
      return parsed.error || jsonStr;
    } catch {
      return jsonStr;
    }
  }
  return msg;
}

export default function AuthPage({ onLogin, inviteToken, inviteEmail, inviteRole }: { onLogin: () => void; inviteToken?: string; inviteEmail?: string; inviteRole?: string }) {
  const { toast } = useToast();
  const [mode, setMode] = useState<Mode>(inviteToken ? "register" : "login");
  const [email, setEmail] = useState(inviteEmail ?? "");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);

  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotEmailError, setForgotEmailError] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [generatedCode, setGeneratedCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [codeCopied, setCodeCopied] = useState(false);

  const [pendingEmail, setPendingEmail] = useState("");

  const handleLoginRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === "register") {
        if (!name.trim()) {
          toast({ title: "Name is required", variant: "destructive" });
          setLoading(false);
          return;
        }
        const res = await apiRequest("POST", "/api/auth/register", { email, password, name, ...(inviteToken ? { inviteToken } : {}) });
        const data = await res.json();
        if (data.requiresVerification) {
          setPendingEmail(data.email || email);
          setMode("verify-pending");
          return;
        }
        toast({ title: "Account created successfully" });
        queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
        onLogin();
      } else {
        try {
          await apiRequest("POST", "/api/auth/login", { email, password });
          queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
          onLogin();
        } catch (loginErr: any) {
          const msg = loginErr?.message || "";
          let parsedBody: any = null;
          try {
            const colonIdx = msg.indexOf(": ");
            if (colonIdx > -1) parsedBody = JSON.parse(msg.slice(colonIdx + 2));
          } catch {}
          if (parsedBody?.requiresVerification) {
            setPendingEmail(email);
            setMode("verify-pending");
          } else {
            throw loginErr;
          }
        }
      }
    } catch (err: any) {
      toast({ title: "Error", description: parseApiError(err), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotEmailError("");
    if (!forgotEmail.trim()) {
      setForgotEmailError("Please enter your email address.");
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest("POST", "/api/auth/forgot-password", { email: forgotEmail.trim() });
      const data = await res.json();
      setGeneratedCode(data.token);
      setMode("reset");
    } catch (err: any) {
      setForgotEmailError(parseApiError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetCode.trim()) {
      toast({ title: "Please enter the reset code", variant: "destructive" });
      return;
    }
    if (newPassword.length < 6) {
      toast({ title: "Password must be at least 6 characters", variant: "destructive" });
      return;
    }
    if (newPassword !== confirmPassword) {
      toast({ title: "Passwords do not match", variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      await apiRequest("POST", "/api/auth/reset-password", { token: resetCode.trim(), newPassword });
      toast({ title: "Password reset successfully", description: "You can now sign in with your new password." });
      setMode("login");
      setGeneratedCode("");
      setResetCode("");
      setNewPassword("");
      setConfirmPassword("");
      setForgotEmail("");
      setForgotEmailError("");
    } catch (err: any) {
      toast({ title: "Error", description: parseApiError(err), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const copyCode = () => {
    navigator.clipboard.writeText(generatedCode);
    setCodeCopied(true);
    setTimeout(() => setCodeCopied(false), 2000);
  };

  const goBack = () => {
    setMode("login");
    setGeneratedCode("");
    setResetCode("");
    setNewPassword("");
    setConfirmPassword("");
    setForgotEmail("");
    setForgotEmailError("");
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="flex items-center justify-center gap-2">
            <FileText className="w-8 h-8 text-primary" />
            <h1 className="text-3xl font-bold">QuoteAI</h1>
          </div>
          <p className="text-muted-foreground">AI-Powered Proforma & Invoice Management</p>
        </div>

        {inviteToken && inviteRole && (
          <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm text-center">
            You've been invited as <span className="font-semibold capitalize">{inviteRole.replace("_", " ")}</span>. Create your account below.
          </div>
        )}

        {(mode === "login" || mode === "register") && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg text-center">
                {mode === "login" ? "Sign In" : "Create Account"}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleLoginRegister} className="space-y-4">
                {mode === "register" && (
                  <div>
                    <Label htmlFor="name">Full Name</Label>
                    <Input
                      id="name"
                      value={name}
                      onChange={e => setName(e.target.value)}
                      placeholder="Your name"
                      required
                      data-testid="input-auth-name"
                    />
                  </div>
                )}
                <div>
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    required
                    data-testid="input-auth-email"
                  />
                </div>
                <div>
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Enter password"
                    required
                    minLength={6}
                    data-testid="input-auth-password"
                  />
                  {mode === "login" && (
                    <div className="mt-1 text-right">
                      <button
                        type="button"
                        onClick={() => setMode("forgot")}
                        className="text-sm text-primary hover:underline"
                        data-testid="link-forgot-password"
                      >
                        Forgot password?
                      </button>
                    </div>
                  )}
                </div>
                <Button type="submit" className="w-full" disabled={loading} data-testid="button-auth-submit">
                  {mode === "login" ? (
                    <><LogIn className="w-4 h-4 mr-2" /> {loading ? "Signing in..." : "Sign In"}</>
                  ) : (
                    <><UserPlus className="w-4 h-4 mr-2" /> {loading ? "Creating..." : "Create Account"}</>
                  )}
                </Button>
              </form>
              <div className="mt-4 text-center text-sm">
                {mode === "login" ? (
                  <p className="text-muted-foreground">
                    Don't have an account?{" "}
                    <button onClick={() => setMode("register")} className="text-primary font-medium hover:underline" data-testid="link-switch-register">
                      Create one
                    </button>
                  </p>
                ) : (
                  <p className="text-muted-foreground">
                    Already have an account?{" "}
                    <button onClick={() => setMode("login")} className="text-primary font-medium hover:underline" data-testid="link-switch-login">
                      Sign in
                    </button>
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {mode === "forgot" && (
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <button type="button" onClick={goBack} className="text-muted-foreground hover:text-foreground" data-testid="button-back-to-login">
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <KeyRound className="w-4 h-4" /> Forgot Password
                  </CardTitle>
                  <CardDescription className="mt-1">
                    Enter your email to receive a reset code.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleForgotPassword} className="space-y-4">
                <div>
                  <Label htmlFor="forgot-email">Email Address</Label>
                  <Input
                    id="forgot-email"
                    type="email"
                    value={forgotEmail}
                    onChange={e => { setForgotEmail(e.target.value); setForgotEmailError(""); }}
                    placeholder="you@example.com"
                    required
                    className={forgotEmailError ? "border-destructive" : ""}
                    data-testid="input-forgot-email"
                  />
                  {forgotEmailError && (
                    <p className="text-sm text-destructive mt-1" data-testid="text-forgot-email-error">{forgotEmailError}</p>
                  )}
                </div>
                <Button type="submit" className="w-full" disabled={loading} data-testid="button-send-reset">
                  <KeyRound className="w-4 h-4 mr-2" />
                  {loading ? "Generating code..." : "Get Reset Code"}
                </Button>
              </form>
              <div className="mt-4 text-center text-sm">
                <p className="text-muted-foreground">
                  Remembered it?{" "}
                  <button onClick={goBack} className="text-primary font-medium hover:underline" data-testid="link-back-to-login">
                    Back to sign in
                  </button>
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {mode === "verify-pending" && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2 justify-center">
                <MailCheck className="w-5 h-5 text-primary" />
                Check Your Email
              </CardTitle>
              <CardDescription className="text-center mt-1">
                We sent a verification link to <span className="font-semibold text-foreground">{pendingEmail}</span>.
                Click the link in the email to activate your account.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground text-center">
                Once verified, come back here and sign in.
              </p>
              <Button
                variant="outline"
                className="w-full"
                onClick={() => setMode("login")}
                data-testid="button-back-to-login-verify"
              >
                <ArrowLeft className="w-4 h-4 mr-2" />
                Back to Sign In
              </Button>
            </CardContent>
          </Card>
        )}

        {mode === "reset" && (
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setMode("forgot")} className="text-muted-foreground hover:text-foreground" data-testid="button-back-to-forgot">
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4" /> Reset Password
                  </CardTitle>
                  <CardDescription className="mt-1">
                    Use the code below to set a new password.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {generatedCode && (
                <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 space-y-2">
                  <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide">Your Reset Code</p>
                  <div className="flex items-center gap-3">
                    <span className="text-2xl font-mono font-bold tracking-widest text-primary" data-testid="text-reset-code">
                      {generatedCode}
                    </span>
                    <button
                      type="button"
                      onClick={copyCode}
                      className="text-muted-foreground hover:text-foreground ml-auto"
                      title="Copy code"
                      data-testid="button-copy-code"
                    >
                      {codeCopied ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                  <p className="text-xs text-muted-foreground">Valid for 1 hour. Copy it before continuing.</p>
                </div>
              )}
              <form onSubmit={handleResetPassword} className="space-y-4">
                <div>
                  <Label htmlFor="reset-code">Reset Code</Label>
                  <Input
                    id="reset-code"
                    value={resetCode}
                    onChange={e => setResetCode(e.target.value.toUpperCase())}
                    placeholder="Enter 6-character code"
                    required
                    className="font-mono tracking-widest uppercase"
                    data-testid="input-reset-code"
                  />
                </div>
                <div>
                  <Label htmlFor="new-password">New Password</Label>
                  <Input
                    id="new-password"
                    type="password"
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    required
                    minLength={6}
                    data-testid="input-new-password"
                  />
                </div>
                <div>
                  <Label htmlFor="confirm-password">Confirm New Password</Label>
                  <Input
                    id="confirm-password"
                    type="password"
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    placeholder="Repeat new password"
                    required
                    data-testid="input-confirm-password"
                  />
                </div>
                <Button type="submit" className="w-full" disabled={loading} data-testid="button-reset-submit">
                  <ShieldCheck className="w-4 h-4 mr-2" />
                  {loading ? "Resetting..." : "Reset Password"}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
