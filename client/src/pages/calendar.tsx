import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "wouter";
import {
  CalendarClock, CalendarCheck, Clock, FileText,
  StickyNote, User, Calendar, ChevronRight, Inbox,
} from "lucide-react";
import type { CalendarEvent } from "@shared/schema";

type EnrichedEvent = CalendarEvent & {
  customer?: { id: number; name: string } | null;
  openQuotes?: any[];
  recentNotes?: any[];
  briefing?: string | null;
};

function formatRelativeTime(date: Date): string {
  const now = Date.now();
  const diff = date.getTime() - now;
  const abs = Math.abs(diff);
  const mins = Math.round(abs / 60000);
  const hours = Math.round(abs / 3600000);
  const days = Math.round(abs / 86400000);

  if (abs < 60000) return diff > 0 ? "Starting now" : "Just ended";
  if (abs < 3600000) return diff > 0 ? `in ${mins}m` : `${mins}m ago`;
  if (abs < 86400000) return diff > 0 ? `in ${hours}h` : `${hours}h ago`;
  return diff > 0 ? `in ${days}d` : `${days}d ago`;
}

function formatDateTime(date: Date): string {
  return date.toLocaleDateString("en-US", {
    weekday: "short", month: "short", day: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

function EventCard({ event, isPast }: { event: EnrichedEvent; isPast: boolean }) {
  const startTime = new Date(event.startTime);
  const minutesUntil = Math.round((startTime.getTime() - Date.now()) / 60000);
  const isImminent = !isPast && minutesUntil <= 30;
  const relTime = formatRelativeTime(startTime);

  return (
    <Card
      className={`transition-all duration-200 border ${
        isImminent ? "border-blue-300 dark:border-blue-700 bg-blue-50/60 dark:bg-blue-950/20" :
        isPast ? "opacity-70 hover:opacity-100" :
        "hover:shadow-md"
      }`}
      data-testid={`card-event-${event.id}`}
    >
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5 ${
            isPast
              ? "bg-slate-100 dark:bg-slate-800"
              : isImminent
              ? "bg-blue-100 dark:bg-blue-900/40"
              : "bg-primary/10"
          }`}>
            {isPast
              ? <CalendarCheck className="w-4 h-4 text-slate-500" />
              : isImminent
              ? <CalendarClock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              : <Calendar className="w-4 h-4 text-primary" />
            }
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2 flex-wrap mb-1">
              <p className="font-semibold text-sm leading-snug" data-testid={`text-event-title-${event.id}`}>
                {event.title}
              </p>
              <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold flex-shrink-0 ${
                isPast
                  ? "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                  : isImminent
                  ? "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
                  : "bg-primary/10 text-primary"
              }`} data-testid={`badge-event-time-${event.id}`}>
                <Clock className="w-3 h-3" />
                {relTime}
              </span>
            </div>

            <p className="text-xs text-muted-foreground mb-2" data-testid={`text-event-date-${event.id}`}>
              {formatDateTime(startTime)}
            </p>

            {event.customer && (
              <div className="flex items-center gap-1 mb-2">
                <User className="w-3 h-3 text-muted-foreground" />
                <span className="text-xs text-muted-foreground" data-testid={`text-event-customer-${event.id}`}>
                  {event.customer.name}
                </span>
              </div>
            )}

            {event.description && (
              <p className="text-xs text-foreground/70 leading-relaxed mb-2">{event.description}</p>
            )}

            {(event.openQuotes?.length ?? 0) > 0 && (
              <div className="flex gap-1.5 flex-wrap mb-2">
                {event.openQuotes!.map((q: any) => (
                  <Link key={q.id} href={`/quotes/${q.id}`}>
                    <span className="inline-flex items-center gap-1 text-[11px] rounded-md bg-background border px-2 py-0.5 font-medium text-primary cursor-pointer hover:underline transition-all" data-testid={`link-event-quote-${q.id}`}>
                      <FileText className="w-3 h-3" />
                      {q.docNumber || "Draft"} — {Number(q.total).toLocaleString()} {q.currency}
                    </span>
                  </Link>
                ))}
              </div>
            )}

            {event.briefing && (
              <div className="bg-muted/60 rounded-md p-2.5 border">
                <p className="text-[11px] font-medium text-muted-foreground mb-1 flex items-center gap-1">
                  AI Briefing
                </p>
                <p className="text-xs leading-relaxed" data-testid={`text-event-briefing-${event.id}`}>
                  {event.briefing}
                </p>
              </div>
            )}

            {event.noteId && (
              <div className="flex items-center gap-1 mt-2">
                <StickyNote className="w-3 h-3 text-muted-foreground" />
                <span className="text-[11px] text-muted-foreground">Created from a sales note</span>
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function CalendarPage() {
  const { data: allEvents = [], isLoading } = useQuery<EnrichedEvent[]>({
    queryKey: ["/api/calendar-events/upcoming"],
    queryFn: async () => {
      const res = await fetch("/api/calendar-events/upcoming?hours=8760");
      if (!res.ok) throw new Error("Failed to fetch events");
      return res.json();
    },
  });

  const now = Date.now();
  const upcoming = allEvents.filter(e => new Date(e.startTime).getTime() >= now - 3600000).sort(
    (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
  );
  const past = allEvents.filter(e => new Date(e.startTime).getTime() < now - 3600000).sort(
    (a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime()
  );

  const today = allEvents.filter(e => {
    const d = new Date(e.startTime);
    const n = new Date();
    return d.toDateString() === n.toDateString();
  });

  const thisWeek = upcoming.filter(e => {
    const d = new Date(e.startTime);
    const n = new Date();
    return d.getTime() - n.getTime() < 7 * 86400000;
  });

  return (
    <div className="p-6 md:p-8 space-y-8 max-w-3xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Calendar</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Follow-up events extracted from your smart notes</p>
      </div>

      {!isLoading && allEvents.length > 0 && (
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: "Today", value: today.length, icon: CalendarCheck, color: "text-emerald-600" },
            { label: "This Week", value: thisWeek.length, icon: Calendar, color: "text-primary" },
            { label: "Total Events", value: allEvents.length, icon: CalendarClock, color: "text-violet-600" },
          ].map(({ label, value, icon: Icon, color }) => (
            <Card key={label}>
              <CardContent className="p-4 flex items-center gap-3">
                <Icon className={`w-5 h-5 flex-shrink-0 ${color}`} />
                <div>
                  <p className="text-xl font-bold leading-none" data-testid={`text-cal-${label.toLowerCase().replace(" ", "-")}`}>{value}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => (
            <Card key={i}>
              <CardContent className="p-4 space-y-2">
                <div className="flex gap-3">
                  <Skeleton className="h-8 w-8 rounded-lg" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-48" />
                    <Skeleton className="h-3 w-32" />
                    <Skeleton className="h-12 w-full" />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : allEvents.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center">
            <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
              <Inbox className="w-7 h-7 text-muted-foreground" />
            </div>
            <p className="font-medium mb-1">No calendar events yet</p>
            <p className="text-sm text-muted-foreground mb-4">
              Events are created automatically when you write smart notes with follow-up actions
            </p>
            <Link href="/notes">
              <span className="text-sm text-primary font-medium hover:underline cursor-pointer">
                Go to Notes to create your first event
              </span>
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-8">
          {upcoming.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-4">
                <CalendarClock className="w-4 h-4 text-primary" />
                <h2 className="text-base font-semibold tracking-tight">Upcoming</h2>
                <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold bg-primary/10 text-primary">
                  {upcoming.length}
                </span>
              </div>
              <div className="space-y-3">
                {upcoming.map(event => (
                  <EventCard key={event.id} event={event} isPast={false} />
                ))}
              </div>
            </div>
          )}

          {past.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-4">
                <CalendarCheck className="w-4 h-4 text-muted-foreground" />
                <h2 className="text-base font-semibold tracking-tight text-muted-foreground">Past Events</h2>
                <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold bg-muted text-muted-foreground">
                  {past.length}
                </span>
              </div>
              <div className="space-y-3">
                {past.map(event => (
                  <EventCard key={event.id} event={event} isPast={true} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
