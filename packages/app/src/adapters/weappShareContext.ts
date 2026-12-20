export interface ActiveWeappSharePayload {
  title: string;
  path: string;
  imageUrl?: string;
}

let activeSharePayload: ActiveWeappSharePayload | null = null;

export function setActiveWeappSharePayload(payload: ActiveWeappSharePayload | null): void {
  activeSharePayload = payload;
}

export function getActiveWeappSharePayload(): ActiveWeappSharePayload | null {
  return activeSharePayload;
}

export function getActiveWeappTimelineShare(defaultTitle: string): { title: string; query?: string } {
  if (!activeSharePayload) {
    return { title: defaultTitle };
  }
  const qIdx = activeSharePayload.path.indexOf('?');
  const query = qIdx >= 0 ? activeSharePayload.path.slice(qIdx + 1) : undefined;
  return query
    ? { title: activeSharePayload.title, query }
    : { title: activeSharePayload.title };
}
