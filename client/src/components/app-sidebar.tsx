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
import { LayoutDashboard, FileText, Sparkles, Package, Landmark, Users, User, Settings, LogOut, Zap, StickyNote, CalendarDays, ShieldCheck, Calculator, GitBranch } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { CompanyProfile } from "@shared/schema";
import { useCan, ROLE_LABELS as PERM_ROLE_LABELS } from "@/hooks/use-can";

type CurrentUser = { id: number; email: string; name: string; role?: string };

const ROLE_LABELS: Record<string, string> = {
  ...PERM_ROLE_LABELS,
  // Backwards-compat for any unmigrated values
  owner: "Owner",
  logistics: "Logistics",
  viewer: "Viewer",
  user: "Member",
};

function getRoleVariant(role?: string) {
  if (role === "super_admin") return "default";
  if (role === "sales_manager") return "secondary";
  return "outline";
}

interface NavItem {
  title: string;
  url: string;
  icon: typeof LayoutDashboard;
}

function buildNavItems(can: (m: string, a: string) => boolean, role?: string): NavItem[] {
  const isAdmin = role === "super_admin";
  const items: NavItem[] = [
    { title: "Dashboard", url: "/", icon: LayoutDashboard },
  ];
  if (can("deals", "view")) {
    items.push({ title: "Estimates", url: "/estimates", icon: Calculator });
    items.push({ title: "Invoice", url: "/quotes", icon: FileText });
  }
  if (can("pipeline", "view")) {
    items.push({ title: "Pipeline", url: "/pipeline", icon: GitBranch });
  }
  if (can("finance", "view")) {
    items.push({ title: "Finances", url: "/finances", icon: Landmark });
  }
  if (can("deals", "view")) {
    items.push({ title: "Notes", url: "/notes", icon: StickyNote });
    items.push({ title: "Calendar", url: "/calendar", icon: CalendarDays });
  }
  if (can("products", "view")) {
    items.push({ title: "Products", url: "/products", icon: Package });
  }
  if (can("customers", "view")) {
    items.push({ title: "Customers", url: "/customers", icon: Users });
  }
  items.push({ title: "Profile", url: "/profile", icon: User });
  if (isAdmin) {
    items.push({ title: "Settings", url: "/settings", icon: Settings });
    items.push({ title: "Team & Admin", url: "/admin", icon: ShieldCheck });
  }
  if (can("deals", "view")) {
    items.push({ title: "AI Assistant", url: "/ai", icon: Sparkles });
  }
  return items;
}

export function AppSidebar() {
  const [location] = useLocation();
  const { data: user } = useQuery<CurrentUser>({ queryKey: ["/api/auth/me"] });
  const { can } = useCan();
  const isAdmin = user?.role === "super_admin";
  const { data: profile } = useQuery<CompanyProfile | null>({
    queryKey: ["/api/profile"],
    enabled: isAdmin,
  });
  const profileIncomplete = isAdmin && !profile?.companyName?.trim();

  const handleLogout = async () => {
    await apiRequest("POST", "/api/auth/logout");
    queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
  };

  const items = buildNavItems(can, user?.role);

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
                const showDot = profileIncomplete && item.url === "/settings";
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton
                      asChild
                      data-active={isActive}
                      className={`transition-all duration-150 ${isActive ? "font-medium" : ""}`}
                      style={isActive ? {
                        background: "hsl(var(--sidebar-primary))",
                        color: "hsl(var(--sidebar-primary-foreground))",
                      } : {}}
                    >
                      <Link href={item.url} data-testid={`nav-${item.title.toLowerCase().replace(/\s+/g, "-")}`}>
                        <item.icon className="w-4 h-4" />
                        <span className="flex-1">{item.title}</span>
                        {showDot && (
                          <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" data-testid="dot-settings-incomplete" title="Company profile incomplete" />
                        )}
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
                <div className="flex items-center gap-1.5">
                  <Badge variant={getRoleVariant(user.role)} className="text-[10px] py-0 px-1.5 h-4" data-testid="badge-user-role">
                    {ROLE_LABELS[user.role ?? "sales_representative"] ?? user.role}
                  </Badge>
                </div>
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
