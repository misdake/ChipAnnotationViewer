import { Projection2D } from './scene/Projection2D';
import { Size } from './util/Size';
import { ScreenRect } from './util/ScreenRect';
import { Point } from './editable/DrawablePolyline';
import { quarterTurnCosSin, QuarterTurn } from './scene/ChipTransform';

export interface RenderOptions {
    readonly rotateText: boolean;
}

export const DEFAULT_RENDER_OPTIONS: RenderOptions = {
    rotateText: false,
};

export class Renderer {
    private splitTextLines(text: string): string[] {
        return text.split(/\^\^|\r?\n/);
    }
    private canvasElement: HTMLCanvasElement;
    private context: CanvasRenderingContext2D;

    public constructor(canvasElement: HTMLCanvasElement, context: CanvasRenderingContext2D) {
        this.canvasElement = canvasElement;
        this.context = context;
    }

    public getWidth(): number {
        return this.canvasElement.width;
    }

    public getHeight(): number {
        return this.canvasElement.height;
    }

    public clear(): void {
        this.context.fillStyle = "#000000";
        this.context.fillRect(0, 0, this.canvasElement.width, this.canvasElement.height);
    }

    public clearTransparent(): void {
        this.context.clearRect(0, 0, this.canvasElement.width, this.canvasElement.height);
    }

    public withClipRect(rect: ScreenRect, draw: () => void): void {
        if (!rect || rect.width <= 0 || rect.height <= 0) return;
        this.context.save();
        try {
            this.context.beginPath();
            this.context.rect(rect.left, rect.top, rect.width, rect.height);
            this.context.clip();
            draw();
        } finally {
            this.context.restore();
        }
    }

    public setColor(color: string) {
        this.context.fillStyle = color;
        this.context.strokeStyle = color;
    }
    public setFillColor(color: string) {
        this.context.fillStyle = color;
    }
    public setStrokeColor(color: string) {
        this.context.strokeStyle = color;
    }

    public calculateLineWidth(projection: Projection2D, lineWidth?: Size): number {
        if (!lineWidth) return Renderer.cssPx(1);
        const onScreen = Renderer.cssPx(lineWidth.onScreen);
        const onCanvas = projection.sizeToScreen(lineWidth.onCanvas);
        return onScreen + onCanvas;
    }

    public static dpr(): number {
        return Math.max(1, window.devicePixelRatio || 1);
    }

    public static cssPx(px: number): number {
        return px * Renderer.dpr();
    }

    // a crisp 1 CSS pixel stroke, expressed in device pixels (the canvas is dpr-scaled)
    public static cssLineWidth(): number {
        return Renderer.dpr();
    }


    //---------------------------------------------
    //polyline

    public renderPolylinePath(projection: Projection2D, path: Path2D, fill: boolean, stroke: boolean, lineWidth?: Size): void {
        if (!path) return;
        const { a, b, c, d, e, f } = projection.getMatrix();
        const scale = projection.getScale();
        if (!(scale > 0)) return;

        this.context.setTransform(a, b, c, d, e, f);
        try {
            this.context.lineCap = "round";
            this.context.lineJoin = "round";

            if (fill) {
                this.context.fill(path);
            }
            if (stroke) {
                this.context.lineWidth = this.calculateLineWidth(projection, lineWidth) / scale;
                this.context.stroke(path);
            }
        } finally {
            this.context.setTransform(1, 0, 0, 1, 0, 0);
        }
    }

    public renderPolyline(projection: Projection2D, points: Point[], closed: boolean, fill: boolean, stroke: boolean, lineWidth?: Size) {
        if (points.length === 0) return;

        this.context.lineWidth = this.calculateLineWidth(projection, lineWidth);
        this.context.beginPath();
        this.context.lineCap = "round";
        this.context.lineJoin = "round";

        let start = projection.toScreen(points[0].x, points[0].y);
        this.context.moveTo(start.x, start.y);
        for (let i = 1; i < points.length; i++) {
            let point = projection.toScreen(points[i].x, points[i].y);
            this.context.lineTo(point.x, point.y);
        }
        if (closed) {
            this.context.closePath();
        }

        if (fill) {
            this.context.fill();
        }
        if (stroke) {
            this.context.stroke();
        }
    }

    //polyline
    //---------------------------------------------


    //---------------------------------------------
    //image

    private drawWithRotation(
        rotation: QuarterTurn,
        dx: number,
        dy: number,
        dw: number,
        dh: number,
        paint: (localW: number, localH: number) => void,
    ): void {
        try {
            switch (rotation) {
                case 1:
                    this.context.setTransform(0, 1, -1, 0, dx + dw, dy);
                    paint(dh, dw);
                    break;
                case 2:
                    this.context.setTransform(-1, 0, 0, -1, dx + dw, dy + dh);
                    paint(dw, dh);
                    break;
                case 3:
                    this.context.setTransform(0, -1, 1, 0, dx, dy + dh);
                    paint(dh, dw);
                    break;
                default:
                    paint(dw, dh);
                    break;
            }
        } finally {
            this.context.setTransform(1, 0, 0, 1, 0, 0);
        }
    }

    public drawImage(image: HTMLImageElement, rect: ScreenRect, rotation: QuarterTurn = 0) {
        if (!rect) return;
        if (!rotation) {
            this.context.drawImage(image, rect.left, rect.top, rect.width, rect.height);
            return;
        }
        this.drawWithRotation(rotation, rect.left, rect.top, rect.width, rect.height, (w, h) => {
            this.context.drawImage(image, 0, 0, w, h);
        });
    }

    public drawCroppedImage(image: HTMLImageElement, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number, rotation: QuarterTurn = 0) {
        if (!rotation) {
            this.context.drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh);
            return;
        }
        this.drawWithRotation(rotation, dx, dy, dw, dh, (w, h) => {
            this.context.drawImage(image, sx, sy, sw, sh, 0, 0, w, h);
        });
    }

    //image
    //---------------------------------------------


    //---------------------------------------------
    //shape

    public renderCircle(projection: Projection2D, x: number, y: number, radius: number, fill: boolean, stroke: boolean, lineWidth?: Size) {
        let position = projection.toScreen(x, y);
        let size = projection.sizeToScreen(radius);
        this.drawCircle(position.x, position.y, size, fill, stroke, this.calculateLineWidth(projection, lineWidth));
    }

    public drawCircle(x: number, y: number, radius: number, fill: boolean, stroke: boolean, lineWidth?: number) {
        this.context.lineWidth = lineWidth || 1;

        this.context.beginPath();
        this.context.arc(x, y, radius, 0, Math.PI * 2);
        this.context.closePath();

        if (fill) {
            this.context.fill();
        }
        if (stroke) {
            this.context.stroke();
        }
    }

    public drawRect(x1: number, y1: number, x2: number, y2: number, fill: boolean, stroke: boolean, lineWidth?: number) {
        this.context.lineWidth = lineWidth || 1;

        this.context.beginPath();
        this.context.moveTo(x1, y1);
        this.context.lineTo(x1, y2);
        this.context.lineTo(x2, y2);
        this.context.lineTo(x2, y1);
        this.context.closePath();

        if (fill) {
            this.context.fill();
        }
        if (stroke) {
            this.context.stroke();
        }
    }

    //shape
    //---------------------------------------------


    //---------------------------------------------
    //text

    public measureText(projection: Projection2D, text: string, fontSize: Size) {
        let lines = this.splitTextLines(text);
        let size = this.calculateLineWidth(projection, fontSize);
        this.context.font = size + "px Arial";
        let maxWidth = 0;
        for (let line of lines) {
            let textMetrics = this.context.measureText(line);
            maxWidth = Math.max(textMetrics.width, maxWidth);
        }
        return {width: maxWidth, totalHeight: size * lines.length, fontSize: size};
    }

    public renderText(projection: Projection2D, text: string, fontSize: number, x: number, y: number, anchorX: CanvasTextAlign, anchorY: CanvasTextBaseline, alpha: number = 1, rotateText: boolean = false) {
        if (alpha <= 0) return;
        let position = projection.toScreen(x, y);
        let lines = this.splitTextLines(text);
        let offsetY = (lines.length - 1) * fontSize / 2;
        const rotation = rotateText ? projection.getRotation() : 0;
        if (!rotation) {
            for (let i = 0; i < lines.length; i++) {
                let line = lines[i];
                this.drawText(line, fontSize, position.x, position.y + (i * fontSize) - offsetY, anchorX, anchorY, alpha);
            }
            return;
        }
        const { cos, sin } = quarterTurnCosSin(rotation);
        this.context.setTransform(cos, sin, -sin, cos, position.x, position.y);
        try {
            for (let i = 0; i < lines.length; i++) {
                let line = lines[i];
                this.drawText(line, fontSize, 0, (i * fontSize) - offsetY, anchorX, anchorY, alpha);
            }
        } finally {
            this.context.setTransform(1, 0, 0, 1, 0, 0);
        }
    }

    public drawText(text: string, fontSize: number, x: number, y: number, anchorX: CanvasTextAlign, anchorY: CanvasTextBaseline, alpha: number = 1) {
        const clampedAlpha = Math.max(0, Math.min(1, alpha));
        if (fontSize < 3 || clampedAlpha <= 0) return;
        this.context.textAlign = anchorX;
        this.context.textBaseline = anchorY;
        this.context.font = fontSize + "px Arial";

        const prevStrokeStyle = this.context.strokeStyle;
        const prevLineWidth = this.context.lineWidth;
        const prevLineJoin = this.context.lineJoin;
        const prevMiterLimit = this.context.miterLimit;

        const strokeAlpha = 0.92 * Math.pow(clampedAlpha, 1.5);
        if (strokeAlpha > 0.001) {
            this.context.lineJoin = "round";
            this.context.miterLimit = 2;
            this.context.strokeStyle = `rgba(0, 0, 0, ${strokeAlpha})`;
            this.context.lineWidth = Math.min(Renderer.cssPx(2.2), fontSize * 0.35);
            this.context.strokeText(text, x, y);
        }
        this.context.fillText(text, x, y);

        this.context.strokeStyle = prevStrokeStyle;
        this.context.lineWidth = prevLineWidth;
        this.context.lineJoin = prevLineJoin;
        this.context.miterLimit = prevMiterLimit;
    }

    //text
    //---------------------------------------------
}
