/** Coalesce source events and discard reads superseded by a newer edit. */
export class SourceUpdates {
  private entries = new Map<string, { pending: boolean }>();
  private disposed = false;
  constructor(
    private read: (path: string) => Promise<string | undefined>,
    private publish: (path: string, source: string) => Promise<void>,
  ) {}
  changed(path: string): void {
    if (!this.disposed) this.entries.set(path, { pending: true });
  }
  async flush(): Promise<void> {
    await Promise.all(
      [...this.entries]
        .filter(([, entry]) => entry.pending)
        .map(async ([path, entry]) => {
          entry.pending = false;
          try {
            const source = await this.read(path);
            if (this.entries.get(path) === entry && source !== undefined)
              await this.publish(path, source);
          } finally {
            if (this.entries.get(path) === entry) this.entries.delete(path);
          }
        }),
    );
  }
  dispose(): void {
    this.disposed = true;
    this.entries.clear();
  }
}
