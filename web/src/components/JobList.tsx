"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { JobCalendar } from "@/components/JobCalendar";
import { JobDragHandle } from "@/components/JobDragHandle";
import { PrintJobsControl } from "@/components/JobPrintSheet";
import { TrashIcon } from "@/components/TrashIcon";
import { api, type JobItem } from "@/lib/api";
import { dateKey, todayKey } from "@/lib/dates";
import { applyVisibleReorder } from "@/lib/reorder";

export function JobList({
  kind,
  detailBase,
  showPlanner = false,
  showPriority = false,
}: {
  kind: "primary" | "weekly" | "todo" | "desk";
  detailBase?: string;
  showPlanner?: boolean;
  showPriority?: boolean;
}) {
  const [items, setItems] = useState<JobItem[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const selectedDateRef = useRef(selectedDate);
  selectedDateRef.current = selectedDate;
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [dragList, setDragList] = useState<"day" | "all" | null>(null);
  const usePriority = showPlanner || showPriority;

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      try {
        const loaded = await api.listJobs(kind);
        if (cancelled) return;
        if (!showPlanner) {
          setItems(loaded);
          setError("");
          return;
        }

        const day = selectedDateRef.current;
        const undated = loaded.filter((item) => !dateKey(item.dueDate));
        setItems(
          loaded.map((item) =>
            dateKey(item.dueDate) ? item : { ...item, dueDate: day },
          ),
        );
        setError("");
        if (undated.length === 0) return;

        const saved = await Promise.all(
          undated.map((item) => api.updateJob(item.id, { dueDate: day })),
        );
        if (cancelled) return;
        const byId = new Map(saved.map((item) => [item.id, item]));
        setItems((prev) => prev.map((item) => byId.get(item.id) ?? item));
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Failed to load");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [kind, showPlanner]);

  const visible = useMemo(() => {
    if (!showPlanner) return items;
    return items.filter((item) => dateKey(item.dueDate) === selectedDate);
  }, [items, selectedDate, showPlanner]);

  const allJobs = useMemo(() => {
    const rank = new Map(items.map((item, index) => [item.id, index]));
    return [...items].sort((a, b) => {
      const byDate = dateKey(b.dueDate).localeCompare(dateKey(a.dueDate));
      if (byDate !== 0) return byDate;
      return (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0);
    });
  }, [items]);

  async function patch(id: string, data: Partial<JobItem> & { dueDate?: string | null; priority?: number; checked?: boolean }) {
    setItems((prev) => prev.map((x) => (x.id === id ? { ...x, ...data } : x)));
    const updated = await api.updateJob(id, data);
    setItems((prev) => prev.map((x) => (x.id === id ? updated : x)));
  }

  async function addItem() {
    if (!text.trim()) return;
    try {
      const created = await api.createJob(
        kind,
        text.trim(),
        showPlanner ? selectedDate : undefined,
      );
      setItems((prev) => [...prev, created]);
      setText("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to add");
    }
  }

  async function persistOrder(next: JobItem[]) {
    const previous = items;
    setItems(next);
    try {
      await api.reorderJobs(kind, next.map((item) => item.id));
    } catch (e) {
      setItems(previous);
      setError(e instanceof Error ? e.message : "Failed to reorder");
    }
  }

  function onDragStartRow(
    event: DragEvent<HTMLDivElement>,
    id: string,
    list: "day" | "all",
  ) {
    const target = event.target as HTMLElement;
    if (target.closest("input, button, select, textarea")) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", id);
    setDragId(id);
    setDragList(list);
  }

  function clearDrag() {
    setDragId(null);
    setOverId(null);
    setDragList(null);
  }

  function onDropRow(event: DragEvent<HTMLDivElement>, toId: string) {
    event.preventDefault();
    const fromId = event.dataTransfer.getData("text/plain") || dragId;
    const fromList = dragList;
    clearDrag();
    if (!fromId || fromList !== "day") return;
    const next = applyVisibleReorder(items, visible, fromId, toId);
    if (next === items) return;
    void persistOrder(next);
  }

  function onDropAll(event: DragEvent<HTMLDivElement>, toId: string) {
    event.preventDefault();
    const fromId = event.dataTransfer.getData("text/plain") || dragId;
    const fromList = dragList;
    clearDrag();
    if (!fromId || fromList !== "all") return;
    const from = items.find((item) => item.id === fromId);
    const to = items.find((item) => item.id === toId);
    if (!from || !to || dateKey(from.dueDate) !== dateKey(to.dueDate)) return;
    const dayItems = items.filter(
      (item) => dateKey(item.dueDate) === dateKey(from.dueDate),
    );
    const next = applyVisibleReorder(items, dayItems, fromId, toId);
    if (next === items) return;
    void persistOrder(next);
  }

  return (
    <div className="animate-rise space-y-6">
      <div className="no-print space-y-6">
      {showPlanner && (
        <JobCalendar
          items={items}
          selectedDate={selectedDate}
          onSelectDate={setSelectedDate}
        />
      )}

      <div className="panel flex flex-col gap-3 p-4 sm:flex-row">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void addItem()}
          placeholder="Enter job text"
          className="min-w-0 flex-1 border border-white/15 bg-black/40 px-4 py-3 text-white outline-none focus:border-yellow"
        />
        <button type="button" className="btn btn-primary" onClick={() => void addItem()}>
          <span>Add</span>
        </button>
      </div>

      {error && <p className="text-sm text-red-300">{error}</p>}
      {loading && <p className="text-mute">Loading…</p>}

      <div className="space-y-3">
        {visible.map((item, index) => (
          <div
            key={item.id}
            draggable
            className={`job-row ${item.checked ? "is-checked" : ""} ${dateKey(item.dueDate) === selectedDate ? "is-due" : ""} ${dragList === "day" && dragId === item.id ? "is-dragging" : ""} ${dragList === "day" && overId === item.id && dragId !== item.id ? "is-over" : ""}`}
            onDragStart={(event) => onDragStartRow(event, item.id, "day")}
            onDragEnd={clearDrag}
            onDragOver={(event) => {
              if (dragList !== "day") return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              if (overId !== item.id) setOverId(item.id);
            }}
            onDragLeave={() => {
              if (dragList === "day" && overId === item.id) setOverId(null);
            }}
            onDrop={(event) => onDropRow(event, item.id)}
          >
            <div className="job-main">
              <JobDragHandle index={index} />
              <input
                type="checkbox"
                className="check"
                checked={item.checked}
                onChange={(e) => void patch(item.id, { checked: e.target.checked })}
              />
              {detailBase ? (
                <Link
                  href={`${detailBase}?id=${item.id}&text=${encodeURIComponent(item.text)}`}
                  className="btn btn-primary job-title"
                  draggable={false}
                >
                  <span className="line-clamp-2">{item.text}</span>
                </Link>
              ) : (
                <span className="btn btn-primary job-title">
                  <span className="line-clamp-2">{item.text}</span>
                </span>
              )}
            </div>

            {showPlanner && (
              <input
                type="date"
                className="date-input job-date"
                value={dateKey(item.dueDate)}
                onChange={(e) =>
                  void patch(item.id, {
                    dueDate: e.target.value || null,
                  })
                }
                aria-label={`Date for ${item.text}`}
              />
            )}

            <div className="job-actions">
              {usePriority && (
                <div className="priority-group" role="group" aria-label="Priority">
                  {[1, 2, 3].map((level) => (
                    <button
                      key={level}
                      type="button"
                      className={`priority-btn prio-${level} ${(item.priority ?? 3) === level ? "is-active" : ""}`}
                      onClick={() => void patch(item.id, { priority: level })}
                    >
                      {level}
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                className="btn-trash"
                aria-label={`Delete ${item.text}`}
                onClick={async () => {
                  await api.deleteJob(item.id);
                  setItems((prev) => prev.filter((x) => x.id !== item.id));
                }}
              >
                <TrashIcon />
              </button>
            </div>
          </div>
        ))}
        {!loading && visible.length === 0 && (
          <p className="text-mute">
            {showPlanner ? "No jobs on this date." : "No jobs yet — add the first one."}
          </p>
        )}
      </div>
      </div>
      <PrintJobsControl jobs={visible} fetchNotes />
      {showPlanner && (
        <div className="no-print space-y-3">
          {allJobs.map((item, index) => (
            <div
              key={`all-${item.id}`}
              draggable
              className={`job-row ${item.checked ? "is-checked" : ""} ${dateKey(item.dueDate) === selectedDate ? "is-due" : ""} ${dragList === "all" && dragId === item.id ? "is-dragging" : ""} ${dragList === "all" && overId === item.id && dragId !== item.id ? "is-over" : ""}`}
              onDragStart={(event) => onDragStartRow(event, item.id, "all")}
              onDragEnd={clearDrag}
              onDragOver={(event) => {
                if (dragList !== "all") return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                if (overId !== item.id) setOverId(item.id);
              }}
              onDragLeave={() => {
                if (dragList === "all" && overId === item.id) setOverId(null);
              }}
              onDrop={(event) => onDropAll(event, item.id)}
            >
              <div className="job-main">
                <JobDragHandle index={index} />
                <input
                  type="checkbox"
                  className="check"
                  checked={item.checked}
                  onChange={(e) => void patch(item.id, { checked: e.target.checked })}
                />
                {detailBase ? (
                  <Link
                    href={`${detailBase}?id=${item.id}&text=${encodeURIComponent(item.text)}`}
                    className="btn btn-primary job-title"
                    draggable={false}
                  >
                    <span className="line-clamp-2">{item.text}</span>
                  </Link>
                ) : (
                  <span className="btn btn-primary job-title">
                    <span className="line-clamp-2">{item.text}</span>
                  </span>
                )}
              </div>

              <input
                type="date"
                className="date-input job-date"
                value={dateKey(item.dueDate)}
                onChange={(e) =>
                  void patch(item.id, {
                    dueDate: e.target.value || null,
                  })
                }
                aria-label={`Date for ${item.text}`}
              />

              <div className="job-actions">
                {usePriority && (
                  <div className="priority-group" role="group" aria-label="Priority">
                    {[1, 2, 3].map((level) => (
                      <button
                        key={level}
                        type="button"
                        className={`priority-btn prio-${level} ${(item.priority ?? 3) === level ? "is-active" : ""}`}
                        onClick={() => void patch(item.id, { priority: level })}
                      >
                        {level}
                      </button>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  className="btn-trash"
                  aria-label={`Delete ${item.text}`}
                  onClick={async () => {
                    await api.deleteJob(item.id);
                    setItems((prev) => prev.filter((x) => x.id !== item.id));
                  }}
                >
                  <TrashIcon />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
