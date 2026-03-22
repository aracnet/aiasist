import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "wouter";
import {
  CalendarClock, CalendarCheck, Clock, FileText,
  StickyNote, User, ChevronLeft, ChevronRight, Bell, AlertTriangle, ClipboardList,
} from "lucide-react";
import type { CalendarEvent } from "@shared/schema";

type EnrichedEvent = CalendarEvent & {
  customer?: { id: number; name: string } | null;
  openQuotes?: any[];
  recentNotes?: any[];
  briefing?: string | null;
  estimateId?: number;
  estimateStatus?: string;
  isOverdue?: boolean;
};

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function isSameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
}

function EventRow({ event }: { event: EnrichedEvent }) {
  const start = new Date(event.startTime);
  const timeStr = start.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const isNote = !!event.noteId;
  const isEstimate = !!event.estimateId;
  const isOverdue = !!event.isOverdue;

  let iconBg = "bg-primary/10";
  let icon = <CalendarClock className="w-3 h-3 text-primary" />;
  if (isNote) {
    iconBg = "bg-amber-100 dark:bg-amber-900/30";
    icon = <Bell className="w-3 h-3 text-amber-600 dark:text-amber-400" />;
  } else if (isEstimate) {
    iconBg = isOverdue ? "bg-red-100 dark:bg-red-900/30" : "bg-orange-100 dark:bg-orange-900/30";
    icon = isOverdue
      ? <AlertTriangle className="w-3 h-3 text-red-600 dark:text-red-400" />
      : <ClipboardList className="w-3 h-3 text-orange-600 dark:text-orange-400" />;
  }

  return (
    <div className="flex items-start gap-2 py-2 border-b last:border-0">
      <div className={`w-6 h-6 rounded flex items-center justify-center flex-shrink-0 mt-0.5 ${iconBg}`}>
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium leading-snug">{event.title}</p>
        <p className="text-xs text-muted-foreground mt-0.5">{timeStr}</p>
        {isEstimate && (
          <p className={`text-xs mt-0.5 font-medium ${isOverdue ? "text-red-600 dark:text-red-400" : "text-orange-600 dark:text-orange-400"}`}>
            {isOverdue ? "Expired" : "Upcoming deadline"}
            {event.estimateStatus && event.estimateStatus !== "expired" ? ` · ${event.estimateStatus}` : ""}
          </p>
        )}
        {event.customer && (
          <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
            <User className="w-3 h-3" /> {event.customer.name}
          </p>
        )}
        {event.description && !isEstimate && (
          <p className="text-xs text-foreground/60 mt-0.5 line-clamp-2">{event.description}</p>
        )}
        {isNote && (
          <Link href={`/notes?highlight=${event.noteId}`}>
            <span className="inline-flex items-center gap-1 text-[11px] rounded bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 px-1.5 py-0.5 text-amber-700 dark:text-amber-400 cursor-pointer hover:underline mt-1">
              <StickyNote className="w-2.5 h-2.5" />
              View note
            </span>
          </Link>
        )}
        {isEstimate && (
          <Link href={`/estimates/${event.estimateId}`}>
            <span className={`inline-flex items-center gap-1 text-[11px] rounded px-1.5 py-0.5 border cursor-pointer hover:underline mt-1 ${isOverdue ? "bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-700 dark:text-red-400" : "bg-orange-50 dark:bg-orange-900/20 border-orange-200 dark:border-orange-800 text-orange-700 dark:text-orange-400"}`} data-testid={`link-estimate-${event.estimateId}`}>
              <ClipboardList className="w-2.5 h-2.5" />
              View estimate
            </span>
          </Link>
        )}
        {(event.openQuotes?.length ?? 0) > 0 && (
          <div className="flex gap-1 flex-wrap mt-1">
            {event.openQuotes!.map((q: any) => (
              <Link key={q.id} href={`/quotes/${q.id}`}>
                <span className="inline-flex items-center gap-1 text-[11px] rounded bg-background border px-1.5 py-0.5 text-primary cursor-pointer hover:underline">
                  <FileText className="w-2.5 h-2.5" />
                  {q.docNumber || "Draft"} — {Number(q.total).toLocaleString()} {q.currency}
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function CalendarPage() {
  const today = new Date();
  const [viewDate, setViewDate] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [selectedDay, setSelectedDay] = useState<Date | null>(today);

  const { data: allEvents = [], isLoading } = useQuery<EnrichedEvent[]>({
    queryKey: ["/api/calendar-events/upcoming"],
    queryFn: async () => {
      const res = await fetch("/api/calendar-events/upcoming?hours=8760");
      if (!res.ok) throw new Error("Failed to fetch events");
      return res.json();
    },
    staleTime: 0,
  });

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();

  // Build calendar grid
  const firstDay = new Date(year, month, 1).getDay(); // 0=Sun
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  // cells: null = empty padding, number = day
  const cells: (number | null)[] = [
    ...Array(firstDay).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  // Pad to full rows
  while (cells.length % 7 !== 0) cells.push(null);

  const prevMonth = () => setViewDate(new Date(year, month - 1, 1));
  const nextMonth = () => setViewDate(new Date(year, month + 1, 1));
  const goToday = () => { setViewDate(new Date(today.getFullYear(), today.getMonth(), 1)); setSelectedDay(today); };

  const eventsForDay = (day: number) => {
    const d = new Date(year, month, day);
    return allEvents.filter(e => isSameDay(new Date(e.startTime), d));
  };

  const selectedEvents = selectedDay
    ? allEvents.filter(e => isSameDay(new Date(e.startTime), selectedDay)).sort(
        (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
      )
    : [];

  const todayEvents = allEvents.filter(e => isSameDay(new Date(e.startTime), today));
  const monthEvents = allEvents.filter(e => {
    const d = new Date(e.startTime);
    return d.getFullYear() === year && d.getMonth() === month;
  });
  const overdueEstimates = allEvents.filter((e: any) => e.estimateId && e.isOverdue);
  const upcomingEstimates = allEvents.filter((e: any) => e.estimateId && !e.isOverdue);

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-5xl mx-auto">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Calendar</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Follow-up events, note reminders, and estimate expiry deadlines</p>
        </div>
        <Button variant="outline" size="sm" onClick={goToday} data-testid="button-today">Today</Button>
      </div>

      {/* Stats */}
      {!isLoading && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: "Today", value: todayEvents.length, icon: CalendarCheck, color: "text-emerald-600" },
            { label: "This Month", value: monthEvents.length, icon: CalendarClock, color: "text-primary" },
            { label: "Expiring", value: upcomingEstimates.length, icon: ClipboardList, color: "text-orange-500" },
            { label: "Expired", value: overdueEstimates.length, icon: AlertTriangle, color: "text-red-500" },
          ].map(({ label, value, icon: Icon, color }) => (
            <Card key={label}>
              <CardContent className="p-4 flex items-center gap-3">
                <Icon className={`w-5 h-5 flex-shrink-0 ${color}`} />
                <div>
                  <p className="text-xl font-bold leading-none">{value}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Legend */}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-primary inline-block" />Calendar event</span>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" />Note reminder</span>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-orange-400 inline-block" />Estimate deadline</span>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block" />Expired estimate</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-6">
        {/* Monthly grid */}
        <Card>
          <CardContent className="p-4">
            {/* Month nav */}
            <div className="flex items-center justify-between mb-4">
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={prevMonth} data-testid="button-prev-month">
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <h2 className="font-semibold text-base" data-testid="text-month-label">
                {MONTHS[month]} {year}
              </h2>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={nextMonth} data-testid="button-next-month">
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>

            {/* Day headers */}
            <div className="grid grid-cols-7 mb-1">
              {DAYS.map(d => (
                <div key={d} className="text-center text-xs font-medium text-muted-foreground py-1">{d}</div>
              ))}
            </div>

            {/* Day cells */}
            {isLoading ? (
              <div className="grid grid-cols-7 gap-1">
                {Array(35).fill(0).map((_, i) => (
                  <Skeleton key={i} className="h-10 rounded" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-7 gap-0.5">
                {cells.map((day, idx) => {
                  if (day === null) {
                    return <div key={`empty-${idx}`} className="h-12" />;
                  }
                  const cellDate = new Date(year, month, day);
                  const isToday = isSameDay(cellDate, today);
                  const isSelected = selectedDay ? isSameDay(cellDate, selectedDay) : false;
                  const dayEvents = eventsForDay(day);
                  const hasEvents = dayEvents.length > 0;

                  return (
                    <button
                      key={day}
                      onClick={() => setSelectedDay(cellDate)}
                      data-testid={`day-cell-${year}-${month + 1}-${day}`}
                      className={`h-12 flex flex-col items-center justify-start pt-1 rounded-lg text-sm transition-colors relative
                        ${isSelected ? "bg-primary text-primary-foreground" : isToday ? "bg-primary/10 font-semibold text-primary" : "hover:bg-muted"}
                      `}
                    >
                      <span className="leading-none">{day}</span>
                      {hasEvents && (
                        <div className="flex gap-0.5 mt-1 flex-wrap justify-center px-1">
                          {dayEvents.slice(0, 3).map((e: any, i) => (
                            <span
                              key={i}
                              className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                                e.noteId
                                  ? "bg-amber-400"
                                  : e.estimateId
                                    ? e.isOverdue ? "bg-red-500" : "bg-orange-400"
                                    : isSelected ? "bg-primary-foreground" : "bg-primary"
                              }`}
                            />
                          ))}
                          {dayEvents.length > 3 && (
                            <span className={`text-[9px] leading-none ${isSelected ? "text-primary-foreground/70" : "text-muted-foreground"}`}>
                              +{dayEvents.length - 3}
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Selected day events */}
        <Card>
          <CardContent className="p-4">
            {selectedDay ? (
              <>
                <h3 className="font-semibold text-sm mb-3 flex items-center gap-2" data-testid="text-selected-day">
                  <CalendarCheck className="w-4 h-4 text-primary" />
                  {selectedDay.toLocaleDateString("en-US", { weekday: "long", day: "numeric", month: "long" })}
                </h3>
                {selectedEvents.length === 0 ? (
                  <div className="text-center py-8">
                    <StickyNote className="w-8 h-8 text-muted-foreground/40 mx-auto mb-2" />
                    <p className="text-sm text-muted-foreground">No events for this day</p>
                  </div>
                ) : (
                  <div>
                    {selectedEvents.map(event => (
                      <EventRow key={event.id} event={event} />
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="text-center py-8 text-muted-foreground">
                <p className="text-sm">Select a day</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
