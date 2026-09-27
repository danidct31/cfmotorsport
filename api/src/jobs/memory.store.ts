import { ListKind } from '@prisma/client';
import { randomUUID } from 'crypto';

export type MemItem = {
  id: string;
  kind: ListKind;
  text: string;
  checked: boolean;
  dueDate: Date | null;
  priority: number;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
};

export type MemNote = {
  id: string;
  parentId: string;
  text: string;
  checked: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
};

function nextOrder(values: number[]) {
  return values.length === 0 ? 0 : Math.max(...values) + 1;
}

export class MemoryStore {
  items: MemItem[] = [];
  notes: MemNote[] = [];

  createItem(kind: ListKind, text: string, dueDate: Date | null = null): MemItem {
    const now = new Date();
    const item: MemItem = {
      id: randomUUID(),
      kind,
      text,
      checked: false,
      dueDate,
      priority: 3,
      sortOrder: nextOrder(
        this.items.filter((i) => i.kind === kind).map((i) => i.sortOrder),
      ),
      createdAt: now,
      updatedAt: now,
    };
    this.items.push(item);
    return item;
  }

  createNote(parentId: string, text: string): MemNote {
    const now = new Date();
    const note: MemNote = {
      id: randomUUID(),
      parentId,
      text,
      checked: false,
      sortOrder: nextOrder(
        this.notes.filter((n) => n.parentId === parentId).map((n) => n.sortOrder),
      ),
      createdAt: now,
      updatedAt: now,
    };
    this.notes.push(note);
    return note;
  }

  reorderItems(kind: ListKind, orderedIds: string[]) {
    this.applyOrder(
      this.items.filter((i) => i.kind === kind),
      orderedIds,
    );
  }

  reorderNotes(parentId: string, orderedIds: string[]) {
    this.applyOrder(
      this.notes.filter((n) => n.parentId === parentId),
      orderedIds,
    );
  }

  private applyOrder(
    records: Array<{ id: string; sortOrder: number; updatedAt: Date }>,
    orderedIds: string[],
  ) {
    const known = new Set(records.map((r) => r.id));
    const seen = new Set<string>();
    const ordered = orderedIds.filter((id) => known.has(id) && !seen.has(id) && (seen.add(id), true));
    for (const record of [...records].sort((a, b) => a.sortOrder - b.sortOrder)) {
      if (!seen.has(record.id)) ordered.push(record.id);
    }
    const rank = new Map(ordered.map((id, index) => [id, index]));
    const now = new Date();
    for (const record of records) {
      const next = rank.get(record.id);
      if (next === undefined) continue;
      record.sortOrder = next;
      record.updatedAt = now;
    }
  }
}

export const memoryStore = new MemoryStore();
