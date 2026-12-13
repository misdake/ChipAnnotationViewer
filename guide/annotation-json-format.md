# Annotation JSON format

The current document format is **v4**. [AnnotationVersion.ts](../ts/data/AnnotationVersion.ts) defines the number and [Annotation.ts](../ts/data/Annotation.ts) defines the document types. The document version is independent of the application release and the server database schema.

## Example document

This annotation shows Fiji alongside a masked G70. Only Fiji lists it. The opening view covers both chips and the export frame covers the first chip.

```json
{
  "version": 4,
  "chips": [
    { "chip": "Fiji", "x": 0, "y": 0, "rotation": 0 },
    {
      "chip": "G70", "x": 28, "y": 0, "rotation": 0, "listed": false,
      "masks": [
        { "points": [{ "x": 0, "y": 0 }, { "x": 8, "y": 0 }, { "x": 8, "y": 6 }] }
      ]
    }
  ],
  "camera": { "x1": 0, "y1": 0, "x2": 38, "y2": 24 },
  "exportView": { "x1": 0, "y1": 0, "x2": 27, "y2": 23 },
  "polylines": [],
  "texts": [
    { "text": "Fiji", "x": 2, "y": 3, "fontSize": 0.5, "color": 4294967295, "multiline": false }
  ]
}
```

## Coordinates and drawing

- Use millimetres for world positions and dimensions. Positive x points right and positive y points down. `camera` and `exportView` are optional world rectangles.
- Each entry in `chips` is an instance. Preserve order and repeated names. `x` and `y` locate the transformed local origin. Apply `flipX` first, then `rotation` in clockwise quarter turns (0–3), uniform `scale` (default 1), and translation. Optional `w` and `h` describe the unscaled chip.
- `fixed` locks an instance for editing. `listed` defaults to true. At least one instance must be listed.
- Each mask contains a polygon of at least three points in **chip-local millimetres**. Multiple polygons keep their union visible. Without masks the full chip is visible.
- `polylines` and `texts` are required arrays in **world coordinates**. A [polyline](../ts/editable/DrawablePolyline.ts) stores points, closure, fill and stroke flags, colors, and a screen-space `lineWidth`. A [text label](../ts/editable/DrawableText.ts) uses a physical `fontSize` in millimetres, optional clockwise quarter-turn `rotation` (`0`–`3`, default `0`), and optional 9-point `anchor` (`"top-left"`, `"top"`, `"top-right"`, `"left"`, `"center"`, `"right"`, `"bottom-left"`, `"bottom"`, `"bottom-right"`, default `"center"`). Colors are unsigned packed `0xRRGGBBAA` integers.

## Saving and loading

Send the document above as the `content` object together with `title` to `POST /annotation/create` or `POST /annotation/update/:aid`. The server returns metadata. Its `chips` array contains the unique listed names in order, so the example returns `["Fiji"]`. Keep the full instance list in `content.chips`.

Use `GET /annotation/detail/:aid` for metadata and content. The annotation ID remains stable across changes to the chips, title, and geometry.

## Earlier documents

| Version | Representation |
| --- | --- |
| 1 | No root version. Colors and opacity used preset names |
| 2 | Source-pixel geometry and packed RGBA colors |
| 3 | Millimetre geometry, including legacy single-chip documents |
| 4 | Explicit chip instances, local masks, and optional view frames |

The Viewer upgrades older documents through [AnnotationDataUpgrade.ts](../ts/data/AnnotationDataUpgrade.ts). Converting pixel coordinates requires the original chip dimensions. For a new format, increment `ANNOTATION_DATA_VERSION`, register one upgrade step in `upgrades`, and test old documents and current-format round trips.
