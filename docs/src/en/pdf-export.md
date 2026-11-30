# PDF export

The **Export PDF** button in the panel heading opens the **Export to PDF** dialog. The document has the diagram on the first page and the contents table on the following ones; the stamp at the bottom holds the panel name, the export date, the number of short circuits (if any) and the page number. The language of the stamp and the table is the app language.

![Export dialog](../images/en/export-dialog.png){ width=480 loading=lazy }

## Options

- **Paper**: A4 or A3. If the drawing would print smaller than 1:4 on A4, A3 is preselected ("A3 is selected: on A4 the drawing would print smaller than 1:4.").
- **Orientation**: **Portrait** or **Landscape**.
- Under the options the approximate drawing **scale** on the chosen paper is shown.

The PDF always has the light schematic, whatever your theme; energised wires have the (dark) casing in the PDF too. The file is named "panel name_dd-mm-yyyy_HH-MM.pdf" and downloaded by the browser; it is not stored on the server.

## Only the saved panel

The PDF contains the **saved** version. With unsaved changes the dialog warns ("There are unsaved changes. The PDF contains only the saved version of the panel.") and offers:

- **Save and export** — saves the panel first;
- **Export the saved version** — exports what is already on the server.

A panel with the old layout must be opened and saved first ("The saved panel uses the old layout. Save it to be able to export."). A trashed panel can be exported if it is already saved with the new layout.

## Possible problems

- "Too many exports, or an export is already running. Try again in N s." — limits: at most 10 exports per minute and one at a time per user; the server may also be busy with other users' exports (at most 2 run at the same time).
- "The panel is too large to export to PDF." — the drawing or table exceed the limits; an oversized table is shortened with "… the table was shortened".
- "The server could not generate the PDF. Try again later." — a temporary rendering failure.
- If the panel was changed elsewhere in the meantime, the export offers to load the current version (see [Saving](saving.md)).
