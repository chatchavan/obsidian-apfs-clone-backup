"use strict";
// APFS Clone Backup: makes dated copies of the vault with `cp -c`, so unchanged
// files share their disk space. Plain JavaScript, no build step.
const { Plugin, PluginSettingTab, Setting, Notice, Platform } = require("obsidian");
const fs = require("fs");
const fsp = fs.promises;
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");

const DEFAULTS = {
  destination: "",    // existing folder on the same volume as the vault
  automatic: true,
  intervalHours: 24,
  keepDays: 30,       // 0 = keep forever
  keepAtLeast: 3,     // never prune below this many backups
};
const HOUR = 3600 * 1000;
const PARTIAL = ".partial";

const pad = (n) => String(n).padStart(2, "0");
const stamp = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_` +
  `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

// Date encoded in "<vault> YYYY-MM-DD_HHMMSS", or null for any other name.
function parseName(name, vaultName) {
  const prefix = vaultName.normalize("NFC") + " ";
  name = name.normalize("NFC");
  if (!name.startsWith(prefix)) return null;
  const m = /^(\d{4})-(\d\d)-(\d\d)_(\d\d)(\d\d)(\d\d)$/.exec(name.slice(prefix.length));
  if (!m) return null;
  const d = new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  return isNaN(d) ? null : d;
}

const isInside = (child, parent) => {
  const r = path.relative(parent, child);
  return r === "" || (r !== ".." && !r.startsWith(".." + path.sep) && !path.isAbsolute(r));
};

module.exports = class ApfsCloneBackup extends Plugin {
  async onload() {
    this.settings = Object.assign({}, DEFAULTS, await this.loadData());
    this.running = false;
    this.retryAfter = 0;
    if (!Platform.isMacOS) {
      new Notice("APFS Clone Backup only works on macOS.");
      return;
    }
    this.addCommand({ id: "back-up-now", name: "Back up now", callback: () => this.run(true) });
    this.addSettingTab(new BackupSettingTab(this.app, this));
    this.app.workspace.onLayoutReady(() => {
      this.registerInterval(window.setInterval(() => this.runIfDue(), 15 * 60 * 1000));
      const first = window.setTimeout(() => this.runIfDue(), 30 * 1000);
      this.register(() => window.clearTimeout(first));
    });
  }

  // Check the destination before anything is written or deleted.
  async resolvePaths() {
    const raw = this.settings.destination.trim();
    if (!raw) throw new Error("Choose a backup folder in the plugin settings.");
    const expanded = raw === "~" || raw.startsWith("~/") ? path.join(os.homedir(), raw.slice(1)) : raw;
    if (!path.isAbsolute(expanded)) throw new Error("The backup folder must be a full path.");
    const vault = await fsp.realpath(this.app.vault.adapter.getBasePath());
    let dest;
    try {
      dest = await fsp.realpath(expanded);
    } catch (e) {
      throw new Error(`Backup folder not found: ${expanded}`);
    }
    const [vs, ds] = await Promise.all([fsp.stat(vault), fsp.stat(dest)]);
    if (!ds.isDirectory()) throw new Error("The backup location is not a folder.");
    if (isInside(dest, vault)) throw new Error("The backup folder must be outside the vault.");
    if (dest.includes("/Library/Mobile Documents/")) throw new Error("The backup folder must not be in iCloud Drive.");
    if (vs.dev !== ds.dev) throw new Error("The backup folder is on a different volume, so space cannot be shared.");
    return { vault, dest, name: path.basename(vault) };
  }

  // Finished backups, newest first. Other files and folders are ignored.
  async list({ dest, name }) {
    const entries = await fsp.readdir(dest, { withFileTypes: true });
    return entries
      .filter((e) => e.isDirectory())
      .map((e) => ({ path: path.join(dest, e.name), date: parseName(e.name, name) }))
      .filter((b) => b.date)
      .sort((a, b) => b.date - a.date);
  }

  async runIfDue() {
    if (!this.settings.automatic || !this.settings.destination.trim()) return;
    if (this.running || Date.now() < this.retryAfter) return;
    try {
      const [latest] = await this.list(await this.resolvePaths());
      if (latest && Date.now() - latest.date < this.settings.intervalHours * HOUR) return;
    } catch (e) {
      return this.fail(e);
    }
    await this.run(false);
  }

  async run(manual) {
    if (this.running) {
      if (manual) new Notice("A backup is already running.");
      return;
    }
    this.running = true;
    let partial = null;
    try {
      const p = await this.resolvePaths();
      await this.removeStalePartials(p);
      const missing = await this.downloadPlaceholders(p.vault);
      const before = await this.freeBytes(p.dest);
      const final = path.join(p.dest, `${p.name} ${stamp(new Date())}`);
      if (fs.existsSync(final)) throw new Error("A backup with this name already exists.");
      // Copy under a temporary name, so an interrupted copy never looks finished.
      partial = final + PARTIAL;
      await this.clone(p.vault, partial);
      await fsp.rename(partial, final);
      partial = null;
      const after = await this.freeBytes(p.dest);

      let pruneError = null;
      let removed = 0;
      try {
        removed = await this.prune(p);
      } catch (e) {
        pruneError = e;
      }
      this.retryAfter = 0;
      if (missing.length) {
        console.warn("APFS Clone Backup: not downloaded from iCloud", missing);
        new Notice(`Backup made, but ${missing.length} file(s) could not be downloaded from iCloud. See the developer console.`, 0);
      }
      if (pruneError) {
        console.error("APFS Clone Backup: clean-up failed", pruneError);
        new Notice(`Backup made, but old copies could not be removed: ${pruneError.message}`, 10000);
      }
      if (manual) {
        const used = before === null || after === null ? "" :
          ` Free disk space fell by about ${(Math.max(0, before - after) / 1e6).toFixed(0)} MB.`;
        new Notice(`Backup made: ${path.basename(final)}.${used}${removed ? ` Removed ${removed} old.` : ""}`, 10000);
      }
    } catch (e) {
      if (partial) await fsp.rm(partial, { recursive: true, force: true }).catch(() => {});
      this.fail(e);
    } finally {
      this.running = false;
    }
  }

  fail(e) {
    this.retryAfter = Date.now() + HOUR; // automatic runs wait; manual ones do not
    console.error("APFS Clone Backup:", e);
    new Notice(`Vault backup failed: ${e.message}`, 10000);
  }

  // -R folder, -c APFS clone, -p keep dates and permissions. No shell involved.
  clone(from, to) {
    return new Promise((resolve, reject) => {
      execFile("/bin/cp", ["-Rcp", from, to], { maxBuffer: 16 * 1024 * 1024 }, (err, _out, stderr) =>
        err ? reject(new Error((stderr || err.message).trim().slice(0, 300))) : resolve());
    });
  }

  // iCloud may leave files as placeholders that use no disk blocks. Reading one
  // makes macOS download it. Returns the files that could not be read.
  async downloadPlaceholders(root) {
    const missing = [];
    const walk = async (dir) => {
      for (const e of await fsp.readdir(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) await walk(full);
        else if (e.isFile()) {
          try {
            const s = await fsp.stat(full);
            if (s.size > 0 && s.blocks === 0) await fsp.readFile(full);
          } catch (err) {
            if (err.code !== "ENOENT") missing.push(full);
          }
        }
      }
    };
    await walk(root);
    return missing;
  }

  async freeBytes(dir) {
    try {
      const s = await fsp.statfs(dir);
      return s.bavail * s.bsize;
    } catch (e) {
      return null;
    }
  }

  async prune(p) {
    const days = this.settings.keepDays;
    if (!(days > 0)) return 0;
    const cutoff = Date.now() - days * 24 * HOUR;
    const old = (await this.list(p)).slice(Math.max(1, this.settings.keepAtLeast)).filter((b) => b.date < cutoff);
    for (const b of old) await fsp.rm(b.path, { recursive: true, force: true });
    return old.length;
  }

  // Leftovers of copies cut short, e.g. by quitting Obsidian.
  async removeStalePartials({ dest, name }) {
    for (const e of await fsp.readdir(dest, { withFileTypes: true })) {
      if (!e.isDirectory() || !e.name.endsWith(PARTIAL)) continue;
      const date = parseName(e.name.slice(0, -PARTIAL.length), name);
      if (date && Date.now() - date > HOUR) await fsp.rm(path.join(dest, e.name), { recursive: true, force: true });
    }
  }
};

class BackupSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl, plugin } = this;
    const s = plugin.settings;
    const save = () => plugin.saveData(s);
    containerEl.empty();

    new Setting(containerEl)
      .setName("Backup folder")
      .setDesc("An existing folder on the same volume as the vault, outside the vault and iCloud Drive. ~ is your home folder.")
      .addText((t) => t.setPlaceholder("~/Backups").setValue(s.destination)
        .onChange(async (v) => { s.destination = v; await save(); }));

    new Setting(containerEl)
      .setName("Automatic backups")
      .setDesc("Runs while Obsidian is open. A missed backup is made about 30 seconds after the next launch.")
      .addToggle((t) => t.setValue(s.automatic).onChange(async (v) => { s.automatic = v; await save(); }));

    const number = (name, desc, key, min) =>
      new Setting(containerEl).setName(name).setDesc(desc).addText((t) => {
        t.inputEl.type = "number";
        t.inputEl.min = String(min);
        t.setValue(String(s[key])).onChange(async (v) => {
          const n = Number(v);
          if (v.trim() === "" || !Number.isInteger(n) || n < min) return; // keep the last valid value
          s[key] = n;
          await save();
        });
      });
    number("Hours between backups", "24 = daily.", "intervalHours", 1);
    number("Days to keep", "Older backups are permanently deleted after a successful backup. 0 = keep forever.", "keepDays", 0);
    number("Always keep at least", "The newest backups that are never deleted, whatever their age.", "keepAtLeast", 1);

    new Setting(containerEl)
      .setName("Back up now")
      .addButton((b) => b.setButtonText("Back up now").setCta().onClick(() => plugin.run(true)));
  }
}
