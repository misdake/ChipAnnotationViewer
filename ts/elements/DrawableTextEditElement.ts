import { customElement, html, LitElement, property, TemplateResult } from "lit-element";
import { DrawableText } from "../editable/DrawableText";
import { Canvas } from "../Canvas";
import { Renderer } from "../Renderer";
import { alphaOf, rgbOf } from "../util/Color";
import "./ColorAlphaElement"
import "./NumberInputElement"
import "./TextInputElement"
import "./SizeInputElement"
import "./TriStateCheckboxElement"
import { getUnifiedValue } from "../util/MultiSelect";
import { cloneIcon, deleteIcon, linkIcon } from "../util/Icons";
import { DeleteConfirmation } from "../util/DeleteConfirmation";
import { annotationHistory } from "../history/AnnotationHistory";
import { QuarterTurn } from "../scene/ChipTransform";
import { TEXT_ANCHORS, TextAnchor } from "../editable/TextLayout";

const TEXT_ROTATIONS: ReadonlyArray<{ readonly value: QuarterTurn; readonly label: string; readonly area: string; readonly deg: number }> = [
    { value: 0, label: "0°", area: "rot0", deg: 0 },
    { value: 1, label: "90°", area: "rot90", deg: 90 },
    { value: 2, label: "180°", area: "rot180", deg: 180 },
    { value: 3, label: "270°", area: "rot270", deg: -90 },
];

@customElement('textedit-element')
export class TextEdit extends LitElement {

    @property()
    texts: DrawableText[] = [];

    @property()
    canvas: Canvas;

    @property({ type: Boolean })
    showActions: boolean = true;
    @property()
    extraActions: TemplateResult;

    private unsubscribeHistory: () => void = null;

    connectedCallback() {
        super.connectedCallback();
        this.unsubscribeHistory = annotationHistory.subscribe(() => {
            this.requestUpdate();
        });
    }

    disconnectedCallback() {
        if (this.unsubscribeHistory) {
            this.unsubscribeHistory();
            this.unsubscribeHistory = null;
        }
        super.disconnectedCallback();
    }

    deleteText() {
        annotationHistory.removeDrawables(this.canvas, this.texts, "text.delete");
    }
    confirmDeleteText() {
        const target = this.texts.length === 1 ? "this text" : `${this.texts.length} texts`;
        DeleteConfirmation.confirm(target).then(confirmed => {
            if (confirmed) this.deleteText();
        });
    }
    copyText() {
        const offset = this.canvas.getActiveProjection().sizeToLocal(Renderer.cssPx(20));
        annotationHistory.cloneDrawables(this.canvas, this.texts, offset, offset, "text.clone");
    }

    private getText(): string | undefined {
        return getUnifiedValue(this.texts, t => this.stripLinkMarkup(t.text));
    }
    private getLink(): string | undefined {
        return getUnifiedValue(this.texts, t => t.link || '');
    }
    private getLinkBadgeLabel(): string {
        const markup = getUnifiedValue(this.texts, t => this.linkMarkupOf(t.text));
        if (!markup) return '';
        const chipLink = DrawableText.CHIP_LINK_REGEX.exec(markup);
        if (chipLink) return chipLink[1];
        const annotationLink = DrawableText.ANNOTATION_LINK_REGEX.exec(markup);
        return annotationLink ? `${annotationLink[2]} · #${annotationLink[3]}` : '';
    }
    private getMultiline(): boolean {
        const value = getUnifiedValue(this.texts, t => t.multiline);
        return value === true;
    }
    private getRgb(): number | undefined {
        return getUnifiedValue(this.texts, t => rgbOf(t.color));
    }
    private getAlpha(): number | undefined {
        return getUnifiedValue(this.texts, t => alphaOf(t.color));
    }
    private getFontSize(): number | undefined {
        return getUnifiedValue(this.texts, t => t.fontSize, (a, b) => Math.abs(a - b) <= 1e-6);
    }
    private getRotation(): QuarterTurn | undefined {
        return getUnifiedValue(this.texts, t => t.rotation);
    }
    private getAnchor(): TextAnchor | undefined {
        return getUnifiedValue(this.texts, t => t.anchor);
    }

    //the link markup (@chip[...] / @annotation[...](id) / @comment[...](id)) lives in the text but is never shown in the text box
    private stripLinkMarkup(value: string): string {
        const markup = this.linkMarkupOf(value);
        return markup ? value.replace(markup, "").replace(/\s+$/, "") : value;
    }
    private linkMarkupOf(value: string): string {
        const match = DrawableText.CHIP_LINK_REGEX.exec(value) || DrawableText.ANNOTATION_LINK_REGEX.exec(value);
        return match ? match[0] : "";
    }

    private editText = (content: string) => {
        annotationHistory.mutateDrawables(this.canvas, this.texts, "text.content", (items) => {
            for (const text of items as DrawableText[]) {
                const markup = this.linkMarkupOf(text.text);
                text.text = markup ? content + markup : content;
            }
        }, annotationHistory.mergeKey("text.content", this.texts));
        this.requestUpdate();
    };
    private setMultiline = (multiline: boolean) => {
        annotationHistory.mutateDrawables(this.canvas, this.texts, "text.multiline", (items) => {
            for (const text of items as DrawableText[]) text.multiline = multiline;
        });
        this.requestUpdate();
    };

    private linkInputOpen = false;
    private linkError = '';

    private toggleLinkInput = () => {
        this.linkInputOpen = !this.linkInputOpen;
        this.linkError = '';
        this.requestUpdate();
        if (this.linkInputOpen) {
            this.updateComplete.then(() => {
                const input = this.querySelector('input.linkUrlInput') as HTMLInputElement;
                if (input) input.focus();
            });
        }
    };

    //recognize a link to this viewer and turn it into text-link syntax
    private parseLinkUrl(raw: string): string | null {
        let url: URL;
        try {
            url = new URL(raw.trim());
        } catch (_) {
            return null;
        }
        if (url.origin !== window.location.origin || url.pathname !== window.location.pathname) return null;
        const chip = url.searchParams.get('chip') || url.searchParams.get('map');
        if (!chip || !/^\w+$/.test(chip)) return null;
        const annotation = parseInt(url.searchParams.get('annotation') || '0', 10);
        if (annotation > 0) return `@annotation[${chip}](${annotation})`;
        const commentId = parseInt(url.searchParams.get('commentId') || '0', 10);
        if (commentId > 0) return `@comment[${chip}](${commentId})`;
        return `@chip[${chip}]`;
    }

    private applyLink = (raw: string) => {
        const trimmed = raw.trim();
        let suffix = '';
        if (trimmed) {
            suffix = this.parseLinkUrl(trimmed);
            if (!suffix) {
                this.linkError = 'Not a link to this viewer (expected a chip/annotation link)';
                this.requestUpdate();
                return;
            }
        }
        const markup = suffix; //empty input removes the link
        annotationHistory.mutateDrawables(this.canvas, this.texts, "text.content", (items) => {
            for (const text of items as DrawableText[]) {
                const body = this.stripLinkMarkup(text.text);
                text.text = body + markup;
            }
        });
        this.linkInputOpen = false;
        this.linkError = '';
        this.requestUpdate();
    };

    private onLinkInputKeydown = (event: KeyboardEvent) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
            this.applyLink((event.target as HTMLInputElement).value);
            return;
        }
        if (event.key === 'Enter') {
            this.applyLink((event.target as HTMLInputElement).value);
            event.preventDefault();
        } else if (event.key === 'Escape') {
            this.toggleLinkInput();
            event.preventDefault();
        }
        event.stopPropagation();
    };

    private onFontSizeInput = (value: number) => {
        annotationHistory.mutateDrawables(this.canvas, this.texts, "text.size", (items) => {
            for (const text of items as DrawableText[]) {
                text.fontSize = value;
            }
        }, annotationHistory.mergeKey("text.size", this.texts));
        this.requestUpdate();
    };

    private setRotation = (rotation: QuarterTurn) => {
        annotationHistory.mutateDrawables(this.canvas, this.texts, "text.rotation", (items) => {
            for (const text of items as DrawableText[]) {
                text.rotation = rotation;
            }
        });
        this.requestUpdate();
    };

    private setAnchor = (anchor: TextAnchor) => {
        const proj = this.canvas ? this.canvas.getActiveProjection() : undefined;
        const renderer = this.canvas ? this.canvas.env.renderer : undefined;
        annotationHistory.mutateDrawables(this.canvas, this.texts, "text.anchor", (items) => {
            for (const text of items as DrawableText[]) {
                text.setAnchorPreserveBounds(anchor, proj, renderer);
            }
        });
        this.requestUpdate();
    };

    render() {
        const multiline = this.getMultiline();
        const textValue = this.getText() || "";
        const link = this.getLink() || "";
        const rotation = this.getRotation();
        const anchor = this.getAnchor();
        const actionButtons = this.showActions || this.extraActions
            ? html`
                <div class="toolButtonRow">
                    ${this.showActions ? html`
                        <button class="iconButton deleteIconButton" @click=${() => this.confirmDeleteText()} title="Delete Text" aria-label="Delete Text">${deleteIcon}</button>
                        <button class="iconButton" @click=${() => this.copyText()} title="Clone Text" aria-label="Clone Text">${cloneIcon}</button>
                    ` : html``}
                    ${this.extraActions || html``}
                </div>
            `
            : html``;
        return html`
            ${actionButtons}

            <div class="editorConfigSection">
                <div class="configColorHeader">
                    <span class="editorConfigTitle">Text</span>
                    <span class="configColorHeaderControls">
                        ${link ? html`
                            <span class="linkBadge" @click=${this.toggleLinkInput} title=${link}>
                                ${linkIcon}<span class="linkBadgeLabel">${this.getLinkBadgeLabel()}</span>
                                <span class="linkBadgeRemove" title="Remove link" @click=${(event: Event) => {
                                    event.stopPropagation();
                                    this.applyLink('');
                                }}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></span>
                            </span>
                        ` : html`
                            <button class="linkBadgeAdd" @click=${this.toggleLinkInput} title="Add link">${linkIcon}<span>link</span></button>
                        `}
                        <tristate-checkbox
                            .state=${multiline ? 'all' : 'none'}
                            label="Multiline"
                            .onChange=${(state: "none" | "all") => this.setMultiline(state === "all")}
                        ></tristate-checkbox>
                    </span>
                </div>
                ${this.linkInputOpen ? html`
                    <div class="linkUrlRow">
                        <input
                            class="linkUrlInput"
                            type="text"
                            placeholder="Paste a viewer link"
                            title="Paste a link to this viewer, e.g. ?chip=Fiji&annotation=12 — recognized as @chip/@annotation (@comment is supported for legacy links only). Submit with an empty value to remove the link."
                            .value=${link}
                            @keydown=${this.onLinkInputKeydown}
                        />
                        <button class="linkConfirmButton" title="Apply link" aria-label="Apply link" @click=${() => {
                            const input = this.querySelector('input.linkUrlInput') as HTMLInputElement;
                            if (input) this.applyLink(input.value);
                        }}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="4,12 10,18 20,6"/></svg></button>
                    </div>
                    ${this.linkError ? html`<div style="color: var(--error-color, #d33); font-size: 12px; margin-top: 4px;">${this.linkError}</div>` : ''}
                ` : ''}
                <div style="margin-top: 6px;">
                    ${multiline
                ? html`
                            <textarea
                                rows="3"
                                .value=${textValue}
                                @input="${(ev: Event) => this.editText((ev.target as HTMLTextAreaElement).value)}"
                            ></textarea>
                        `
                : html`
                            <text-input
                                .value=${textValue}
                                .placeholder=${"-"}
                                .onChange=${(val: string) => this.editText(val)}
                            ></text-input>
                        `
            }
                </div>
            </div>

            <div class="editorConfigSection">
                <div class="editorConfigTitle">Text Color</div>
                <coloralpha-element
                    .currentRgb=${this.getRgb()}
                    .currentAlpha=${this.getAlpha()}
                    .setRgb=${(rgb: number) => {
                annotationHistory.mutateDrawables(this.canvas, this.texts, "text.color", (items) => {
                    for (const text of items as DrawableText[]) text.setColorAlpha(rgb, undefined);
                }, annotationHistory.mergeKey("text.color", this.texts));
            }}
                    .setAlpha=${(alpha: number) => {
                annotationHistory.mutateDrawables(this.canvas, this.texts, "text.alpha", (items) => {
                    for (const text of items as DrawableText[]) text.setColorAlpha(undefined, alpha);
                }, annotationHistory.mergeKey("text.alpha", this.texts));
            }} 
                ></coloralpha-element>
            </div>

            <div class="editorConfigSection">
                <div class="editorConfigTitle">Size</div>
                <size-input
                    .value=${this.getFontSize()}
                    .onChange=${this.onFontSizeInput}
                ></size-input>
            </div>

            <div class="editorConfigSection">
                <div class="textLayoutSplit">
                    <div class="textLayoutBlock textLayoutBlockRotate">
                        <div class="editorConfigTitle">Rotate</div>
                        <div class="textRotatePad" role="group" aria-label="Text rotation">
                            ${TEXT_ROTATIONS.map(item => {
                                const active = rotation === item.value;
                                return html`
                                    <button
                                        type="button"
                                        class="textRotateBtn textRotateBtn-${item.area} ${active ? "active" : ""}"
                                        aria-label="Rotate ${item.label}"
                                        aria-pressed=${active ? "true" : "false"}
                                        title="Rotate ${item.label}"
                                        @click=${() => this.setRotation(item.value)}
                                    ><span class="textRotateLabel" style="transform: rotate(${item.deg}deg)">${item.label}</span></button>
                                `;
                            })}
                        </div>
                    </div>
                    <div class="textLayoutBlock textLayoutBlockAnchor" title="Anchor point (pivot for rotation, resizing, and multiline alignment)">
                        <div class="editorConfigTitle">Anchor</div>
                        <div class="textAnchorGrid" role="group" aria-label="Text anchor">
                            ${TEXT_ANCHORS.map(item => {
                                const active = anchor === item.value;
                                return html`
                                    <button
                                        type="button"
                                        class="textAnchorCell ${active ? "active" : ""}"
                                        aria-label=${item.label}
                                        aria-pressed=${active ? "true" : "false"}
                                        title=${item.label}
                                        @click=${() => this.setAnchor(item.value)}
                                    >
                                        <span class="textAnchorDot"></span>
                                    </button>
                                `;
                            })}
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    createRenderRoot() {
        return this;
    }

}
