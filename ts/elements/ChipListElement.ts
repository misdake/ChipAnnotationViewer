import { customElement, html, LitElement, property } from "lit-element";
import { Canvas } from "../Canvas";
import { annotationHistory } from "../history/AnnotationHistory";
import { ChipNode } from "../scene/ChipNode";
import { Selection, SelectType } from "../scene/Selection";

@customElement("chiplist-element")
export class ChipListElement extends LitElement {
    @property()
    canvas: Canvas;

    @property()
    focusedChipId: string | null = null;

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

    render() {
        const nodes = this.canvas ? this.canvas.getNodes() : [];
        if (nodes.length === 0) return html``;

        return html`
            <div class="chipListSection">
                <div class="chipListHeader">
                    <span>Chips (${nodes.length})</span>
                    ${!this.focusedChipId ? html`<span class="chipListHint">Click a chip to edit / mask</span>` : html``}
                </div>
                <div class="chipListItems">
                    ${nodes.map(node => {
                        const active = node.id === this.focusedChipId;
                        const label = node.chip.listname || node.chip.name;
                        const hiddenByMask = node.hasHiddenMaskClip();
                        return html`
                            <button
                                class="chipListRow ${active ? "active" : ""}"
                                type="button"
                                title=${label}
                                @click=${() => this.selectChip(node)}>
                                <span class="chipListName">${label}</span>
                                <span class="chipListBadges">
                                    ${!node.listed ? html`<span class="chipListBadge" title="Excluded from this chip's annotation list">Unlisted</span>` : html``}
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
