# APFS Clone Backup

An Obsidian plugin (macOS only) that makes dated copies of your vault without using the full disk space for each one.

It copies the vault with `cp -c`, which asks macOS for an APFS clone. Files that haven't changed share their disk space with the vault and with the other backups, so large attachments are stored only once. Each backup is a normal folder that you can open in Finder.

> **This does not protect you from a failed, lost or stolen drive.** The backups are on the same volume as the vault. They help with accidental edits, deletions and sync mistakes. Keep another backup on a different drive.

## Requirements

- macOS, with the vault and the backup folder on the same APFS volume
- Obsidian for desktop, 1.0 or later

## Install

1. Create the folder `<vault>/.obsidian/plugins/apfs-clone-backup/`.
2. Put [`main.js`](main.js) and [`manifest.json`](manifest.json) from this repository in it.
3. In **Settings → Community plugins**, reload the list and turn on **APFS Clone Backup**.
4. In the plugin's settings, set **Backup folder** to an existing folder outside the vault and outside iCloud Drive.

## Use

Backups run automatically while Obsidian is open. A missed backup is made about 30 seconds after the next launch. To make one yourself, run **APFS Clone Backup: Back up now** from the command palette. The notice then says how much free disk space fell; other apps can affect that number.

Backups are named `<vault> YYYY-MM-DD_HHMMSS`. To restore something, copy it back from a backup folder.

| Setting | Default | |
| --- | --- | --- |
| Backup folder | none | Must already exist. `~` is your home folder. |
| Automatic backups | on | Starts once a backup folder is set. |
| Hours between backups | 24 | |
| Days to keep | 30 | Older backups are **permanently deleted** after a successful backup. 0 keeps everything. |
| Always keep at least | 3 | The newest backups are never deleted, whatever their age. |

## Good to know

- Finder shows the full size for every backup, although they share most of that space.
- Backups moved to another volume take up their full size there.
- Only folders with the exact name pattern above are ever cleaned up. Other files in the backup folder are left alone.
- A copy is made under a name ending in `.partial` and renamed when complete, so an interrupted copy never counts as a backup.
- Files that iCloud has removed from the Mac are downloaded first. You get a notice if that fails.
- The whole vault is copied, including `.obsidian` and `.trash`.
- Settings are stored in the vault. If the vault syncs to another Mac, the same backup folder must exist there.

## Development

Plain JavaScript with no build step or dependencies. Run the tests with `node test.js`. They use ordinary copies, so they don't test APFS cloning itself.

## License

[MIT](LICENSE)
