import { customElement, html, LitElement, property } from "lit-element";
import { Canvas } from "../Canvas";
import { DrawablePolyline } from "../editable/DrawablePolyline";
import { annotationHistory } from "../history/AnnotationHistory";
import { ChipNode } from "../scene/ChipNode";
import { CHIP_SCALE_EPSILON, MAX_CHIP_SCALE, MIN_CHIP_SCALE } from "../scene/ChipTransform";
import { Selection, SelectType } from "../scene/Selection";
import { DeleteConfirmation } from "../util/DeleteConfirmation";
import { deleteIcon, flipXIcon, flipYIcon, focusSelectionIcon, rotateCCWIcon, rotateCWIcon } from "../util/Icons";
import "./NumberInputElement";
import "./TriStateCheckboxElement";

function formatMm(value: number): string {
    return `${Math.round(value * 100) / 100} mm`;
}

@customElement("chipedit-element")
export class ChipEditElement extends LitElement {
    @property()
    node: ChipNode;

    @property()
    canvas: Canvas;

    @property()
    onCreateMaskPolyline?: (node: ChipNode) => void;

    @property()
    onCreateMaskRect?: (node: ChipNode) => void;

    private unsubscribeHistory: () => void = null;
    private unsubscribeSelect: () => void = null;

    connectedCallback(): void {
        super.connectedCallback();
        this.unsubscribeHistory = annotationHistory.subscribe(() => {
            this.requestUpdate();
        });
        this.unsubscribeSelect = Selection.register(
            () => this.requestUpdate(),
            () => this.requestUpdate(),
        );
    }

    disconnectedCallback(): void {
        if (this.unsubscribeHistory) {
            this.unsubscribeHistory();
            this.unsubscribeHistory = null;
        }
        if (this.unsubscribeSelect) {
            this.unsubscribeSelect();
            this.unsubscribeSelect = null;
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
        this.canvas.focusWorldAABB(this.node.getEffectiveWorldAABB() || this.node.getWorldAABB());
        this.canvas.getElement().focus({ preventScroll: true });
    }

    private removeChip(): void {
        if (!this.canvas || !this.node || !this.canvas.canRemoveChipNode(this.node)) return;
        const label = this.node.chip.listname || this.node.chip.name;
        DeleteConfirmation.confirm(label).then(confirmed => {
            if (confirmed && this.canvas && this.node) {
                annotationHistory.removeChipNode(this.canvas, this.node);
            }
        });
    }

    private toggleFixed(fixed: boolean): void {
        if (!this.canvas || !this.node) return;
        annotationHistory.setChipFixed(this.canvas, this.node, fixed);
        this.canvas.getElement().focus({ preventScroll: true });
        this.requestUpdate();
    }

    private toggleListed(listed: boolean): void {
        if (!this.canvas || !this.node) return;
        annotationHistory.setChipListed(this.canvas, this.node, listed);
        this.canvas.getElement().focus({ preventScroll: true });
        this.requestUpdate();
    }

    private resetPosition(): void {
        if (!this.canvas || !this.node || this.node.fixed) return;
        annotationHistory.resetChipPosition(this.canvas, this.node);
        this.canvas.getElement().focus({ preventScroll: true });
        this.requestUpdate();
    }

    private setScale(scale: number): void {
        if (!this.canvas || !this.node || this.node.fixed) return;
        annotationHistory.setChipScale(this.canvas, this.node, scale);
        this.requestUpdate();
    }

    private resetScale(): void {
        if (!this.canvas || !this.node || this.node.fixed) return;
        annotationHistory.resetChipScale(this.canvas, this.node);
        this.canvas.getElement().focus({ preventScroll: true });
        this.requestUpdate();
    }

    private selectMask(mask: DrawablePolyline): void {
        if (!this.canvas || !this.node || !mask) return;
        this.canvas.setActiveNode(this.node);
        Selection.select(SelectType.POLYLINE, mask);
        this.canvas.getElement().focus({ preventScroll: true });
    }

    private deleteMask(mask: DrawablePolyline): void {
        if (!this.canvas || !mask) return;
        annotationHistory.removeDrawables(this.canvas, [mask], "mask.delete");
        this.requestUpdate();
    }

    render() {
        if (!this.node) return html``;

        const { chip, chipScale, transform } = this.node;
        const locked = !!this.node.fixed;
        const canRemove = this.canvas ? this.canvas.canRemoveChipNode(this.node) : false;
        const listed = this.node.listed !== false;
        const canUnlist = this.canvas ? this.canvas.canSetChipListed(this.node, false) : false;
        const listedDisabled = listed && !canUnlist;
        const rot = transform.rotation;
        const mirrored = transform.flipX;
        const swapped = (rot & 1) === 1;
        const orientedWidthMm = swapped ? chipScale.heightMm : chipScale.widthMm;
        const orientedHeightMm = swapped ? chipScale.widthMm : chipScale.heightMm;
        const orientedWidthPx = swapped ? chip.height : chip.width;
        const orientedHeightPx = swapped ? chip.width : chip.height;
        const worldBox = this.node.getWorldAABB();
        const atOrigin = Math.abs(worldBox.x1) <= 1e-4 && Math.abs(worldBox.y1) <= 1e-4;
        const scale = transform.scale;
        const isScaled = Math.abs(scale - 1) > CHIP_SCALE_EPSILON;
        const scaledWidthMm = orientedWidthMm * scale;
        const scaledHeightMm = orientedHeightMm * scale;
        const orientationLabel = `${rot * 90}°${mirrored ? " · Mirrored" : ""}`;
        const positionLabel = `${Math.round(worldBox.x1 * 100) / 100}, ${Math.round(worldBox.y1 * 100) / 100} mm`;

        return html`
            <div class="toolButtonRow chipToolButtonRow">
                <button class="iconButton" type="button" title="Rotate chip 90° CCW" aria-label="Rotate chip 90° CCW"
                    ?disabled=${locked}
                    @click=${() => this.rotateChip(-1)}>${rotateCCWIcon}</button>
                <button class="iconButton" type="button" title="Rotate chip 90° CW" aria-label="Rotate chip 90° CW"
                    ?disabled=${locked}
                    @click=${() => this.rotateChip(1)}>${rotateCWIcon}</button>
                <button class="iconButton" type="button" title="Flip X" aria-label="Flip X"
                    ?disabled=${locked}
                    @click=${() => this.flipChip("x")}>${flipXIcon}</button>
                <button class="iconButton" type="button" title="Flip Y" aria-label="Flip Y"
                    ?disabled=${locked}
                    @click=${() => this.flipChip("y")}>${flipYIcon}</button>
                <button class="iconButton chipResetRotationButton" type="button" title="Reset rotation and mirror" aria-label="Reset rotation and mirror"
                    ?disabled=${locked || (rot === 0 && !mirrored)}
                    @click=${() => this.resetOrientation()}>0°</button>
                <button class="iconButton selectionFocusButton" type="button" title="Focus chip" aria-label="Focus chip"
                    @click=${() => this.focusChip()}>${focusSelectionIcon}</button>
                <button class="iconButton deleteIconButton" type="button"
                    ?disabled=${!canRemove}
                    title=${canRemove ? "Remove chip from canvas" : "Cannot remove the last chip"}
                    aria-label="Remove chip from canvas"
                    @click=${() => this.removeChip()}>${deleteIcon}</button>
            </div>
            <div class="chipEditInfo">
                <div class="chipEditRow">
                    <span class="chipEditLabel">Chip</span>
                    <strong class="chipEditValue" title=${chip.listname || chip.name}>${chip.listname || chip.name}</strong>
                </div>
                ${chipScale.isPhysical ? html`
                    <div class="chipEditRow" title=${isScaled ? `Scaled die size (original: ${formatMm(orientedWidthMm)} × ${formatMm(orientedHeightMm)})` : ""}>
                        <span class="chipEditLabel">Die Size</span>
                        <strong class="chipEditValue">${formatMm(scaledWidthMm)} × ${formatMm(scaledHeightMm)}</strong>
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
                <div class="chipEditRow">
                    <span class="chipEditLabel">Position</span>
                    <span class="chipEditValueWithAction">
                        <strong class="chipEditValue">${positionLabel}</strong>
                        <button
                            class="chipInlineResetBtn"
                            type="button"
                            title="Reset position to origin (0, 0)"
                            aria-label="Reset position to origin"
                            ?disabled=${locked || atOrigin}
                            @click=${() => this.resetPosition()}
                        >
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M3 12a9 9 0 1 0 3-6.7L3 8"/>
                                <path d="M3 3v5h5"/>
                            </svg>
                        </button>
                    </span>
                </div>
                <div class="chipEditRow" title="Scale multiplier anchored at visible top-left (for aligning dieshots across process nodes)">
                    <span class="chipEditLabel">Scale</span>
                    <span class="chipEditValueWithAction">
                        <number-input
                            .value=${scale}
                            .min=${MIN_CHIP_SCALE}
                            .max=${MAX_CHIP_SCALE}
                            .stepUnit=${"scale"}
                            .sigFigs=${4}
                            .compact=${true}
                            .inputWidth=${58}
                            .emptyFallback=${"revert"}
                            .disabled=${locked}
                            .ariaLabelText=${"Chip scale multiplier"}
                            .onChange=${(v: number) => this.setScale(v)}
                        ></number-input>
                        <span class="chipScaleSuffix">×</span>
                        <button
                            class="chipInlineResetBtn"
                            type="button"
                            title="Reset scale to 1×"
                            aria-label="Reset scale to 1x"
                            ?disabled=${locked || !isScaled}
                            @click=${() => this.resetScale()}
                        >
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M3 12a9 9 0 1 0 3-6.7L3 8"/>
                                <path d="M3 3v5h5"/>
                            </svg>
                        </button>
                    </span>
                </div>
                <div class="chipEditRow" title="Lock chip position and orientation">
                    <span class="chipEditLabel">Fixed</span>
                    <tristate-checkbox
                        .state=${locked ? "all" : "none"}
                        .onChange=${(state: "none" | "all") => this.toggleFixed(state === "all")}
                    ></tristate-checkbox>
                </div>
                <div class="chipEditRow" title=${listedDisabled ? "Show this annotation when browsing this chip (Chip -> Annotation list). At least one chip must remain listed." : "Show this annotation when browsing this chip (Chip -> Annotation list)"}>
                    <span class="chipEditLabel">Listed</span>
                    <tristate-checkbox
                        .state=${listed ? "all" : "none"}
                        .disabled=${listedDisabled}
                        .onChange=${(state: "none" | "all") => this.toggleListed(state === "all")}
                    ></tristate-checkbox>
                </div>
            </div>
            <div class="chipMasksSection">
                <div class="chipMasksHeader">
                    <span>Masks (${this.node.masks.length})</span>
                    <span class="chipMasksAddActions">
                        <button class="chipMaskAddBtn" type="button" title="Add mask polygon (4)" aria-label="Add mask polygon"
                            @click=${() => this.onCreateMaskPolyline?.(this.node)}>
                            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 18 5-11 6 4 5-7"/></svg>
                        </button>
                        <button class="chipMaskAddBtn" type="button" title="Add mask rectangle (5)" aria-label="Add mask rectangle"
                            @click=${() => this.onCreateMaskRect?.(this.node)}>
                            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="1"/></svg>
                        </button>
                    </span>
                </div>
                ${this.node.masks.length === 0 ? html`
                    <div class="chipMasksEmpty">No masks (full chip visible)</div>
                ` : html`
                    <div class="chipMasksList">
                        ${this.node.masks.map((mask, index) => html`
                            <div class="chipMaskRow">
                                <button class="chipMaskSelectBtn" type="button" @click=${() => this.selectMask(mask)}>
                                    Mask ${index + 1}
                                </button>
                                <button class="chipMaskDeleteBtn" type="button" title="Delete Mask" aria-label="Delete Mask"
                                    @click=${() => this.deleteMask(mask)}>${deleteIcon}</button>
                            </div>
                        `)}
                    </div>
                `}
            </div>
        `;
    }

    createRenderRoot() {
        return this;
    }
}
