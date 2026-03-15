import { Switch, Route } from "wouter";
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
      <Route component={NotFound} />
    </Switch>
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
        <div className="flex flex-col flex-1 min-w-0">
          <header className="flex items-center gap-1 p-2 border-b print:hidden">
            <SidebarTrigger data-testid="button-sidebar-toggle" />
          </header>
          <main className="flex-1 overflow-y-auto">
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
