import { customElement, html, LitElement, property } from "lit-element";
import { Canvas } from "../Canvas";
import { annotationHistory } from "../history/AnnotationHistory";
import { ChipNode } from "../scene/ChipNode";
import { focusSelectionIcon, rotateCCWIcon, rotateCWIcon } from "../util/Icons";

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

    private resetRotation(): void {
        if (!this.canvas || !this.node) return;
        annotationHistory.setChipRotation(this.canvas, this.node, 0);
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
        const swapped = (rot & 1) === 1;
        const orientedWidthMm = swapped ? chipScale.heightMm : chipScale.widthMm;
        const orientedHeightMm = swapped ? chipScale.widthMm : chipScale.heightMm;
        const orientedWidthPx = swapped ? chip.height : chip.width;
        const orientedHeightPx = swapped ? chip.width : chip.height;
        const degrees = rot * 90;

        return html`
            <div class="toolButtonRow">
                <button class="iconButton" type="button" title="Rotate chip 90° CCW" aria-label="Rotate chip 90° CCW"
                    @click=${() => this.rotateChip(-1)}>${rotateCCWIcon}</button>
                <button class="iconButton" type="button" title="Rotate chip 90° CW" aria-label="Rotate chip 90° CW"
                    @click=${() => this.rotateChip(1)}>${rotateCWIcon}</button>
                <button class="iconButton chipResetRotationButton" type="button" title="Reset rotation to 0°" aria-label="Reset rotation to 0 degrees"
                    ?disabled=${rot === 0}
                    @click=${() => this.resetRotation()}>0°</button>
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
                    <span class="chipEditLabel">Rotation</span>
                    <strong class="chipEditValue">${degrees}°</strong>
                </div>
            </div>
        `;
    }

    createRenderRoot() {
        return this;
    }
}
