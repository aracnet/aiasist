import { Switch, Route, useParams, useLocation } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import NotFound from "@/pages/not-found";
import Dashboard from "@/pages/dashboard";
import Quotes from "@/pages/quotes";
import CreateQuote from "@/pages/create-quote";
import QuoteDetail from "@/pages/quote-detail";
import QuotePDF from "@/pages/quote-pdf";
import AIAssistant from "@/pages/ai-assistant";
import PublicQuote from "@/pages/public-quote";
import Products from "@/pages/products";
import BankAccounts from "@/pages/bank-accounts";
import FinancesPage from "@/pages/finances";
import Profile from "@/pages/profile";
import Customers from "@/pages/customers";
import Settings from "@/pages/settings";
import AuthPage from "@/pages/auth";
import NotesPage from "@/pages/notes";
import CalendarPage from "@/pages/calendar";
import AdminPage from "@/pages/admin";
import EstimatesPage from "@/pages/estimates";
import CreateEstimatePage from "@/pages/create-estimate";
import EstimateDetailPage from "@/pages/estimate-detail";
import PublicEstimatePage from "@/pages/public-estimate";
import PipelinePage from "@/pages/pipeline";
import RbacDemoPage from "@/pages/rbac-demo";
import { Skeleton } from "@/components/ui/skeleton";
import { CheckCircle, XCircle, Loader2 } from "lucide-react";

function VerifyEmailPage() {
  const { token } = useParams<{ token: string }>();
  const [, setLocation] = useLocation();
  const { data, isLoading, error } = useQuery<{ ok: boolean; email: string }>({
    queryKey: ["/api/auth/verify-email", token],
    queryFn: async () => {
      const res = await fetch(`/api/auth/verify-email/${token}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Verification failed");
      }
      return res.json();
    },
    retry: false,
  });

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md text-center space-y-4">
        {isLoading && (
          <>
            <Loader2 className="w-12 h-12 animate-spin text-primary mx-auto" />
            <p className="text-lg font-semibold">Verifying your email...</p>
          </>
        )}
        {!isLoading && data?.ok && (
          <>
            <CheckCircle className="w-14 h-14 text-green-500 mx-auto" />
            <h2 className="text-2xl font-bold">Email Verified!</h2>
            <p className="text-muted-foreground">Your account has been activated. You can now sign in.</p>
            <button
              onClick={() => setLocation("/")}
              className="mt-4 inline-block px-6 py-2 rounded-lg bg-primary text-white font-semibold hover:opacity-90 transition-opacity"
              data-testid="button-go-to-login"
            >
              Go to Sign In
            </button>
          </>
        )}
        {!isLoading && (error || !data) && (
          <>
            <XCircle className="w-14 h-14 text-destructive mx-auto" />
            <h2 className="text-2xl font-bold">Verification Failed</h2>
            <p className="text-muted-foreground">
              {error instanceof Error ? error.message : "This link may be invalid or already used."}
            </p>
            <button
              onClick={() => setLocation("/")}
              className="mt-4 inline-block px-6 py-2 rounded-lg border font-semibold hover:bg-muted transition-colors"
              data-testid="button-back-home"
            >
              Back to Sign In
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function AppRouter() {
  return (
    <Switch>
      <Route path="/" component={Dashboard} />
      <Route path="/quotes" component={Quotes} />
      <Route path="/quotes/new" component={CreateQuote} />
      <Route path="/quotes/:id/edit" component={CreateQuote} />
      <Route path="/quotes/:id/pdf" component={QuotePDF} />
      <Route path="/quotes/:id" component={QuoteDetail} />
      <Route path="/ai" component={AIAssistant} />
      <Route path="/products" component={Products} />
      <Route path="/bank-accounts" component={BankAccounts} />
      <Route path="/finances" component={FinancesPage} />
      <Route path="/customers" component={Customers} />
      <Route path="/profile" component={Profile} />
      <Route path="/settings" component={Settings} />
      <Route path="/notes" component={NotesPage} />
      <Route path="/calendar" component={CalendarPage} />
      <Route path="/admin" component={AdminPage} />
      <Route path="/estimates" component={EstimatesPage} />
      <Route path="/estimates/new" component={CreateEstimatePage} />
      <Route path="/estimates/:id/edit" component={CreateEstimatePage} />
      <Route path="/estimates/:id" component={EstimateDetailPage} />
      <Route path="/pipeline" component={PipelinePage} />
      <Route path="/demo/rbac" component={RbacDemoPage} />
      <Route component={NotFound} />
    </Switch>
  );
}

function InviteRegisterPage() {
  const { token } = useParams<{ token: string }>();
  const { data, isLoading, error } = useQuery<{ email: string; role: string }>({
    queryKey: ["/api/auth/invite", token],
    queryFn: async () => {
      const res = await fetch(`/api/auth/invite/${token}`);
      if (!res.ok) throw new Error("Invalid invite");
      return res.json();
    },
    retry: false,
  });

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Skeleton className="h-12 w-48" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="text-center space-y-2">
          <p className="text-lg font-semibold">Invalid or expired invite link.</p>
          <p className="text-muted-foreground text-sm">Please ask for a new invite.</p>
        </div>
      </div>
    );
  }

  return (
    <AuthPage
      onLogin={() => queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] })}
      inviteToken={token}
      inviteEmail={data.email}
      inviteRole={data.role}
    />
  );
}

function AppLayout() {
  const style = {
    "--sidebar-width": "16rem",
    "--sidebar-width-icon": "3rem",
  };

  return (
    <SidebarProvider style={style as React.CSSProperties}>
      <div className="flex h-screen w-full">
        <AppSidebar />
        <div className="flex flex-col flex-1 min-w-0 bg-background">
          <header className="flex items-center h-12 px-3 border-b bg-card/90 backdrop-blur-sm print:hidden sticky top-0 z-10 flex-shrink-0">
            <SidebarTrigger data-testid="button-sidebar-toggle" className="transition-all duration-200" />
          </header>
          <main className="flex-1 overflow-y-auto bg-background">
            <AppRouter />
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}

function AuthGate() {
  const { data: user, isLoading, error } = useQuery({
    queryKey: ["/api/auth/me"],
    retry: false,
  });

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Skeleton className="h-12 w-48" />
      </div>
    );
  }

  if (error || !user) {
    return <AuthPage onLogin={() => queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] })} />;
  }

  return <AppLayout />;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Switch>
          <Route path="/quote/:publicId" component={PublicQuote} />
          <Route path="/estimate/:publicId" component={PublicEstimatePage} />
          <Route path="/invite/:token" component={InviteRegisterPage} />
          <Route path="/verify-email/:token" component={VerifyEmailPage} />
          <Route>
            <AuthGate />
          </Route>
        </Switch>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
