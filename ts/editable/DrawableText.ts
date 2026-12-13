import { Drawable } from "./Drawable";
import { Canvas } from "../Canvas";
import { Renderer } from "../Renderer";
import { Projection2D } from "../scene/Projection2D";
import { alphaOf, Rgba, rgbaToCss, withAlpha, withRgb } from "../util/Color";
import { coercePhysicalSize } from "../util/PhysicalUnit";
import { AABB } from "../util/AABB";
import { deviceScale } from "../render/RenderMetrics";
import { Primitive, PrimitivePack } from "./Primitive";
import { EditableColor, EditableDeleteClone, EditableMove, EditablePick } from "./Editable";
import { Selection, SelectType } from "../scene/Selection";
import { createHistoryId, reserveHistoryId } from "../history/HistoryId";
import { normalizeQuarterTurns, QuarterTurn } from "../scene/ChipTransform";
import {
    computeAnchorShiftWorldDelta,
    computeTextUnderlineWorldSegment,
    computeTextWorldBounds,
    flipTextAnchorWorld,
    normalizeTextAnchor,
    TextAnchor,
} from "./TextLayout";

export interface DrawableTextRenderState {
    readonly screenFontSize: number;
    readonly aabb: AABB;
    readonly displayText: string;
    readonly alpha: number;
    readonly rotation: QuarterTurn;
    readonly anchor: TextAnchor;
    readonly underlineSegment: { x1: number; y1: number; x2: number; y2: number } | null;
}

export class DrawableTextPack implements PrimitivePack {
    public constructor(
        text: string,
        color: Rgba,
        fontSize: number,
        x: number,
        y: number,
        multiline: boolean = false,
        rotation?: QuarterTurn,
        anchor?: TextAnchor,
    ) {
        this.text = text;
        this.color = color;
        this.fontSize = fontSize;
        this.x = x;
        this.y = y;
        this.multiline = multiline;
        const normRot = normalizeQuarterTurns(rotation);
        if (normRot !== 0) this.rotation = normRot;
        const normAnchor = normalizeTextAnchor(anchor);
        if (normAnchor !== "center") this.anchor = normAnchor;
    }
    text: string = "";
    color: Rgba;
    fontSize: number;
    x: number;
    y: number;
    multiline: boolean;
    rotation?: QuarterTurn;
    anchor?: TextAnchor;
}

export class DrawableText implements EditablePick, EditableDeleteClone, EditableMove, EditableColor, Drawable, Primitive {
    pickType = SelectType.TEXT;
    isEditablePick = true;
    isEditableMove = true;
    isEditableDeleteClone = true;
    isEditableColor = true;

    private _sourceText: string = "";
    private _text: string = "";
    private _x: number;
    private _y: number;
    private _link: string = null;
    private _multiline: boolean = false;
    private _rotation: QuarterTurn = 0;
    private _anchor: TextAnchor = "center";

    public color: Rgba;
    public colorString: string;
    protected _fontSize: number;
    public readonly historyId: number;

    public constructor(pack: DrawableTextPack, historyId: number = createHistoryId()) {
        reserveHistoryId(historyId);
        this.historyId = historyId;
        this.color = pack.color;
        this.colorString = rgbaToCss(this.color);
        this._fontSize = coercePhysicalSize(pack.fontSize);
        this._x = pack.x;
        this._y = pack.y;
        this._multiline = !!pack.multiline;
        this._rotation = normalizeQuarterTurns(pack.rotation);
        this._anchor = normalizeTextAnchor(pack.anchor);
        this._sourceText = pack.text;
        this.text = pack.text;
    }

    private invalidate() {
        this.sizeValid = false;
    }
    private _canvasAABB: AABB = new AABB();
    private sizeValid: boolean = false;
    private canvasScale: number = -1;
    private canvasDpr: number = 0;
    private unrotatedWidth: number = 0;
    private unrotatedHeight: number = 0;
    private screenFontSize: number = 0;

    get text(): string {
        return this._sourceText;
    }
    get displayText(): string {
        return this.renderText;
    }
    get link(): string {
        return this._link;
    }
    get x(): number {
        return this._x;
    }
    get y(): number {
        return this._y;
    }
    get multiline(): boolean {
        return this._multiline;
    }
    set multiline(value: boolean) {
        const next = !!value;
        if (this._multiline === next) return;
        this._sourceText = next
            ? this._sourceText.replace(/\^\^/g, "\n")
            : this._sourceText.replace(/\r?\n/g, "^^");
        this._multiline = next;
        this.text = this._sourceText;
    }
    get rotation(): QuarterTurn {
        return this._rotation;
    }
    set rotation(value: QuarterTurn) {
        const next = normalizeQuarterTurns(value);
        if (this._rotation === next) return;
        this._rotation = next;
        this.invalidate();
    }
    get anchor(): TextAnchor {
        return this._anchor;
    }
    set anchor(value: TextAnchor) {
        const next = normalizeTextAnchor(value);
        if (this._anchor === next) return;
        this._anchor = next;
        this.invalidate();
    }
    public setAnchorPreserveBounds(anchor: TextAnchor, projection?: Projection2D, renderer?: Renderer): void {
        const next = normalizeTextAnchor(anchor);
        if (this._anchor === next) return;
        if (Math.abs(this._x) < 1e8 && Math.abs(this._y) < 1e8) {
            if (projection && renderer) {
                this.validate(projection, renderer);
            }
            if (this.unrotatedWidth > 0 || this.unrotatedHeight > 0) {
                const { dx, dy } = computeAnchorShiftWorldDelta(
                    this.unrotatedWidth,
                    this.unrotatedHeight,
                    this._anchor,
                    next,
                    this._rotation,
                );
                this._x += dx;
                this._y += dy;
            }
        }
        this._anchor = next;
        this.invalidate();
    }
    public validateCanvasAABB(projection: Projection2D, renderer: Renderer): AABB {
        this.validate(projection, renderer);
        return this._canvasAABB;
    }

    get fontSize(): number {
        return this._fontSize;
    }
    set fontSize(value: number) {
        this._fontSize = coercePhysicalSize(value);
        this.invalidate();
    }

    public setPosition(x: number, y: number) {
        this._x = x;
        this._y = y;
        this.invalidate();
    }

    //map is a legacy alias of chip; both generate a ?chip= link
    static readonly CHIP_LINK_REGEX = /@(?:chip|map)\[(\w+)]/;
    //comment is a legacy form: its id is a GitHub comment id, so it must use the commentId url param
    static readonly ANNOTATION_LINK_REGEX = /@(annotation|comment)\[(\w+)]\(([0-9]+)\)/;

    set text(value: string) {
        value = this._multiline
            ? value.replace(/\r\n/g, "\n")
            : value.replace(/\r?\n/g, "^^");
        this._sourceText = value;

        //generate link from text
        this._link = null;
        let chipLink = DrawableText.CHIP_LINK_REGEX.exec(value);
        let annotationLink = DrawableText.ANNOTATION_LINK_REGEX.exec(value);
        if (chipLink) this._link = `${window.location.origin}${window.location.pathname}?chip=${encodeURIComponent(chipLink[1])}`;
        if (annotationLink) {
            const idParam = annotationLink[1] === 'comment' ? 'commentId' : 'annotation';
            this._link = `${window.location.origin}${window.location.pathname}?chip=${encodeURIComponent(annotationLink[2])}&${idParam}=${annotationLink[3]}`;
        }

        //remove link from rendering text
        this._text = this._sourceText;
        this._text = this._text.replace(DrawableText.CHIP_LINK_REGEX, "");
        this._text = this._text.replace(DrawableText.ANNOTATION_LINK_REGEX, "");
        if (chipLink || annotationLink) this._text = this._text.replace(/\s+$/, "");

        this.invalidate();
    }

    //Editable
    public move(dx: number, dy: number): void {
        this.setPosition(this._x + dx, this._y + dy);
    }
    public aabb(): AABB {
        return new AABB(this._x, this._y, this._x, this._y);
    }
    public flipX(centerX: number): void {
        this._x = centerX * 2 - this._x;
        this._anchor = flipTextAnchorWorld(this._anchor, this._rotation, "x");
        this.invalidate();
    }
    public flipY(centerY: number): void {
        this._y = centerY * 2 - this._y;
        this._anchor = flipTextAnchorWorld(this._anchor, this._rotation, "y");
        this.invalidate();
    }
    public rotateCCW(centerX: number, centerY: number): void {
        let dx = this._x - centerX;
        let dy = this._y - centerY;
        this._x = centerX + dy;
        this._y = centerY - dx;
        this._rotation = normalizeQuarterTurns(this._rotation + 3);
        this.invalidate();
    }
    public rotateCW(centerX: number, centerY: number): void {
        let dx = this._x - centerX;
        let dy = this._y - centerY;
        this._x = centerX - dy;
        this._y = centerY + dx;
        this._rotation = normalizeQuarterTurns(this._rotation + 1);
        this.invalidate();
    }
    public setColorAlpha(rgb?: number, alpha?: number) {
        if (rgb !== undefined) this.color = withRgb(this.color, rgb);
        if (alpha !== undefined) this.color = withAlpha(this.color, alpha);
        this.colorString = rgbaToCss(this.color);
    }
    public deleteOnCanvas(canvas: Canvas): void {
        canvas.env.removeText(this);
        Selection.deselect(SelectType.TEXT);
        Selection.deselect(SelectType.TEXT_CREATE);
        canvas.requestRender();
    }
    private clone(offsetX: number, offsetY: number): DrawableTextPack {
        return new DrawableTextPack(
            this._sourceText,
            this.color,
            this._fontSize,
            this._x + offsetX,
            this._y + offsetY,
            this._multiline,
            this._rotation,
            this._anchor,
        )
    }
    public cloneOnCanvas(canvas: Canvas, offsetX: number, offsetY: number): Drawable {
        let newText = new DrawableText(this.clone(offsetX, offsetY));
        canvas.env.addText(newText);
        canvas.requestRender();
        return newText;
    }

    public pack(): DrawableTextPack {
        return new DrawableTextPack(
            this._sourceText,
            this.color,
            this._fontSize,
            this._x,
            this._y,
            this._multiline,
            this._rotation,
            this._anchor,
        )
    }

    public applyPack(pack: DrawableTextPack): void {
        this.color = pack.color;
        this.colorString = rgbaToCss(this.color);
        this._fontSize = coercePhysicalSize(pack.fontSize);
        this._x = pack.x;
        this._y = pack.y;
        this._multiline = !!pack.multiline;
        this._rotation = normalizeQuarterTurns(pack.rotation);
        this._anchor = normalizeTextAnchor(pack.anchor);
        this.text = pack.text;
        this.invalidate();
    }

    public syncRenderState(
        projection: Projection2D,
        renderer: Renderer,
    ): DrawableTextRenderState {
        this.validate(projection, renderer);
        return {
            screenFontSize: this.screenFontSize,
            aabb: this._canvasAABB,
            displayText: this.renderText,
            alpha: alphaOf(this.color) / 255,
            rotation: this._rotation,
            anchor: this._anchor,
            underlineSegment: this._link
                ? computeTextUnderlineWorldSegment(
                    this._x,
                    this._y,
                    this.unrotatedWidth,
                    this.unrotatedHeight,
                    this._anchor,
                    this._rotation,
                )
                : null,
        };
    }

    private validate(projection: Projection2D, renderer: Renderer) {
        const dpr = deviceScale();
        if (!this.sizeValid || this.canvasScale !== projection.getScale() || this.canvasDpr !== dpr) {
            if (!renderer) return;
            this.sizeValid = true;

            let { width, totalHeight, fontSize } = renderer.measureText(projection, this.renderText, this._fontSize);
            let ratio = projection.sizeToLocal(1);
            this.canvasScale = projection.getScale();
            this.canvasDpr = dpr;
            this.unrotatedWidth = width * ratio;
            this.unrotatedHeight = totalHeight * ratio;
            this.screenFontSize = fontSize;

            this.calcCanvasAABB();
        }
    }

    private get renderText(): string {
        return this._text || "-";
    }

    public pick(x: number, y: number, radius: number): boolean {
        let h = (this._canvasAABB.x1 - radius <= x) && (x <= this._canvasAABB.x2 + radius);
        let v = (this._canvasAABB.y1 - radius <= y) && (y <= this._canvasAABB.y2 + radius);
        return h && v;
    }

    private calcCanvasAABB(): AABB {
        const b = computeTextWorldBounds(
            this._x,
            this._y,
            this.unrotatedWidth,
            this.unrotatedHeight,
            this._anchor,
            this._rotation,
        );
        this._canvasAABB.x1 = b.x1;
        this._canvasAABB.y1 = b.y1;
        this._canvasAABB.x2 = b.x2;
        this._canvasAABB.y2 = b.y2;
        return this._canvasAABB;
    }

}
