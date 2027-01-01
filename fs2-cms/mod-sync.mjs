import cache from "../frozenserver2/js/mod-cache.js";

export class ModSync {
  constructor(store) {
    this.store = store;
    store.db.exec("CREATE TABLE IF NOT EXISTS mod_cache (id INTEGER PRIMARY KEY CHECK(id=1), records TEXT NOT NULL)");
    const row = store.db.prepare("SELECT records FROM mod_cache WHERE id=1").get();
    this.records = row ? JSON.parse(row.records) : {};
  }

  snapshot() {
    return cache.merge(this.store.publishedMods, this.records);
  }

  status() {
    return {...cache.status(this.store.publishedMods, this.snapshot()), running: Boolean(this.pending)};
  }

  async refresh(force = false) {
    if (this.pending) {
      await this.pending;
      return this.refresh();
    }
    const config = this.store.publishedMods;
    const status = this.status();
    if (status.next === null || (!force && status.next > Date.now())) return;
    this.pending = cache.update(config, this.records, force).then(records => {
      // A publish may have changed the list while requests were in flight.
      const active = cache.merge(this.store.publishedMods, records);
      this.store.db.prepare("INSERT OR REPLACE INTO mod_cache (id,records) VALUES (1,?)").run(JSON.stringify(active));
      this.records = active;
    }).finally(() => { this.pending = null; });
    await this.pending;
  }

  start() {
    const tick = async () => {
      try {
        await this.refresh();
      } catch (error) {
        console.error("Mod cache refresh failed", error.message);
      }
      const next = this.status().next;
      this.timer = setTimeout(tick, Math.max(10000, Math.min(60000, (next ?? Infinity) - Date.now()))).unref();
    };
    return tick();
  }
}
