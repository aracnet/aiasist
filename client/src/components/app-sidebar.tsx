import { useLocation, Link } from "wouter";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  SidebarFooter,
} from "@/components/ui/sidebar";
import { LayoutDashboard, FileText, Plus, Sparkles, Package, Landmark, Users, User, Settings, LogOut, Zap, StickyNote, CalendarDays } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";

const items = [
  { title: "Dashboard",     url: "/",             icon: LayoutDashboard },
  { title: "Documents",     url: "/quotes",        icon: FileText },
  { title: "New Document",  url: "/quotes/new",    icon: Plus },
  { title: "Notes",         url: "/notes",         icon: StickyNote },
  { title: "Calendar",      url: "/calendar",      icon: CalendarDays },
  { title: "Products",      url: "/products",      icon: Package },
  { title: "Customers",     url: "/customers",     icon: Users },
  { title: "Bank Accounts", url: "/bank-accounts", icon: Landmark },
  { title: "Profile",       url: "/profile",       icon: User },
  { title: "Settings",      url: "/settings",      icon: Settings },
  { title: "AI Assistant",  url: "/ai",            icon: Sparkles },
];

export function AppSidebar() {
  const [location] = useLocation();
  const { data: user } = useQuery<{ id: number; email: string; name: string }>({ queryKey: ["/api/auth/me"] });

  const handleLogout = async () => {
    await apiRequest("POST", "/api/auth/logout");
    queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
  };

  return (
    <Sidebar>
      <SidebarHeader className="p-4" style={{ borderBottom: "1px solid hsl(var(--sidebar-border))" }}>
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: "hsl(var(--sidebar-primary))" }}>
            <Zap className="w-4 h-4 text-white" />
          </div>
          <div>
            <span className="font-bold text-base leading-tight block" style={{ color: "hsl(var(--sidebar-foreground))" }}>QuoteAI</span>
            <span className="text-[10px] leading-none" style={{ color: "hsl(var(--sidebar-foreground) / 0.5)" }}>Invoice & Proforma</span>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel
            className="text-xs uppercase tracking-wider px-3 py-2"
            style={{ color: "hsl(var(--sidebar-foreground) / 0.45)" }}
          >
            Menu
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.map((item) => {
                const isActive = location === item.url || (item.url !== "/" && location.startsWith(item.url));
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton
                      asChild
                      data-active={isActive}
                      className={`transition-all duration-150 ${
                        isActive
                          ? "font-medium"
                          : ""
                      }`}
                      style={isActive ? {
                        background: "hsl(var(--sidebar-primary))",
                        color: "hsl(var(--sidebar-primary-foreground))",
                      } : {}}
                    >
                      <Link href={item.url} data-testid={`nav-${item.title.toLowerCase().replace(/\s/g, "-")}`}>
                        <item.icon className="w-4 h-4" />
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="p-3" style={{ borderTop: "1px solid hsl(var(--sidebar-border))" }}>
        {user && (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-2">
              <div className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: "hsl(var(--sidebar-primary) / 0.2)" }}>
                <User className="w-3.5 h-3.5" style={{ color: "hsl(var(--sidebar-primary))" }} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium truncate leading-tight" style={{ color: "hsl(var(--sidebar-foreground))" }} data-testid="text-user-name">{user.name}</p>
                <p className="text-[11px] truncate leading-tight" style={{ color: "hsl(var(--sidebar-foreground) / 0.55)" }}>{user.email}</p>
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={handleLogout}
              data-testid="button-logout"
              title="Sign out"
              className="h-7 w-7 transition-all duration-150"
              style={{ color: "hsl(var(--sidebar-foreground) / 0.6)" }}
            >
              <LogOut className="w-3.5 h-3.5" />
            </Button>
          </div>
        )}
      </SidebarFooter>
    </Sidebar>
  );
}
