"use client";

import { useMemo, useState } from "react";
import { Calendar as CalendarIcon, X } from "lucide-react";
import type { DayButton as DayButtonType, Locale } from "react-day-picker";
import { Calendar, CalendarDayButton } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  formatDateKeyLabel,
  formatFullDateKey,
  fromDateKey,
  toLocalDateKey,
} from "@/lib/download-utils";
import { cn } from "@/lib/utils";

interface HistoryDatePickerProps {
  dateCounts: Map<string, number>;
  selectedDateKey: string | null;
  onSelectDate: (dateKey: string | null) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: "start" | "center" | "end";
  triggerLabel?: string;
  triggerVariant?: "outline" | "default" | "secondary" | "ghost";
  triggerSize?: "default" | "sm" | "lg" | "icon";
  triggerClassName?: string;
  disabled?: boolean;
}

function ActiveDayButton({
  dateCounts,
  className,
  children,
  day,
  modifiers,
  locale,
  ...props
}: React.ComponentProps<typeof DayButtonType> & {
  dateCounts: Map<string, number>;
  locale?: Partial<Locale>;
}) {
  const key = toLocalDateKey(day.date);
  const count = dateCounts.get(key) ?? 0;
  const isSelected = Boolean(modifiers.selected);

  return (
    <CalendarDayButton
      day={day}
      modifiers={modifiers}
      locale={locale}
      title={
        count > 0
          ? `${count} download${count === 1 ? "" : "s"} · ${formatFullDateKey(key)}`
          : "No downloads on this day"
      }
      className={cn(
        count > 0 && "font-semibold",
        count === 0 && "opacity-35",
        className,
      )}
      {...props}
    >
      <span className="leading-none">{children}</span>
      {count > 0 && (
        <span
          aria-hidden="true"
          className={cn(
            "absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full opacity-100!",
            isSelected
              ? "bg-primary-foreground"
              : "bg-indigo-500 dark:bg-indigo-400",
          )}
        />
      )}
    </CalendarDayButton>
  );
}

export function HistoryDatePicker({
  dateCounts,
  selectedDateKey,
  onSelectDate,
  open: controlledOpen,
  onOpenChange,
  align = "end",
  triggerLabel,
  triggerVariant,
  triggerSize = "sm",
  triggerClassName,
  disabled = false,
}: HistoryDatePickerProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  };

  const sortedActiveKeys = useMemo(
    () => Array.from(dateCounts.keys()).sort((a, b) => b.localeCompare(a)),
    [dateCounts],
  );

  const defaultMonth = useMemo(() => {
    if (selectedDateKey) return fromDateKey(selectedDateKey);
    if (sortedActiveKeys.length > 0) return fromDateKey(sortedActiveKeys[0]);
    return new Date();
  }, [selectedDateKey, sortedActiveKeys]);

  const [visibleMonth, setVisibleMonth] = useState<Date>(defaultMonth);

  const handleOpenChange = (next: boolean) => {
    if (next) {
      setVisibleMonth(defaultMonth);
    }
    setOpen(next);
  };

  const monthBounds = useMemo(() => {
    if (sortedActiveKeys.length === 0) return { startMonth: undefined, endMonth: undefined };
    const newest = fromDateKey(sortedActiveKeys[0]);
    const oldest = fromDateKey(sortedActiveKeys[sortedActiveKeys.length - 1]);
    return {
      startMonth: new Date(oldest.getFullYear(), oldest.getMonth(), 1),
      endMonth: new Date(newest.getFullYear(), newest.getMonth(), 1),
    };
  }, [sortedActiveKeys]);

  const recentQuickDays = sortedActiveKeys.slice(0, 4);
  const selectedDate = selectedDateKey ? fromDateKey(selectedDateKey) : undefined;
  const resolvedVariant = triggerVariant ?? (selectedDateKey ? "secondary" : "outline");

  const labelText =
    triggerLabel ??
    (selectedDateKey ? formatDateKeyLabel(selectedDateKey) : "Date history");

  return (
    <Popover open={isOpen} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant={resolvedVariant}
          size={triggerSize}
          disabled={disabled}
          className={cn(
            "gap-1.5 whitespace-nowrap",
            selectedDateKey &&
              "border-indigo-500/40 bg-indigo-500/10 text-indigo-700 hover:bg-indigo-500/15 dark:text-indigo-300",
            triggerClassName,
          )}
          aria-label="Filter downloads by date history"
        >
          <CalendarIcon className="size-3.5 shrink-0" />
          <span>{labelText}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align={align}
        sideOffset={8}
        className="w-auto min-w-70 rounded-xl border bg-popover/95 p-0 shadow-xl backdrop-blur-xl"
      >
        <div className="flex items-center justify-between gap-3 border-b px-3.5 py-2.5">
          <div className="min-w-0">
            <p className="text-sm font-semibold leading-tight">Download history</p>
            <p className="text-[11px] text-muted-foreground">
              {sortedActiveKeys.length === 0
                ? "No active download days yet"
                : `${sortedActiveKeys.length} active day${sortedActiveKeys.length === 1 ? "" : "s"} enabled`}
            </p>
          </div>
          {selectedDateKey && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
              onClick={() => {
                onSelectDate(null);
                setOpen(false);
              }}
            >
              <X className="size-3" /> Clear
            </Button>
          )}
        </div>

        <div className="flex justify-center p-2">
          <Calendar
            mode="single"
            selected={selectedDate}
            month={visibleMonth}
            onMonthChange={setVisibleMonth}
            startMonth={monthBounds.startMonth}
            endMonth={monthBounds.endMonth}
            showOutsideDays={false}
            disabled={(date) => !dateCounts.has(toLocalDateKey(date))}
            onSelect={(date) => {
              if (!date) {
                onSelectDate(null);
              } else {
                const key = toLocalDateKey(date);
                if (dateCounts.has(key)) {
                  onSelectDate(key);
                }
              }
              setOpen(false);
            }}
            className="[--cell-size:--spacing(9)] bg-transparent p-1"
            components={{
              DayButton: (dayButtonProps) => (
                <ActiveDayButton dateCounts={dateCounts} {...dayButtonProps} />
              ),
            }}
          />
        </div>

        {recentQuickDays.length > 0 && (
          <div className="space-y-2 border-t bg-muted/30 px-3 py-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-muted-foreground">
                Recent active days
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                <span className="size-1.5 rounded-full bg-indigo-500 dark:bg-indigo-400" />
                Has downloads
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {recentQuickDays.map((key) => {
                const count = dateCounts.get(key) ?? 0;
                const active = key === selectedDateKey;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      onSelectDate(active ? null : key);
                      setOpen(false);
                    }}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                      active
                        ? "border-indigo-500/60 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                        : "border-border/80 bg-background/70 text-foreground/85 hover:border-indigo-500/40 hover:bg-muted",
                    )}
                  >
                    <span>{formatDateKeyLabel(key)}</span>
                    <span className="rounded-full bg-muted px-1.5 py-px text-[10px] tabular-nums text-muted-foreground">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
