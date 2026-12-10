import { customElement, html, LitElement, property } from "lit-element";
import { Canvas } from "../Canvas";
import { annotationHistory } from "../history/AnnotationHistory";
import { ChipNode } from "../scene/ChipNode";
import { computeChipReorderTargetIndex } from "../scene/ChipOrder";
import { CHIP_SCALE_EPSILON } from "../scene/ChipTransform";
import { Selection, SelectType } from "../scene/Selection";
import { formatCleanNumber } from "../util/PhysicalUnit";

const dragGripIcon = html`<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="5.5" cy="3.5" r="1.2"/><circle cx="10.5" cy="3.5" r="1.2"/><circle cx="5.5" cy="8" r="1.2"/><circle cx="10.5" cy="8" r="1.2"/><circle cx="5.5" cy="12.5" r="1.2"/><circle cx="10.5" cy="12.5" r="1.2"/></svg>`;

@customElement("chiplist-element")
export class ChipListElement extends LitElement {
    @property()
    canvas: Canvas;

    @property()
    focusedChipId: string | null = null;

    private dragChipId: string | null = null;
    private dropTargetId: string | null = null;
    private dropPlaceAfter: boolean = false;
    private unsubscribeHistory: () => void = null;
    private unsubscribeSelect: () => void = null;

    connectedCallback(): void {
        super.connectedCallback();
        this.unsubscribeHistory = annotationHistory.subscribe(() => this.requestUpdate());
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

    private selectChip(node: ChipNode): void {
        if (!this.canvas || !node) return;
        this.canvas.setActiveNode(node);
        Selection.select(SelectType.CHIP, node);
        this.canvas.getElement().focus({ preventScroll: true });
    }

    private clearDragState(): void {
        if (!this.dragChipId && !this.dropTargetId) return;
        this.dragChipId = null;
        this.dropTargetId = null;
        this.dropPlaceAfter = false;
        this.requestUpdate();
    }

    private onRowDragStart(event: DragEvent, node: ChipNode): void {
        this.dragChipId = node.id;
        this.dropTargetId = null;
        this.dropPlaceAfter = false;
        if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData("text/plain", node.id);
        }
        this.requestUpdate();
    }

    private onRowDragOver(event: DragEvent, node: ChipNode): void {
        if (!this.dragChipId || this.dragChipId === node.id) return;
        event.preventDefault();
        if (event.dataTransfer) {
            event.dataTransfer.dropEffect = "move";
        }
        const row = event.currentTarget as HTMLElement;
        const rect = row.getBoundingClientRect();
        const placeAfter = event.clientY > rect.top + rect.height / 2;
        if (this.dropTargetId !== node.id || this.dropPlaceAfter !== placeAfter) {
            this.dropTargetId = node.id;
            this.dropPlaceAfter = placeAfter;
            this.requestUpdate();
        }
    }

    private onRowDragLeave(event: DragEvent, node: ChipNode): void {
        if (this.dropTargetId !== node.id) return;
        const related = event.relatedTarget as Node | null;
        const current = event.currentTarget as HTMLElement;
        if (related && current.contains(related)) return;
        this.dropTargetId = null;
        this.dropPlaceAfter = false;
        this.requestUpdate();
    }

    private onRowDrop(event: DragEvent, targetNode: ChipNode, displayNodes: readonly ChipNode[]): void {
        event.preventDefault();
        const draggedId = this.dragChipId || event.dataTransfer?.getData("text/plain") || null;
        const placeAfter = this.dropPlaceAfter;
        this.dragChipId = null;
        this.dropTargetId = null;
        this.dropPlaceAfter = false;

        if (!this.canvas || !draggedId || draggedId === targetNode.id) {
            this.requestUpdate();
            return;
        }
        const fromDisplayIndex = displayNodes.findIndex(n => n.id === draggedId);
        const overDisplayIndex = displayNodes.findIndex(n => n.id === targetNode.id);
        const targetNodeIndex = computeChipReorderTargetIndex(
            displayNodes.length,
            fromDisplayIndex,
            overDisplayIndex,
            placeAfter,
        );
        if (targetNodeIndex !== null) {
            const draggedNode = displayNodes[fromDisplayIndex];
            annotationHistory.reorderChipNode(this.canvas, draggedNode, targetNodeIndex);
        }
        this.requestUpdate();
    }

    render() {
        const nodes = this.canvas ? this.canvas.getNodes() : [];
        if (nodes.length === 0) return html``;

        // Top row corresponds to the front-most rendered chip (highest Z-order index).
        const displayNodes = nodes.slice().reverse();
        const canReorder = displayNodes.length > 1;
        const headerHint = canReorder
            ? "Drag to reorder"
            : (!this.focusedChipId ? "Click a chip to edit / mask" : "");

        return html`
            <div class="chipListSection">
                <div class="chipListHeader">
                    <span>Chips (${nodes.length})</span>
                    ${headerHint ? html`<span class="chipListHint">${headerHint}</span>` : html``}
                </div>
                <div class="chipListItems">
                    ${displayNodes.map(node => {
                        const active = node.id === this.focusedChipId;
                        const label = node.chip.listname || node.chip.name;
                        const hiddenByMask = node.hasHiddenMaskClip();
                        const isScaled = Math.abs(node.transform.scale - 1) > CHIP_SCALE_EPSILON;
                        const dragging = this.dragChipId === node.id;
                        const dropClass = this.dropTargetId === node.id
                            ? (this.dropPlaceAfter ? "drop-after" : "drop-before")
                            : "";
                        return html`
                            <button
                                class="chipListRow ${active ? "active" : ""} ${canReorder ? "draggable" : ""} ${dragging ? "dragging" : ""} ${dropClass}"
                                type="button"
                                draggable=${canReorder ? "true" : "false"}
                                title=${canReorder ? `${label} (drag to change Z-order)` : label}
                                @click=${() => this.selectChip(node)}
                                @dragstart=${canReorder ? (ev: DragEvent) => this.onRowDragStart(ev, node) : null}
                                @dragover=${canReorder ? (ev: DragEvent) => this.onRowDragOver(ev, node) : null}
                                @dragleave=${canReorder ? (ev: DragEvent) => this.onRowDragLeave(ev, node) : null}
                                @drop=${canReorder ? (ev: DragEvent) => this.onRowDrop(ev, node, displayNodes) : null}
                                @dragend=${canReorder ? () => this.clearDragState() : null}>
                                <span class="chipListRowMain">
                                    ${canReorder ? html`<span class="chipListGrip" aria-hidden="true">${dragGripIcon}</span>` : html``}
                                    <span class="chipListName">${label}</span>
                                </span>
                                <span class="chipListBadges">
                                    ${!node.listed ? html`<span class="chipListBadge" title="Hidden from this chip's annotation list (Chip -> Annotation lookup skips this chip)">Unlisted</span>` : html``}
                                    ${isScaled ? html`<span class="chipListBadge" title="Chip scale multiplier">${formatCleanNumber(node.transform.scale, 3)}×</span>` : html``}
                                    ${node.masks.length > 0 ? html`<span class="chipListBadge">${node.masks.length} ${node.masks.length === 1 ? "Mask" : "Masks"}</span>` : html``}
                                    ${node.fixed ? html`<span class="chipListBadge">Fixed</span>` : html``}
                                    ${hiddenByMask ? html`<span class="chipListBadge warn" title="Enabled masks lie outside this chip">Hidden</span>` : html``}
                                </span>
                            </button>
                        `;
                    })}
                </div>
            </div>
        `;
    }

    createRenderRoot() {
        return this;
    }
}
