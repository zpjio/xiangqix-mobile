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
