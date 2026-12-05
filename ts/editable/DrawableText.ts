import { Drawable } from "./Drawable";
import { Canvas } from "../Canvas";
import { DEFAULT_RENDER_OPTIONS, Renderer, RenderOptions } from "../Renderer";
import { Projection2D } from "../scene/Projection2D";
import { Size } from "../util/Size";
import { alphaOf, Rgba, rgbaToCss, rgbOf, withAlpha, withRgb } from "../util/Color";
import { AABB } from "../util/AABB";
import { html, TemplateResult } from "lit-html";
import { Primitive, PrimitivePack } from "./Primitive";
import { EditableColor, EditableDeleteClone, EditableMove, EditablePick } from "./Editable";
import { Selection, SelectType } from "../scene/Selection";
import { createHistoryId, reserveHistoryId } from "../history/HistoryId";

export interface DrawableTextRenderState {
    readonly screenFontSize: number;
    readonly aabb: AABB;
    readonly displayText: string;
    readonly alpha: number;
}

export class DrawableTextPack implements PrimitivePack {
    public constructor(text: string, color: Rgba, fontSize: Size, x: number, y: number, multiline: boolean = false) {
        this.text = text;
        this.color = color;
        this.fontSize = fontSize;
        this.x = x;
        this.y = y;
        this.multiline = multiline;
    }
    text: string = "";
    color: Rgba;
    fontSize: Size;
    x: number;
    y: number;
    multiline: boolean;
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

    public color: Rgba;
    public colorString: string;
    protected readonly fontSize: Size;
    public readonly historyId: number;

    public constructor(pack: DrawableTextPack, historyId: number = createHistoryId()) {
        reserveHistoryId(historyId);
        this.historyId = historyId;
        this.color = pack.color;
        this.colorString = rgbaToCss(this.color);
        this.fontSize = new Size(pack.fontSize.onScreen, pack.fontSize.onCanvas);
        this._x = pack.x;
        this._y = pack.y;
        this._multiline = !!pack.multiline;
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
    private canvasSwapped: number = -1;
    private canvasWidth: number = 0;
    private canvasHeight: number = 0;
    private screenWidth: number = 0;
    private screenHeight: number = 0;
    private screenFontSize: number = 0;

    get text(): string {
        return this._sourceText;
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
    public validateCanvasAABB(projection: Projection2D, renderer: Renderer, options: RenderOptions = DEFAULT_RENDER_OPTIONS): AABB {
        this.validate(projection, renderer, options);
        return this._canvasAABB;
    }

    get onScreen(): number {
        return this.fontSize.onScreen;
    }
    get onCanvas(): number {
        return this.fontSize.onCanvas;
    }
    set onScreen(onScreen: number) {
        this.fontSize.onScreen = onScreen;
        this.invalidate();
    }
    set onCanvas(onCanvas: number) {
        this.fontSize.onCanvas = onCanvas;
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

        if (chipLink || annotationLink) {
            console.log(this._link);
        }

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
        this.invalidate();
    }
    public flipY(centerY: number): void {
        this._y = centerY * 2 - this._y;
        this.invalidate();
    }
    public rotateCCW(centerX: number, centerY: number): void {
        let dx = this._x - centerX;
        let dy = this._y - centerY;
        this._x = centerX + dy;
        this._y = centerY - dx;
        this.invalidate();
    }
    public rotateCW(centerX: number, centerY: number): void {
        let dx = this._x - centerX;
        let dy = this._y - centerY;
        this._x = centerX - dy;
        this._y = centerY + dx;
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
            this.fontSize.clone(),
            this._x + offsetX,
            this._y + offsetY,
            this._multiline,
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
            this.fontSize.clone(),
            this._x,
            this._y,
            this._multiline,
        )
    }

    public applyPack(pack: DrawableTextPack): void {
        this.color = pack.color;
        this.colorString = rgbaToCss(this.color);
        this.fontSize.onScreen = pack.fontSize.onScreen;
        this.fontSize.onCanvas = pack.fontSize.onCanvas;
        this._x = pack.x;
        this._y = pack.y;
        this._multiline = !!pack.multiline;
        this.text = pack.text;
        this.invalidate();
    }

    public render(renderer: Renderer, projection: Projection2D, options: RenderOptions = DEFAULT_RENDER_OPTIONS): void {
        const alpha = alphaOf(this.color) / 255;
        const rotateText = !!(options && options.rotateText);
        this.validate(projection, renderer, options);
        if (this.screenFontSize < 3 || alpha <= 0) return;
        renderer.setColor(this.colorString);
        let inScreen = projection.localAABBInScreen(this._canvasAABB);
        if (inScreen) {
            renderer.renderText(projection, this.renderText, this.screenFontSize, this._x, this._y, "center", "middle", alpha, rotateText);

            if (this._link) { //draw underline
                if (rotateText) {
                    const u1 = projection.toScreen(this._canvasAABB.x1, this._canvasAABB.y2);
                    const u2 = projection.toScreen(this._canvasAABB.x2, this._canvasAABB.y2);
                    renderer.drawRect(
                        u1.x, u1.y, u2.x, u2.y,
                        false, true, Renderer.cssPx(2)
                    );
                } else {
                    let p1 = projection.toScreen(this._canvasAABB.x1, this._canvasAABB.y1);
                    let p2 = projection.toScreen(this._canvasAABB.x2, this._canvasAABB.y2);
                    const minX = Math.min(p1.x, p2.x);
                    const maxX = Math.max(p1.x, p2.x);
                    const maxY = Math.max(p1.y, p2.y);
                    renderer.drawRect(
                        minX, maxY, maxX, maxY,
                        false, true, Renderer.cssPx(2)
                    );
                }
            }
        }
    }

    public syncRenderState(
        projection: Projection2D,
        renderer: Renderer,
        options: RenderOptions = DEFAULT_RENDER_OPTIONS,
    ): DrawableTextRenderState {
        this.validate(projection, renderer, options);
        return {
            screenFontSize: this.screenFontSize,
            aabb: this._canvasAABB,
            displayText: this.renderText,
            alpha: alphaOf(this.color) / 255,
        };
    }

    private validate(projection: Projection2D, renderer: Renderer, options: RenderOptions = DEFAULT_RENDER_OPTIONS) {
        const dpr = Renderer.dpr();
        const rotateText = !!(options && options.rotateText);
        const swapped = !rotateText && (projection.getRotation() & 1) === 1;
        const swappedFlag = swapped ? 1 : 0;
        if (!this.sizeValid || this.canvasScale !== projection.getScale() || this.canvasDpr !== dpr || this.canvasSwapped !== swappedFlag) {
            if (!renderer) return;
            this.sizeValid = true;

            let { width, totalHeight, fontSize } = renderer.measureText(projection, this.renderText, this.fontSize);
            let ratio = projection.sizeToLocal(1);
            this.canvasScale = projection.getScale();
            this.canvasDpr = dpr;
            this.canvasSwapped = swappedFlag;
            this.canvasWidth = (swapped ? totalHeight : width) * ratio / 2;
            this.canvasHeight = (swapped ? width : totalHeight) * ratio / 2;
            this.screenWidth = width;
            this.screenHeight = totalHeight;
            this.screenFontSize = fontSize;

            this.calcCanvasAABB();
        }
    }

    private get renderText(): string {
        return this._text || "-";
    }

    public pick(x: number, y: number, radius: number): boolean {
        let h = (this._x - this.canvasWidth - radius <= x) && (x <= this._x + this.canvasWidth + radius);
        let v = (this._y - this.canvasHeight - radius <= y) && (y <= this._y + this.canvasHeight + radius);
        return h && v;
    }

    private calcCanvasAABB(): AABB {
        this._canvasAABB.x1 = this.x - this.canvasWidth;
        this._canvasAABB.y1 = this.y - this.canvasHeight;
        this._canvasAABB.x2 = this.x + this.canvasWidth;
        this._canvasAABB.y2 = this.y + this.canvasHeight;
        return this._canvasAABB;
    }

    public renderUi(canvas: Canvas): TemplateResult {
        return html`<textedit-element .texts=${[this]} .canvas=${canvas}></textedit-element>`;
    }
}
