import { customElement, html, LitElement, property } from "lit-element";
import { Canvas } from "../Canvas";
import { annotationHistory } from "../history/AnnotationHistory";
import { ChipNode } from "../scene/ChipNode";
import { flipXIcon, flipYIcon, focusSelectionIcon, rotateCCWIcon, rotateCWIcon } from "../util/Icons";

function formatMm(value: number): string {
    return `${Math.round(value * 100) / 100} mm`;
}

@customElement("chipedit-element")
export class ChipEditElement extends LitElement {
    @property()
    node: ChipNode;

    @property()
    canvas: Canvas;

    private unsubscribeHistory: () => void = null;

    connectedCallback(): void {
        super.connectedCallback();
        this.unsubscribeHistory = annotationHistory.subscribe(() => {
            this.requestUpdate();
        });
    }

    disconnectedCallback(): void {
        if (this.unsubscribeHistory) {
            this.unsubscribeHistory();
            this.unsubscribeHistory = null;
        }
        super.disconnectedCallback();
    }

    private rotateChip(deltaQuarterTurns: number): void {
        if (!this.canvas || !this.node) return;
        annotationHistory.rotateChip(this.canvas, this.node, deltaQuarterTurns);
        this.canvas.getElement().focus({ preventScroll: true });
        this.requestUpdate();
    }

    private flipChip(axis: "x" | "y"): void {
        if (!this.canvas || !this.node) return;
        annotationHistory.flipChip(this.canvas, this.node, axis);
        this.canvas.getElement().focus({ preventScroll: true });
        this.requestUpdate();
    }

    private resetOrientation(): void {
        if (!this.canvas || !this.node) return;
        annotationHistory.resetChipOrientation(this.canvas, this.node);
        this.canvas.getElement().focus({ preventScroll: true });
        this.requestUpdate();
    }

    private focusChip(): void {
        if (!this.canvas || !this.node) return;
        this.canvas.focusWorldAABB(this.node.getWorldAABB());
        this.canvas.getElement().focus({ preventScroll: true });
    }

    render() {
        if (!this.node) return html``;

        const { chip, chipScale, transform } = this.node;
        const rot = transform.rotation;
        const mirrored = transform.flipX;
        const swapped = (rot & 1) === 1;
        const orientedWidthMm = swapped ? chipScale.heightMm : chipScale.widthMm;
        const orientedHeightMm = swapped ? chipScale.widthMm : chipScale.heightMm;
        const orientedWidthPx = swapped ? chip.height : chip.width;
        const orientedHeightPx = swapped ? chip.width : chip.height;
        const orientationLabel = `${rot * 90}°${mirrored ? " · Mirrored" : ""}`;

        return html`
            <div class="toolButtonRow">
                <button class="iconButton" type="button" title="Rotate chip 90° CCW" aria-label="Rotate chip 90° CCW"
                    @click=${() => this.rotateChip(-1)}>${rotateCCWIcon}</button>
                <button class="iconButton" type="button" title="Rotate chip 90° CW" aria-label="Rotate chip 90° CW"
                    @click=${() => this.rotateChip(1)}>${rotateCWIcon}</button>
                <button class="iconButton" type="button" title="Flip X" aria-label="Flip X"
                    @click=${() => this.flipChip("x")}>${flipXIcon}</button>
                <button class="iconButton" type="button" title="Flip Y" aria-label="Flip Y"
                    @click=${() => this.flipChip("y")}>${flipYIcon}</button>
                <button class="iconButton chipResetRotationButton" type="button" title="Reset rotation and mirror" aria-label="Reset rotation and mirror"
                    ?disabled=${rot === 0 && !mirrored}
                    @click=${() => this.resetOrientation()}>0°</button>
                <button class="iconButton selectionFocusButton" type="button" title="Focus chip" aria-label="Focus chip"
                    @click=${() => this.focusChip()}>${focusSelectionIcon}</button>
            </div>
            <div class="chipEditInfo">
                <div class="chipEditRow">
                    <span class="chipEditLabel">Chip</span>
                    <strong class="chipEditValue" title=${chip.listname || chip.name}>${chip.listname || chip.name}</strong>
                </div>
                ${chipScale.isPhysical ? html`
                    <div class="chipEditRow">
                        <span class="chipEditLabel">Die Size</span>
                        <strong class="chipEditValue">${formatMm(orientedWidthMm)} × ${formatMm(orientedHeightMm)}</strong>
                    </div>
                ` : html``}
                <div class="chipEditRow">
                    <span class="chipEditLabel">Image</span>
                    <strong class="chipEditValue">${orientedWidthPx} × ${orientedHeightPx} px</strong>
                </div>
                <div class="chipEditRow">
                    <span class="chipEditLabel">Orientation</span>
                    <strong class="chipEditValue">${orientationLabel}</strong>
                </div>
            </div>
        `;
    }

    createRenderRoot() {
        return this;
    }
}
