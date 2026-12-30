import type { StoredThemeMeta, StoredThemeFile, ThemeStore } from '../../src/lib/themeStore.ts';

/** In-memory stand-in for the private Blob store, shared by the API tests. */
export class MemoryThemeStore implements ThemeStore {
  metas = new Map<string, StoredThemeMeta>();
  files = new Map<string, string>();

  addMeta(meta: StoredThemeMeta): void {
    this.metas.set(meta.id, JSON.parse(JSON.stringify(meta)));
  }

  addFile(id: string, content: string): void {
    this.files.set(id, content);
  }

  async listMetas(): Promise<StoredThemeMeta[]> {
    return [...this.metas.values()]
      .map((meta) => JSON.parse(JSON.stringify(meta)) as StoredThemeMeta)
      .sort((a, b) => {
        const aTime = Date.parse(a.uploadedAt);
        const bTime = Date.parse(b.uploadedAt);
        const diff = (Number.isNaN(bTime) ? 0 : bTime) - (Number.isNaN(aTime) ? 0 : aTime);
        return diff !== 0 ? diff : a.id.localeCompare(b.id);
      });
  }

  async readMeta(id: string): Promise<StoredThemeMeta | null> {
    const meta = this.metas.get(id);
    return meta ? (JSON.parse(JSON.stringify(meta)) as StoredThemeMeta) : null;
  }

  async writeMeta(meta: StoredThemeMeta): Promise<void> {
    this.metas.set(meta.id, JSON.parse(JSON.stringify(meta)));
  }

  async readFile(meta: Pick<StoredThemeMeta, 'id'>): Promise<StoredThemeFile | null> {
    const content = this.files.get(meta.id);
    if (content === undefined) return null;
    const stream = new Response(content).body;
    if (!stream) return null;
    return { stream, size: new TextEncoder().encode(content).byteLength };
  }

  async createSubmission(id: string, meta: StoredThemeMeta, fileText: string): Promise<void> {
    this.files.set(id, fileText);
    this.metas.set(id, JSON.parse(JSON.stringify(meta)) as StoredThemeMeta);
  }

  async replaceSubmission(
    _previous: StoredThemeMeta,
    meta: StoredThemeMeta,
    fileText: string,
  ): Promise<StoredThemeMeta> {
    this.files.set(meta.id, fileText);
    this.metas.set(meta.id, JSON.parse(JSON.stringify(meta)) as StoredThemeMeta);
    return JSON.parse(JSON.stringify(meta)) as StoredThemeMeta;
  }

  async deleteSubmission(id: string): Promise<void> {
    this.metas.delete(id);
    this.files.delete(id);
  }
}
