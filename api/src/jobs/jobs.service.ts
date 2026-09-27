import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ListKind } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { memoryStore } from './memory.store';

export type JobPatch = {
  text?: string;
  checked?: boolean;
  dueDate?: string | null;
  priority?: number;
};

function parseDueDate(value?: string | null): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const date = new Date(`${value}T12:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    throw new BadRequestException('dueDate must be YYYY-MM-DD');
  }
  return date;
}

function parsePriority(value?: number): number | undefined {
  if (value === undefined) return undefined;
  if (![1, 2, 3].includes(value)) {
    throw new BadRequestException('priority must be 1, 2, or 3');
  }
  return value;
}

function parseOrderedIds(orderedIds?: string[]) {
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
    throw new BadRequestException('orderedIds is required');
  }
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const id of orderedIds) {
    if (typeof id !== 'string' || !id.trim() || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  if (ids.length === 0) {
    throw new BadRequestException('orderedIds is required');
  }
  return ids;
}

function mergeOrder<T extends { id: string; sortOrder: number }>(
  records: T[],
  orderedIds: string[],
) {
  const known = new Set(records.map((r) => r.id));
  const seen = new Set<string>();
  const ordered = orderedIds.filter(
    (id) => known.has(id) && !seen.has(id) && (seen.add(id), true),
  );
  for (const record of [...records].sort((a, b) => a.sortOrder - b.sortOrder)) {
    if (!seen.has(record.id)) ordered.push(record.id);
  }
  return ordered;
}

@Injectable()
export class JobsService {
  constructor(private readonly prisma: PrismaService) {}

  private kindFromPath(kind: string): ListKind {
    const map: Record<string, ListKind> = {
      primary: ListKind.PRIMARY,
      weekly: ListKind.WEEKLY,
      todo: ListKind.TODO,
      desk: ListKind.DESK,
    };
    const value = map[kind];
    if (!value) throw new BadRequestException(`Unknown list kind: ${kind}`);
    return value;
  }

  async list(kindParam: string) {
    const kind = this.kindFromPath(kindParam);
    if (!this.prisma.connected) {
      return memoryStore.items
        .filter((i) => i.kind === kind)
        .sort((a, b) => a.sortOrder - b.sortOrder);
    }
    return this.prisma.jobItem.findMany({
      where: { kind },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async create(kindParam: string, text?: string, dueDateRaw?: string | null) {
    if (!text?.trim()) throw new BadRequestException('text is required');
    const dueDate = parseDueDate(dueDateRaw);
    const kind = this.kindFromPath(kindParam);
    if (!this.prisma.connected) {
      return memoryStore.createItem(kind, text.trim(), dueDate ?? null);
    }
    const max = await this.prisma.jobItem.aggregate({
      where: { kind },
      _max: { sortOrder: true },
    });
    return this.prisma.jobItem.create({
      data: {
        kind,
        text: text.trim(),
        priority: 3,
        sortOrder: (max._max.sortOrder ?? -1) + 1,
        ...(dueDate ? { dueDate } : {}),
      },
    });
  }

  async update(id: string, data: JobPatch) {
    if (
      data.text === undefined &&
      data.checked === undefined &&
      data.dueDate === undefined &&
      data.priority === undefined
    ) {
      throw new BadRequestException('Nothing to update');
    }

    const dueDate = parseDueDate(data.dueDate);
    const priority = parsePriority(data.priority);

    if (!this.prisma.connected) {
      const item = memoryStore.items.find((i) => i.id === id);
      if (!item) throw new NotFoundException('Item not found');
      if (data.text !== undefined) item.text = data.text;
      if (data.checked !== undefined) item.checked = data.checked;
      if (dueDate !== undefined) item.dueDate = dueDate;
      if (priority !== undefined) item.priority = priority;
      item.updatedAt = new Date();
      return item;
    }
    try {
      return await this.prisma.jobItem.update({
        where: { id },
        data: {
          ...(data.text !== undefined ? { text: data.text } : {}),
          ...(data.checked !== undefined ? { checked: data.checked } : {}),
          ...(dueDate !== undefined ? { dueDate } : {}),
          ...(priority !== undefined ? { priority } : {}),
        },
      });
    } catch {
      throw new NotFoundException('Item not found');
    }
  }

  async reorder(kindParam: string, orderedIds?: string[]) {
    const kind = this.kindFromPath(kindParam);
    const ids = parseOrderedIds(orderedIds);
    if (!this.prisma.connected) {
      memoryStore.reorderItems(kind, ids);
      return { ok: true };
    }
    const items = await this.prisma.jobItem.findMany({
      where: { kind },
      select: { id: true, sortOrder: true },
    });
    const ordered = mergeOrder(items, ids);
    await this.prisma.$transaction(
      ordered.map((id, sortOrder) =>
        this.prisma.jobItem.update({
          where: { id },
          data: { sortOrder },
        }),
      ),
    );
    return { ok: true };
  }

  async remove(id: string) {
    if (!this.prisma.connected) {
      const before = memoryStore.items.length;
      memoryStore.items = memoryStore.items.filter((i) => i.id !== id);
      memoryStore.notes = memoryStore.notes.filter((n) => n.parentId !== id);
      if (memoryStore.items.length === before) {
        throw new NotFoundException('Item not found');
      }
      return { ok: true };
    }
    try {
      await this.prisma.jobNote.deleteMany({ where: { parentId: id } });
      await this.prisma.jobItem.delete({ where: { id } });
      return { ok: true };
    } catch {
      throw new NotFoundException('Item not found');
    }
  }

  async listNotes(parentId: string) {
    if (!this.prisma.connected) {
      return memoryStore.notes
        .filter((n) => n.parentId === parentId)
        .sort((a, b) => a.sortOrder - b.sortOrder);
    }
    return this.prisma.jobNote.findMany({
      where: { parentId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async createNote(parentId: string, text?: string) {
    if (!text?.trim()) throw new BadRequestException('text is required');
    if (!this.prisma.connected) {
      return memoryStore.createNote(parentId, text.trim());
    }
    const max = await this.prisma.jobNote.aggregate({
      where: { parentId },
      _max: { sortOrder: true },
    });
    return this.prisma.jobNote.create({
      data: {
        parentId,
        text: text.trim(),
        sortOrder: (max._max.sortOrder ?? -1) + 1,
      },
    });
  }

  async updateNote(
    id: string,
    data: { text?: string; checked?: boolean },
  ) {
    if (data.text === undefined && data.checked === undefined) {
      throw new BadRequestException('Nothing to update');
    }
    if (!this.prisma.connected) {
      const note = memoryStore.notes.find((n) => n.id === id);
      if (!note) throw new NotFoundException('Note not found');
      if (data.text !== undefined) note.text = data.text;
      if (data.checked !== undefined) note.checked = data.checked;
      note.updatedAt = new Date();
      return note;
    }
    try {
      return await this.prisma.jobNote.update({
        where: { id },
        data: {
          ...(data.text !== undefined ? { text: data.text } : {}),
          ...(data.checked !== undefined ? { checked: data.checked } : {}),
        },
      });
    } catch {
      throw new NotFoundException('Note not found');
    }
  }

  async reorderNotes(parentId: string, orderedIds?: string[]) {
    const ids = parseOrderedIds(orderedIds);
    if (!this.prisma.connected) {
      memoryStore.reorderNotes(parentId, ids);
      return { ok: true };
    }
    const notes = await this.prisma.jobNote.findMany({
      where: { parentId },
      select: { id: true, sortOrder: true },
    });
    const ordered = mergeOrder(notes, ids);
    await this.prisma.$transaction(
      ordered.map((id, sortOrder) =>
        this.prisma.jobNote.update({
          where: { id },
          data: { sortOrder },
        }),
      ),
    );
    return { ok: true };
  }

  async removeNote(id: string) {
    if (!this.prisma.connected) {
      const before = memoryStore.notes.length;
      memoryStore.notes = memoryStore.notes.filter((n) => n.id !== id);
      if (memoryStore.notes.length === before) {
        throw new NotFoundException('Note not found');
      }
      return { ok: true };
    }
    try {
      await this.prisma.jobNote.delete({ where: { id } });
      return { ok: true };
    } catch {
      throw new NotFoundException('Note not found');
    }
  }

  async exportAll() {
    if (!this.prisma.connected) {
      return {
        exportedAt: new Date().toISOString(),
        source: 'memory' as const,
        jobs: [...memoryStore.items].sort((a, b) => a.sortOrder - b.sortOrder),
        notes: [...memoryStore.notes].sort((a, b) => a.sortOrder - b.sortOrder),
      };
    }
    const [jobs, notes] = await Promise.all([
      this.prisma.jobItem.findMany({
        orderBy: [{ kind: 'asc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.jobNote.findMany({
        orderBy: [{ parentId: 'asc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }],
      }),
    ]);
    return {
      exportedAt: new Date().toISOString(),
      source: 'postgres' as const,
      jobs,
      notes,
    };
  }
}
