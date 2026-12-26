# APFS Clone Backup

An Obsidian plugin (macOS only) that makes dated copies of your vault without using the full disk space for each one.

It copies the vault with `cp -c`, which asks macOS for an APFS clone. Files that haven't changed share their disk space with the vault and with the other backups, so large attachments are stored only once. Each backup is a normal folder that you can open in Finder.

> **This does not protect you from a failed, lost or stolen drive.** The backups are on the same volume as the vault. They help with accidental edits, deletions and sync mistakes. Keep another backup on a different drive, for example with [Time Machine](#recommended-time-machine-setup).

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

## Recommended Time Machine setup

Let Time Machine back up the vault itself, and exclude the folder that holds the clones. The two then do different jobs:

| Backup | Good for |
| --- | --- |
| Clones made by this plugin | Quickly undoing edits, deletions and sync mistakes |
| Time Machine on another drive | A failed drive, or a lost or stolen Mac |

Time Machine already keeps its own history of the vault, so backing up the clones adds little. It can also cost space: clones expand to full size on a Time Machine disk formatted as HFS+, and when you restore them from Time Machine.

1. Create a folder used only for the clones, and exclude it from Time Machine. Don't use a folder that holds other backups, because those would be excluded too.

   ```bash
   mkdir -p "$HOME/Obsidian clones"
   tmutil addexclusion "$HOME/Obsidian clones"
   ```

2. In the plugin's settings, set **Backup folder** to `~/Obsidian clones`.
3. Check both folders, using the path of your own vault:

   ```bash
   tmutil isexcluded "$HOME/Obsidian clones" "/path/to/your/vault"
   ```

   The clones should show `[Excluded]` and the vault `[Included]`.

4. With the Time Machine disk connected, run `tmutil latestbackup` and check that the date is recent. Terminal may need Full Disk Access for this.

If the vault is in iCloud Drive, turn off **Optimize Mac Storage** or choose **Keep Downloaded** for the vault folder in Finder. Time Machine can't back up files that are only in iCloud.

If you already have clones in another folder, move them to the new one in Finder. They keep sharing space as long as both folders are on the same volume.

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
