import {Drawable} from "./Drawable";
import {Canvas} from "../Canvas";
import {Renderer, RenderOptions} from "../Renderer";
import {Projection2D} from "../scene/Projection2D";
import {Size} from "../util/Size";
import {packRgba, Rgba, rgbaToCss, withAlpha, withRgb} from "../util/Color";
import {AABB} from "../util/AABB";
import {html, TemplateResult} from "lit-html";
import {ChipContent} from "../data/Chip";
import {Primitive, PrimitivePack} from "./Primitive";
import {EditableColor, EditableDeleteClone, EditableMove, EditablePick} from "./Editable";
import {Selection, SelectType} from "../scene/Selection";
import {createHistoryId, reserveHistoryId} from "../history/HistoryId";

export class Point {
    public constructor(x: number, y: number) {
        this.x = x;
        this.y = y;
    }
    public x: number;
    public y: number;
}

class PointSegmentResult {
    constructor(position: Point, p1Index: number, p2Index: number, distance: number) {
        this.position = position;
        this.p1Index = p1Index;
        this.p2Index = p2Index;
        this.distance = distance;
    }
    position: Point;
    p1Index: number;
    p2Index: number;
    distance: number;
}

export class DrawablePolylinePack implements PrimitivePack {
    public constructor(points: Point[], closed: boolean, lineWidth: Size,
                       fill: boolean, fillColor: Rgba,
                       stroke: boolean, strokeColor: Rgba) {
        this.points = points;
        this.closed = closed;
        this.lineWidth = lineWidth;

        this.fill = fill;
        this.fillColor = fillColor;

        this.stroke = stroke;
        this.strokeColor = strokeColor;
    }

    points: Point[];
    closed: boolean;
    lineWidth: Size;

    fill: boolean;
    fillColor: Rgba;

    stroke: boolean;
    strokeColor: Rgba;
}

export class DrawablePolylinePicker {
    private polyline: DrawablePolyline;
    private readonly points: Point[];
    public constructor(polyline: DrawablePolyline, points: Point[]) {
        this.polyline = polyline;
        this.points = points;
    }
    private static sqr(dx: number, dy: number) {
        return dx * dx + dy * dy;
    }
    private static testPointSegment(points: Point[], i1: number, i2: number, x: number, y: number): PointSegmentResult {
        let p1 = points[i1];
        let p2 = points[i2];
        let dx = p2.x - p1.x;
        let dy = p2.y - p1.y;
        let dd = DrawablePolylinePicker.sqr(dx, dy);
        if (dd < 1e-12) return null;

        let scalar = ((x - p1.x) * dx + (y - p1.y) * dy) / dd;
        if (scalar > 1) scalar = 1;
        if (scalar < 0) scalar = 0;

        let tx = p1.x + scalar * dx;
        let ty = p1.y + scalar * dy;

        let distance2 = DrawablePolylinePicker.sqr(x - tx, y - ty);
        return new PointSegmentResult(new Point(tx, ty), i1, i2, Math.sqrt(distance2));
    }
    private static testPointPolygon(points: Point[], x: number, y: number): boolean {
        let length = points.length;
        let r: boolean = false;
        for (let i = 0, j = length - 1; i < length; j = i++) {
            if (((points[i].y > y) !== (points[j].y > y)) &&
                (x < (points[j].x - points[i].x) * (y - points[i].y) / (points[j].y - points[i].y) + points[i].x))
                r = !r;
        }
        return r;
    }

    public pickPoint(canvasX: number, canvasY: number, radius: number): number {
        let radius2 = radius * radius;
        let points = this.points;
        for (const point of points) {
            if (DrawablePolylinePicker.sqr(point.x - canvasX, point.y - canvasY) <= radius2) {
                return points.indexOf(point);
            }
        }
        return null;
    }
    public pickLine(canvasX: number, canvasY: number, radius: number): PointSegmentResult {
        let minResult: PointSegmentResult = null;
        let minDistance: number = Number.MAX_VALUE;

        let points = this.points;
        let length = points.length;
        for (let i = 0, j = length - 1; i < length; j = i++) {
            let result = DrawablePolylinePicker.testPointSegment(points, i, j, canvasX, canvasY);
            if (result && result.distance < radius) {
                if (result.distance < minDistance) {
                    minDistance = result.distance;
                    minResult = result;
                }
            }
        }
        return minResult;
    }
    public pickShape(canvasX: number, canvasY: number, radius: number): boolean {
        if (this.polyline.style.fill) {
            return DrawablePolylinePicker.testPointPolygon(this.points, canvasX, canvasY);
        } else {
            return !!this.pickLine(canvasX, canvasY, radius);
        }
    }
}

export class DrawablePolylineEditor {
    private polyline: DrawablePolyline;
    private readonly points: Point[];
    public constructor(polyline: DrawablePolyline, points: Point[]) {
        this.polyline = polyline;
        this.points = points;
    }

    public forEachPoint(func: ((x: number, y: number, index: number) => void)) {
        this.points.forEach((point, index) => {
            func(point.x, point.y, index);
        });
    }

    public pointCount(): number {
        return this.points.length;
    }
    public getPoint(index: number): Point {
        let points = this.points;
        index = (index + points.length) % points.length;
        return points[index];
    }
    public addPoint(x: number, y: number) {
        this.points.push(new Point(x, y));
        this.polyline.invalidate();
    }
    public insertPoint(x: number, y: number, beforeIndex: number = -1) {
        let points = this.points;
        beforeIndex = (beforeIndex + points.length) % points.length;
        points.splice(beforeIndex, 0, new Point(x, y));
        this.polyline.invalidate();
    }
    public removePoint(index: number) {
        let points = this.points;
        index = (index + points.length) % points.length;
        points.splice(index, 1);
        this.polyline.invalidate();
    }
    public setPoint(index: number, x: number, y: number) {
        let points = this.points;
        index = (index + points.length) % points.length;
        let point = points[index];
        point.x = x;
        point.y = y;
        this.polyline.invalidate();
    }
    public move(offsetX: number, offsetY: number) {
        for (const point of this.points) {
            point.x += offsetX;
            point.y += offsetY;
        }
        this.polyline.invalidate();
    }
    public flipX(centerX?: number) {
        if (centerX === undefined) {
            let minX = Math.min();
            let maxX = Math.max();
            for (const point of this.points) {
                minX = Math.min(minX, point.x);
                maxX = Math.max(maxX, point.x);
            }
            centerX = (minX + maxX) / 2;
        }
        let xx = centerX * 2;
        for (const point of this.points) {
            point.x = xx - point.x;
        }
        this.polyline.invalidate();
    }
    public flipY(centerY?: number) {
        if (centerY === undefined) {
            let minY = Math.min();
            let maxY = Math.max();
            for (const point of this.points) {
                minY = Math.min(minY, point.y);
                maxY = Math.max(maxY, point.y);
            }
            centerY = (minY + maxY) / 2;
        }
        let yy = centerY * 2;
        for (const point of this.points) {
            point.y = yy - point.y;
        }
        this.polyline.invalidate();
    }
    public rotateCW(centerX?: number, centerY?: number) {
        if(centerX === undefined || centerY === undefined) {
            let center = this.polyline.calculator.aabbCenter();
            centerX = center.x;
            centerY = center.y;
        }
        for (const point of this.points) {
            let dx = point.x - centerX;
            let dy = point.y - centerY;
            point.x = centerX - dy;
            point.y = centerY + dx;
        }
        this.polyline.invalidate();
    }
    public rotateCCW(centerX?: number, centerY?: number) {
        if(centerX === undefined || centerY === undefined) {
            let center = this.polyline.calculator.aabbCenter();
            centerX = center.x;
            centerY = center.y;
        }
        for (const point of this.points) {
            let dx = point.x - centerX;
            let dy = point.y - centerY;
            point.x = centerX + dy;
            point.y = centerY - dx;
        }
        this.polyline.invalidate();
    }
}

export class DrawablePolylineCalculator {
    private polyline: DrawablePolyline;
    private readonly points: Point[];
    public constructor(polyline: DrawablePolyline, points: Point[]) {
        this.polyline = polyline;
        this.points = points;
    }

    public centroid(): Point {
        let area2 = 0;
        let accX = 0;
        let accY = 0;
        for (let i = 0; i < this.points.length; i++) {
            let p1 = this.points[i];
            let p2 = this.points[(i + 1) % this.points.length];
            let c = p1.x * p2.y - p2.x * p1.y;
            area2 += c;
            accX += (p1.x + p2.x) * c;
            accY += (p1.y + p2.y) * c;
        }
        let x = accX / 6 / (area2 / 2);
        let y = accY / 6 / (area2 / 2);
        return new Point(x, y);
    }

    public aabb(aabb: AABB = new AABB()): AABB {
        if (!aabb) aabb = new AABB();
        let minX = Math.min(), maxX = Math.max();
        let minY = Math.min(), maxY = Math.max();
        for (const point of this.points) {
            minX = Math.min(minX, point.x);
            maxX = Math.max(maxX, point.x);
            minY = Math.min(minY, point.y);
            maxY = Math.max(maxY, point.y);
        }
        aabb.set(minX, minY, maxX, maxY);
        return aabb;
    }
    public aabbCenter(): Point {
        let aabb = this.aabb();
        let center = new Point((aabb.x1 + aabb.x2) / 2, (aabb.y1 + aabb.y2) / 2);
        return center;
    }
    public intersectsAABB(minX: number, minY: number, maxX: number, maxY: number): boolean {
        if (this.points.length === 0) return false;

        const aabbMinX = Math.min(minX, maxX);
        const aabbMaxX = Math.max(minX, maxX);
        const aabbMinY = Math.min(minY, maxY);
        const aabbMaxY = Math.max(minY, maxY);

        for (const point of this.points) {
            if (point.x >= aabbMinX && point.x <= aabbMaxX && point.y >= aabbMinY && point.y <= aabbMaxY) {
                return true;
            }
        }

        if (this.polyline.style.fill && this.polyline.style.closed && this.points.length >= 3) {
            const corners = [
                new Point(aabbMinX, aabbMinY),
                new Point(aabbMaxX, aabbMinY),
                new Point(aabbMaxX, aabbMaxY),
                new Point(aabbMinX, aabbMaxY)
            ];
            for (const corner of corners) {
                if (this.pointInPolygon(corner)) {
                    return true;
                }
            }
        }

        const polylineEdges = this.points.length;
        const closedOffset = this.polyline.style.closed ? 1 : 0;
        for (let i = 0; i < polylineEdges - 1 + closedOffset; i++) {
            const p1 = this.points[i];
            const p2 = this.points[(i + 1) % this.points.length];
            if (this.lineIntersectsAABB(p1.x, p1.y, p2.x, p2.y, aabbMinX, aabbMinY, aabbMaxX, aabbMaxY)) {
                return true;
            }
        }
        return false;
    }

    private lineIntersectsAABB(x1: number, y1: number, x2: number, y2: number, minX: number, minY: number, maxX: number, maxY: number): boolean {
        if (x1 >= minX && x1 <= maxX && y1 >= minY && y1 <= maxY) return true;
        if (x2 >= minX && x2 <= maxX && y2 >= minY && y2 <= maxY) return true;
        const edges = [
            [minX, minY, maxX, minY],
            [maxX, minY, maxX, maxY],
            [maxX, maxY, minX, maxY],
            [minX, maxY, minX, minY]
        ];
        for (const edge of edges) {
            if (this.lineSegmentsIntersect(x1, y1, x2, y2, edge[0], edge[1], edge[2], edge[3])) {
                return true;
            }
        }
        return false;
    }

    private lineSegmentsIntersect(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, x4: number, y4: number): boolean {
        const denom = (y4 - y3) * (x2 - x1) - (x4 - x3) * (y2 - y1);
        if (Math.abs(denom) < 1e-10) return false;
        const ua = ((x4 - x3) * (y1 - y3) - (y4 - y3) * (x1 - x3)) / denom;
        const ub = ((x2 - x1) * (y1 - y3) - (y2 - y1) * (x1 - x3)) / denom;
        return ua >= 0 && ua <= 1 && ub >= 0 && ub <= 1;
    }

    private pointInPolygon(point: Point): boolean {
        if (this.points.length < 3) return false;
        let inside = false;
        const n = this.points.length;
        for (let i = 0, j = n - 1; i < n; j = i++) {
            const xi = this.points[i].x, yi = this.points[i].y;
            const xj = this.points[j].x, yj = this.points[j].y;
            if (((yi > point.y) !== (yj > point.y)) &&
                (point.x < (xj - xi) * (point.y - yi) / (yj - yi) + xi)) {
                inside = !inside;
            }
        }
        return inside;
    }

    public area(): number {
        if (this.points.length < 3) return 0;
        let s = this.points[0].y * (this.points[this.points.length - 1].x - this.points[1].x);
        for (let i = 1; i < this.points.length; i++) {
            s += this.points[i].y * (this.points[i - 1].x - this.points[(i + 1) % this.points.length].x);
        }
        return Math.abs(s * 0.5);
    }
    public length(): number {
        if (this.points.length < 2) return 0;

        let s = 0;
        let p0 = this.points[0];
        let pn = this.points[this.points.length - 1];
        if (this.polyline.style.closed) {
            s = DrawablePolylineCalculator.hypot(p0.x - pn.x, p0.y - pn.y);
        }
        for (let i = 0; i < this.points.length - 1; i++) {
            let pi = this.points[i];
            let pj = this.points[i + 1];
            s += DrawablePolylineCalculator.hypot(pi.x - pj.x, pi.y - pj.y);
        }
        return s;
    }

    private static hypot(x: number, y: number): number {
        return Math.sqrt(x * x + y * y);
    }

    public alignPoint(index: number, radius: number): Point {
        index = (index + this.points.length) % this.points.length;
        let xy = this.points[index];
        let newX = xy.x;
        let newY = xy.y;
        let first = this.points[(index + 1) % this.points.length];
        if (Math.abs(first.x - xy.x) <= radius) newX = first.x;
        if (Math.abs(first.y - xy.y) <= radius) newY = first.y;
        if (this.points.length > 2) {
            let last = this.points[(index - 1 + this.points.length) % this.points.length];
            if (Math.abs(last.x - xy.x) <= radius) newX = last.x;
            if (Math.abs(last.y - xy.y) <= radius) newY = last.y;
        }
        return (newX === xy.x && newY === xy.y) ? undefined : new Point(newX, newY);
    }
}

export class DrawablePolylineStyle {
    public constructor(pack: DrawablePolylinePack) {
        this._closed = pack.closed;
        this._lineWidth = new Size(pack.lineWidth.onScreen, pack.lineWidth.onCanvas);

        this._fill = pack.fill;
        this._fillColor = pack.fillColor;
        this._fillString = rgbaToCss(this._fillColor);

        this._stroke = pack.stroke;
        this._strokeColor = pack.strokeColor;
        this._strokeString = rgbaToCss(this._strokeColor);
        this.normalizeRenderableState();
    }
    protected _closed: boolean;
    protected _lineWidth: Size;

    protected _fill: boolean;
    protected _fillColor: Rgba;
    protected _fillString: string;

    protected _stroke: boolean;
    protected _strokeColor: Rgba;
    protected _strokeString: string;

    get closed(): boolean {
        return this._closed;
    }
    get lineWidth(): Size {
        return this._lineWidth;
    }

    get fill(): boolean {
        return this._fill;
    }
    get fillColor(): Rgba {
        return this._fillColor;
    }
    get fillString(): string {
        return this._fillString;
    }

    get stroke(): boolean {
        return this._stroke;
    }
    get strokeColor(): Rgba {
        return this._strokeColor;
    }
    get strokeString(): string {
        return this._strokeString;
    }

    get onScreen(): number {
        return this._lineWidth.onScreen;
    }
    get onCanvas(): number {
        return this._lineWidth.onCanvas;
    }

    public pack(): DrawablePolylinePack {
        return new DrawablePolylinePack(
            null,
            this._closed,
            this._lineWidth.clone(),

            this._fill,
            this._fillColor,

            this._stroke,
            this._strokeColor,
        )
    }

    public applyPack(pack: DrawablePolylinePack): void {
        this._closed = pack.closed;
        this._lineWidth = new Size(pack.lineWidth.onScreen, pack.lineWidth.onCanvas);

        this._fill = pack.fill;
        this._fillColor = pack.fillColor;
        this._fillString = rgbaToCss(this._fillColor);

        this._stroke = pack.stroke;
        this._strokeColor = pack.strokeColor;
        this._strokeString = rgbaToCss(this._strokeColor);
        this.normalizeRenderableState();
    }

    set closed(value: boolean) {
        this._closed = value;
    }
    set fill(value: boolean) {
        this._fill = value;
        if (!value && !this._stroke) this._stroke = true;
    }
    set stroke(value: boolean) {
        this._stroke = value;
        if (!value && !this._fill) this._fill = true;
    }

    set onScreen(onScreen: number) {
        this._lineWidth.onScreen = onScreen;
    }
    set onCanvas(onCanvas: number) {
        this._lineWidth.onCanvas = onCanvas;
    }

    public setFillColor(rgb?: number, alpha?: number) {
        if (rgb !== undefined) this._fillColor = withRgb(this._fillColor, rgb);
        if (alpha !== undefined) this._fillColor = withAlpha(this._fillColor, alpha);
        this._fillString = rgbaToCss(this._fillColor);
    }
    public setStrokeColor(rgb?: number, alpha?: number) {
        if (rgb !== undefined) this._strokeColor = withRgb(this._strokeColor, rgb);
        if (alpha !== undefined) this._strokeColor = withAlpha(this._strokeColor, alpha);
        this._strokeString = rgbaToCss(this._strokeColor);
    }

    private normalizeRenderableState() {
        if (!this._fill && !this._stroke) this._stroke = true;
    }
}

export class DrawablePolylineEditUi {
    private readonly polyline: DrawablePolyline;
    constructor(polyline: DrawablePolyline) {
        this.polyline = polyline;
    }

    render(canvas: Canvas, chipContent: ChipContent): TemplateResult {
        return html`<polylineedit-element .polylines=${[this.polyline]} .canvas=${canvas} .chipContent=${chipContent}></polylineedit-element>`;
    }
}

export class DrawablePolyline implements EditablePick, EditableDeleteClone, EditableColor, EditableMove, Drawable, Primitive {
    pickType = SelectType.POLYLINE;
    isEditablePick = true;
    isEditableMove = true;
    isEditableDeleteClone = true;
    isEditableColor = true;
    public isMask: boolean = false;
    public maskEnabled: boolean = true;
    public maskOwnerId: string = null;

    private readonly points: Point[];

    public constructor(pack: DrawablePolylinePack, historyId: number = createHistoryId()) {
        reserveHistoryId(historyId);
        this.historyId = historyId;
        this.points = pack.points;
        this.style = new DrawablePolylineStyle(pack);
        this.picker = new DrawablePolylinePicker(this, this.points);
        this.editor = new DrawablePolylineEditor(this, this.points);
        this.calculator = new DrawablePolylineCalculator(this, this.points);

        this.ui = new DrawablePolylineEditUi(this);
    }

    public readonly style: DrawablePolylineStyle;
    public readonly picker: DrawablePolylinePicker;
    public readonly editor: DrawablePolylineEditor;
    public readonly calculator: DrawablePolylineCalculator;

    public readonly ui: DrawablePolylineEditUi;
    public readonly historyId: number;

    public check(): boolean {
        if (this.style.fill || this.style.closed) {
            return this.editor.pointCount() >= 3;
        } else {
            return this.editor.pointCount() >= 2;
        }
    }
    public pack(): DrawablePolylinePack {
        let pack = this.style.pack();
        pack.points = this.points;
        return pack;
    }

    public applyPack(pack: DrawablePolylinePack): void {
        this.points.length = 0;
        for (const point of pack.points) {
            this.points.push(new Point(point.x, point.y));
        }
        this.style.applyPack(pack);
        this.invalidate();
    }

    //Editable
    public pick(x: number, y: number, radius: number): boolean {
        return this.picker.pickShape(x, y, radius);
    }
    public move(dx: number, dy: number): void {
        this.editor.move(dx, dy);
    }
    public aabb(): AABB {
        this.validate();
        return new AABB(this.canvasAABB.x1, this.canvasAABB.y1, this.canvasAABB.x2, this.canvasAABB.y2);
    }
    public flipX(centerX: number): void {
        this.editor.flipX(centerX);
    }
    public flipY(centerY: number): void {
        this.editor.flipY(centerY);
    }
    public rotateCCW(centerX: number, centerY: number): void {
        this.editor.rotateCCW(centerX, centerY);
    }
    public rotateCW(centerX: number, centerY: number): void {
        this.editor.rotateCW(centerX, centerY);
    }
    public setColorAlpha(rgb?: number, alpha?: number): void {
        this.style.setFillColor(rgb, alpha);
    }
    public deleteOnCanvas(canvas: Canvas): void {
        if (this.isMask) {
            canvas.env.removeMask(this);
        } else {
            canvas.env.removePolyline(this);
        }
        Selection.deselect(SelectType.POLYLINE);
        Selection.deselect(SelectType.POLYLINE_CREATE);
        canvas.requestRender();
    }
    private clone(offsetX: number = 0, offsetY: number = 0): DrawablePolylinePack {
        let points = [];
        for (const point of this.points) {
            points.push(new Point(point.x + offsetX, point.y + offsetY));
        }
        let pack = this.style.pack();
        pack.points = points;
        return pack;
    }
    public cloneOnCanvas(canvas: Canvas, offsetX: number, offsetY: number): Drawable {
        if (!this.check()) return undefined;
        if (this.isMask) {
            const offsetPoints = this.points.map(point => new Point(point.x + offsetX, point.y + offsetY));
            const clone = createMaskPolyline(offsetPoints, this.maskEnabled, this.maskOwnerId);
            canvas.env.addMask(clone);
            canvas.requestRender();
            return clone;
        }
        let newPolyline = new DrawablePolyline(this.clone(offsetX, offsetY));
        canvas.env.addPolyline(newPolyline);
        canvas.requestRender();
        return newPolyline;
    }

    public invalidate() {
        this.valid = false;
        this._geometryVersion++;
    }
    private canvasAABB: AABB = new AABB();
    private valid: boolean = false;
    private _geometryVersion: number = 1;
    public get geometryVersion(): number {
        return this._geometryVersion;
    }
    public getPoints(): readonly Point[] {
        return this.points;
    }
    public getLocalAABB(): AABB {
        this.validate();
        return this.canvasAABB;
    }
    private validate() {
        if (!this.valid) {
            this.calculator.aabb(this.canvasAABB);
            this.valid = true;
        }
    }

    public render(renderer: Renderer, projection: Projection2D, _options?: RenderOptions): void {
        this.validate();
        let inScreen = projection.localAABBInScreen(this.canvasAABB);
        if (inScreen) {
            renderer.setFillColor(this.style.fillString);
            renderer.setStrokeColor(this.style.strokeString);
            renderer.renderPolyline(projection, this.points, this.style.closed, this.style.fill, this.style.stroke, this.style.lineWidth);
        }
    }

}

const MASK_ENABLED_STROKE = packRgba(52, 211, 153, 242);
const MASK_ENABLED_FILL = packRgba(52, 211, 153, 18);
const MASK_DISABLED_STROKE = packRgba(148, 163, 184, 210);
const MASK_DISABLED_FILL = packRgba(148, 163, 184, 15);

export function syncMaskPolylineStyle(polyline: DrawablePolyline): void {
    if (!polyline) return;
    polyline.style.applyPack(new DrawablePolylinePack(
        null,
        true,
        new Size(2),
        true,
        polyline.maskEnabled ? MASK_ENABLED_FILL : MASK_DISABLED_FILL,
        true,
        polyline.maskEnabled ? MASK_ENABLED_STROKE : MASK_DISABLED_STROKE,
    ));
}

export function createMaskPolyline(
    points: Point[] = [],
    enabled: boolean = true,
    ownerId: string = null,
    historyId?: number,
): DrawablePolyline {
    const polyline = new DrawablePolyline(new DrawablePolylinePack(
        points,
        true,
        new Size(2),
        true,
        enabled ? MASK_ENABLED_FILL : MASK_DISABLED_FILL,
        true,
        enabled ? MASK_ENABLED_STROKE : MASK_DISABLED_STROKE,
    ), historyId);
    polyline.isMask = true;
    polyline.maskEnabled = enabled !== false;
    polyline.maskOwnerId = ownerId;
    return polyline;
}
