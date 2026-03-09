import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { FileText, LogIn, UserPlus } from "lucide-react";

export default function AuthPage({ onLogin }: { onLogin: () => void }) {
  const { toast } = useToast();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === "register") {
        if (!name.trim()) {
          toast({ title: "Name is required", variant: "destructive" });
          setLoading(false);
          return;
        }
        await apiRequest("POST", "/api/auth/register", { email, password, name });
        toast({ title: "Account created successfully" });
      } else {
        await apiRequest("POST", "/api/auth/login", { email, password });
      }
      queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
      onLogin();
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="flex items-center justify-center gap-2">
            <FileText className="w-8 h-8 text-primary" />
            <h1 className="text-3xl font-bold">QuoteAI</h1>
          </div>
          <p className="text-muted-foreground">AI-Powered Quote & Invoice Management</p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg text-center">
              {mode === "login" ? "Sign In" : "Create Account"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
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
      </div>
    </div>
  );
}
