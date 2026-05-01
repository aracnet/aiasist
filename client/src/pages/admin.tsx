import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useCan } from "@/hooks/use-can";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Users, UserPlus, ScrollText, Copy, Check, Trash2, Shield, Clock, RefreshCw } from "lucide-react";

type TeamUser = { id: number; email: string; name: string; role: string; createdAt: string };
type AuditLog = { id: number; userId: number | null; userName: string | null; action: string; entityType: string; entityId: number | null; entityLabel: string | null; createdAt: string };
type CurrentUser = { id: number; email: string; name: string; role?: string };

const ROLES = [
  { value: "super_admin", label: "Super Admin" },
  { value: "sales_manager", label: "Sales Manager" },
  { value: "sales_representative", label: "Sales Representative" },
  { value: "finance", label: "Finance" },
];

const ROLE_COLORS: Record<string, string> = {
  super_admin: "default",
  sales_manager: "secondary",
  sales_representative: "outline",
  finance: "outline",
};

function roleLabel(role: string) {
  return ROLES.find(r => r.value === role)?.label ?? role;
}

function actionLabel(action: string) {
  const map: Record<string, string> = {
    created: "Created",
    deleted: "Deleted",
    converted: "Converted to Invoice",
    role_changed: "Role Changed",
    user_removed: "User Removed",
    invite_sent: "Invite Sent",
  };
  return map[action] ?? action;
}

function entityLabel(type: string) {
  return type.charAt(0).toUpperCase() + type.slice(1);
}

function timeAgo(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const m = Math.floor(diff / 60000);
  const h = Math.floor(m / 60);
  const d = Math.floor(h / 24);
  if (d > 0) return `${d}d ago`;
  if (h > 0) return `${h}h ago`;
  if (m > 0) return `${m}m ago`;
  return "just now";
}

export default function AdminPage() {
  const { toast } = useToast();
  const { data: me } = useQuery<CurrentUser>({ queryKey: ["/api/auth/me"] });
  // Admin panel is gated through the same permission policy the backend uses;
  // role.key === "super_admin" is what the matrix grants admin access to.
  const { role: policyRole, isLoading: policyLoading } = useCan();

  const { data: teamUsers, isLoading: loadingUsers } = useQuery<TeamUser[]>({
    queryKey: ["/api/admin/users"],
    retry: false,
  });

  const { data: auditLogs, isLoading: loadingLogs, refetch: refetchLogs } = useQuery<AuditLog[]>({
    queryKey: ["/api/admin/audit-logs"],
    retry: false,
  });

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("sales_representative");
  const [generatedLink, setGeneratedLink] = useState("");
  const [linkCopied, setLinkCopied] = useState(false);

  const roleMutation = useMutation({
    mutationFn: ({ id, role }: { id: number; role: string }) =>
      apiRequest("PATCH", `/api/admin/users/${id}/role`, { role }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      toast({ title: "Role updated" });
    },
    onError: (err: any) => {
      toast({ title: "Failed to update role", description: err.message, variant: "destructive" });
    },
  });

  const removeMutation = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/admin/users/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      toast({ title: "User removed" });
    },
    onError: (err: any) => {
      toast({ title: "Failed to remove user", description: err.message, variant: "destructive" });
    },
  });

  const inviteMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/admin/invites", { email: inviteEmail, role: inviteRole }),
    onSuccess: async (res) => {
      const data = await res.json();
      const link = `${window.location.origin}/invite/${data.token}`;
      setGeneratedLink(link);
      toast({ title: "Invite link generated" });
    },
    onError: (err: any) => {
      toast({ title: "Failed to generate invite", description: err.message, variant: "destructive" });
    },
  });

  const copyLink = () => {
    navigator.clipboard.writeText(generatedLink);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2000);
  };

  if (policyLoading) {
    return <div className="p-8 text-center text-muted-foreground text-sm">Loading…</div>;
  }
  if (policyRole?.key !== "super_admin") {
    return (
      <div className="p-8 text-center" data-testid="admin-restricted">
        <Shield className="w-12 h-12 mx-auto mb-3 text-muted-foreground" />
        <p className="text-lg font-semibold">Access Restricted</p>
        <p className="text-muted-foreground text-sm mt-1">Only super admins can access the admin panel.</p>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold" data-testid="text-admin-title">Team & Admin</h1>
        <p className="text-muted-foreground text-sm mt-1">Manage your team, invite members, and review activity.</p>
      </div>

      <Tabs defaultValue="team">
        <TabsList data-testid="tabs-admin">
          <TabsTrigger value="team" data-testid="tab-team">
            <Users className="w-4 h-4 mr-1.5" /> Team
          </TabsTrigger>
          <TabsTrigger value="invite" data-testid="tab-invite">
            <UserPlus className="w-4 h-4 mr-1.5" /> Invite
          </TabsTrigger>
          <TabsTrigger value="audit" data-testid="tab-audit">
            <ScrollText className="w-4 h-4 mr-1.5" /> Audit Log
          </TabsTrigger>
        </TabsList>

        {/* ── Team Tab ── */}
        <TabsContent value="team" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Team Members</CardTitle>
              <CardDescription>Manage roles and access for your team.</CardDescription>
            </CardHeader>
            <CardContent>
              {loadingUsers ? (
                <p className="text-sm text-muted-foreground">Loading...</p>
              ) : (
                <div className="space-y-3" data-testid="list-team-members">
                  {(teamUsers ?? []).map(u => (
                    <div key={u.id} className="flex items-center gap-3 p-3 rounded-lg border bg-card" data-testid={`row-user-${u.id}`}>
                      <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-sm font-semibold text-primary flex-shrink-0">
                        {u.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-sm truncate">{u.name}</p>
                        <p className="text-xs text-muted-foreground truncate">{u.email}</p>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        {u.id === me?.id ? (
                          <Badge variant="default" className="text-xs" data-testid={`badge-role-${u.id}`}>
                            {roleLabel(u.role)} (You)
                          </Badge>
                        ) : (
                          <>
                            <Select
                              value={u.role}
                              onValueChange={role => roleMutation.mutate({ id: u.id, role })}
                              disabled={roleMutation.isPending}
                            >
                              <SelectTrigger className="h-7 w-36 text-xs" data-testid={`select-role-${u.id}`}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {ROLES.map(r => (
                                  <SelectItem key={r.value} value={r.value} className="text-xs">{r.label}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" data-testid={`button-remove-user-${u.id}`}>
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>Remove {u.name}?</AlertDialogTitle>
                                  <AlertDialogDescription>
                                    This will permanently remove {u.email} from your team. They will lose all access.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                                  <AlertDialogAction
                                    className="bg-destructive text-destructive-foreground"
                                    onClick={() => removeMutation.mutate(u.id)}
                                    data-testid={`button-confirm-remove-${u.id}`}
                                  >
                                    Remove
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Invite Tab ── */}
        <TabsContent value="invite" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Invite a Team Member</CardTitle>
              <CardDescription>Generate a one-time invite link. It expires in 7 days.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="invite-email">Email Address</Label>
                  <Input
                    id="invite-email"
                    type="email"
                    value={inviteEmail}
                    onChange={e => setInviteEmail(e.target.value)}
                    placeholder="colleague@example.com"
                    data-testid="input-invite-email"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="invite-role">Role</Label>
                  <Select value={inviteRole} onValueChange={setInviteRole}>
                    <SelectTrigger id="invite-role" data-testid="select-invite-role">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ROLES.filter(r => r.value !== "super_admin").map(r => (
                        <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <Button
                onClick={() => inviteMutation.mutate()}
                disabled={!inviteEmail || inviteMutation.isPending}
                data-testid="button-generate-invite"
              >
                <UserPlus className="w-4 h-4 mr-2" />
                {inviteMutation.isPending ? "Generating..." : "Generate Invite Link"}
              </Button>

              {generatedLink && (
                <div className="mt-4 rounded-lg border border-primary/30 bg-primary/5 p-4 space-y-2">
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Invite Link</p>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-mono break-all flex-1 text-primary" data-testid="text-invite-link">{generatedLink}</p>
                    <Button variant="outline" size="icon" className="h-8 w-8 flex-shrink-0" onClick={copyLink} data-testid="button-copy-invite">
                      {linkCopied ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">Share this link with the invitee. Valid for 7 days.</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Audit Log Tab ── */}
        <TabsContent value="audit" className="mt-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base">Audit Log</CardTitle>
                  <CardDescription>Recent activity across your workspace.</CardDescription>
                </div>
                <Button variant="outline" size="sm" onClick={() => refetchLogs()} data-testid="button-refresh-logs">
                  <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Refresh
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {loadingLogs ? (
                <p className="text-sm text-muted-foreground">Loading...</p>
              ) : !auditLogs?.length ? (
                <p className="text-sm text-muted-foreground">No activity yet.</p>
              ) : (
                <div className="space-y-2" data-testid="list-audit-logs">
                  {auditLogs.map(log => (
                    <div key={log.id} className="flex items-start gap-3 py-2.5 border-b last:border-0" data-testid={`log-entry-${log.id}`}>
                      <div className="w-7 h-7 rounded-full bg-muted flex items-center justify-center flex-shrink-0 mt-0.5">
                        <ScrollText className="w-3.5 h-3.5 text-muted-foreground" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm">
                          <span className="font-medium">{log.userName ?? "System"}</span>
                          {" "}
                          <span className="text-muted-foreground">{actionLabel(log.action)}</span>
                          {" "}
                          <span className="font-medium text-xs capitalize">{entityLabel(log.entityType)}</span>
                          {log.entityLabel && (
                            <span className="text-muted-foreground"> — {log.entityLabel}</span>
                          )}
                        </p>
                        <div className="flex items-center gap-1 mt-0.5">
                          <Clock className="w-3 h-3 text-muted-foreground" />
                          <span className="text-xs text-muted-foreground">{timeAgo(log.createdAt)}</span>
                        </div>
                      </div>
                      <Badge variant="outline" className="text-[10px] flex-shrink-0 mt-0.5">
                        {actionLabel(log.action)}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
