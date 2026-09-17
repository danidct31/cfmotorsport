"use client";

export function JobDragHandle({ index }: { index: number }) {
  return (
    <span className="job-order" title="Drag to reorder" aria-label={`Job ${index + 1}`}>
      {index + 1}
    </span>
  );
}
