# Importing and exporting files

A panel can be saved to a file and loaded back: for a backup, for moving between accounts, or for exchange with the **desktop edition** of the app. The file format is the same in the web and desktop editions, so files and archives move freely between them in both directions.

## Exporting one panel

The **Export** button is in a row of the panel list, in a row of the **Trash**, and **Export to file** is in the editor. It creates a `<panel name>.json` file.

- Only the **saved** version of the panel goes into the file. If the editor has unsaved changes, the **Export to file** dialog warns about it and offers **Save and export** or **Export the saved version**.
- A panel with the **old layout** cannot be exported until it has been opened and saved in the editor ("The saved panel uses the old layout. Save it to export."). For a trashed panel, restore it first, then open and save it.
- A trashed panel is exported as an ordinary (active) panel.

## Importing from a file

**File → Import panel…** (`Ctrl+O`) accepts a single panel `.json` file; the result is shown on the **My panels** page (from another page the app goes there first). `.zip` archives are restored separately, see below.

- The format is **strict**: unknown or duplicate fields, decimals where integers are required, an unsupported or newer format version — the file is refused with an explanation. Nothing is created if there is a single error.
- A **new panel** with a new identifier is created; the file never replaces existing panels.
- If the name is already taken by an active panel, the suffix " (imported)" is appended, then " (imported) 2", and so on.
- Limit violations (module counts, label lengths, and so on) **refuse the import**. Short circuits only **warn**: the panel is imported and the message states how many there are.

## Export all

**File → Backup → Export all** creates an archive `electrical-panels-<YYYY-MM-DD>.zip` with all **active** panels, each as a separate `.json` file. Trashed panels are not included. Panels with the old layout are skipped and you are told so ("N panels were not exported …"); open and save them to get them into the archive.

## Restoring from an archive

**File → Backup → Restore from backup…** accepts a `.zip` archive, including the "Export all" archive from the desktop app. Each file inside an archive is imported independently, and a summary is shown at the end: "Imported: N, failed: M", with the list of panels and the reasons for failed files. An error in one file does not stop the rest.

## Limits

| | Limit |
|---|---|
| One panel file | 6 MiB |
| A `.zip` archive | 50 MiB |
| Panel files in an archive | 500 |

- Only `.json` files are read from an archive; service files (`__MACOSX`, names starting with a dot) are ignored.
- Archives are rate-limited: only a few archives in a short time and one archive at a time. If the limit is hit, try again a little later. If processing an archive takes too long, the files not yet processed are marked "not imported"; import them again.
