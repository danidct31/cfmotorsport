"use client";

import Link from "next/link";
import { useEffect, useState, type DragEvent } from "react";
import { JobDragHandle } from "@/components/JobDragHandle";
import { PrintJobsControl } from "@/components/JobPrintSheet";
import { TrashIcon } from "@/components/TrashIcon";
import { api, type JobItem } from "@/lib/api";
import { moveItem } from "@/lib/reorder";

export function NoteList({
  parentId,
  title,
  backHref,
}: {
  parentId: string;
  title: string;
  backHref: string;
}) {
  const [items, setItems] = useState<JobItem[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  useEffect(() => {
    api
      .listNotes(parentId)
      .then(setItems)
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load"));
  }, [parentId]);

  async function addItem() {
    if (!text.trim()) return;
    const created = await api.createNote(parentId, text.trim());
    setItems((prev) => [...prev, created]);
    setText("");
  }

  async function patch(id: string, data: { checked: boolean }) {
    setItems((prev) => prev.map((x) => (x.id === id ? { ...x, ...data } : x)));
    await api.updateNote(id, data);
  }

  async function persistOrder(next: JobItem[]) {
    const previous = items;
    setItems(next);
    try {
      await api.reorderNotes(parentId, next.map((item) => item.id));
    } catch (e) {
      setItems(previous);
      setError(e instanceof Error ? e.message : "Failed to reorder");
    }
  }

  function onDragStartRow(event: DragEvent<HTMLDivElement>, id: string) {
    const target = event.target as HTMLElement;
    if (target.closest("input, button, select, textarea")) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", id);
    setDragId(id);
  }

  function onDropRow(event: DragEvent<HTMLDivElement>, toId: string) {
    event.preventDefault();
    const fromId = event.dataTransfer.getData("text/plain") || dragId;
    setDragId(null);
    setOverId(null);
    if (!fromId) return;
    const next = moveItem(items, fromId, toId);
    if (next === items) return;
    void persistOrder(next);
  }

  return (
    <div className="animate-rise space-y-6">
      <div className="no-print space-y-6">
      <div className="flex items-center gap-3">
        <Link href={backHref} className="back-arrow" aria-label="Back">
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </Link>
        <p className="text-lg text-white/80">
          Job: <span className="cf-mark font-display font-bold">{title}</span>
        </p>
      </div>

      <div className="panel flex flex-col gap-3 p-4 sm:flex-row">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void addItem()}
          placeholder="Add a task for this job"
          className="min-w-0 flex-1 border border-white/15 bg-black/40 px-4 py-3 text-white outline-none focus:border-yellow"
        />
        <button type="button" className="btn btn-primary" onClick={() => void addItem()}>
          <span>Add</span>
        </button>
      </div>

      {error && <p className="text-sm text-red-300">{error}</p>}

      <div className="space-y-3">
        {items.map((item, index) => (
          <div
            key={item.id}
            draggable
            className={`job-row ${item.checked ? "is-checked" : ""} ${dragId === item.id ? "is-dragging" : ""} ${overId === item.id && dragId !== item.id ? "is-over" : ""}`}
            onDragStart={(event) => onDragStartRow(event, item.id)}
            onDragEnd={() => {
              setDragId(null);
              setOverId(null);
            }}
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              if (overId !== item.id) setOverId(item.id);
            }}
            onDragLeave={() => {
              if (overId === item.id) setOverId(null);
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
              <span className="btn btn-primary job-title">
                <span className="line-clamp-2">{item.text}</span>
              </span>
            </div>

            <div className="job-actions">
              <button
                type="button"
                className="btn-trash"
                aria-label={`Delete ${item.text}`}
                onClick={async () => {
                  await api.deleteNote(item.id);
                  setItems((prev) => prev.filter((x) => x.id !== item.id));
                }}
              >
                <TrashIcon />
              </button>
            </div>
          </div>
        ))}
      </div>
      </div>
      <PrintJobsControl
        jobs={[
          {
            id: parentId,
            text: title,
            checked: false,
            notes: items,
          },
        ]}
      />
    </div>
  );
}
