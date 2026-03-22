import { Switch, Route, useParams } from "wouter";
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
import { Skeleton } from "@/components/ui/skeleton";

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
