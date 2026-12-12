# Create and share an annotation

Open [ChipAnnotationViewer](https://misdake.github.io/ChipAnnotationViewer/?chip=Fiji) in a desktop browser. Editing controls appear when the viewport is at least 900 CSS pixels wide.

## Create

1. Select **Login** and sign in with GitHub.
2. Choose a chip. If an annotation is already open, use **Clear annotation selection** to return to the chip.
3. Select **New annotation**, enter a title, and choose **Create**. Temporary drawings on the current chip are included.
4. In **Draw**, add polylines, rectangles, or text. Finish each drawing before saving.
5. Select **Save Annotation** or press **Ctrl+S**. You can reopen your annotation from the chip’s list.

The server stores the annotation. Older links with a `commentId` can still open annotations imported from GitHub Issues.

## Arrange chips

Switch to **Chip** and choose **Add Chip**. Select an instance to position, rotate, mirror, or scale it. Use **Mask polygon** or **Mask rectangle** to keep part of the chip visible.

**Listed** controls where readers can find the annotation. Clear it to remove the entry from that chip’s list while keeping the chip in the drawing. At least one instance must remain listed. The annotation link and comments stay with the same document.

## Share or export

- **Share a link** — In **Chip → Initial View**, draw a frame or choose **Current View**. Save, then choose **Share**, select how the link should open, and choose **Copy**.
- **Download an image** — In **Chip → Export View**, draw a frame or choose **Fit** or **Current View**. The **Export** button appears once the frame exists. Choose JPEG or PNG, set the resolution and overlays, then export. Save the annotation to retain the frame.

## If editing is unavailable

Check the window width and sign in as the annotation owner. If a chip failed to load, resolve the missing resource and reopen the annotation before editing. Use one tab or device at a time for edits. The last successful save replaces the document.
