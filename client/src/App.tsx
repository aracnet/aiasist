import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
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

function AppRouter() {
  return (
    <Switch>
      <Route path="/" component={Dashboard} />
      <Route path="/quotes" component={Quotes} />
      <Route path="/quotes/new" component={CreateQuote} />
      <Route path="/quotes/:id/pdf" component={QuotePDF} />
      <Route path="/quotes/:id" component={QuoteDetail} />
      <Route path="/ai" component={AIAssistant} />
      <Route path="/products" component={Products} />
      <Route path="/bank-accounts" component={BankAccounts} />
      <Route path="/customers" component={Customers} />
      <Route path="/profile" component={Profile} />
      <Route path="/settings" component={Settings} />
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

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Switch>
          <Route path="/quote/:publicId" component={PublicQuote} />
          <Route>
            <AppLayout />
          </Route>
        </Switch>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
