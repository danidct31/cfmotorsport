export function moveItem<T extends { id: string }>(
  items: T[],
  fromId: string,
  toId: string,
): T[] {
  if (fromId === toId) return items;
  const from = items.findIndex((item) => item.id === fromId);
  const to = items.findIndex((item) => item.id === toId);
  if (from < 0 || to < 0) return items;
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export function applyVisibleReorder<T extends { id: string }>(
  all: T[],
  visible: T[],
  fromId: string,
  toId: string,
): T[] {
  const nextVisible = moveItem(visible, fromId, toId);
  if (nextVisible === visible) return all;
  const visibleIds = new Set(visible.map((item) => item.id));
  let index = 0;
  return all.map((item) =>
    visibleIds.has(item.id) ? nextVisible[index++] : item,
  );
}
