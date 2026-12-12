import { customElement, html, LitElement, property, TemplateResult } from 'lit-element';
import { Chip, ChipContent } from '../data/Chip';
import { Canvas } from '../Canvas';
import { HttpError, NetUtil } from '../util/NetUtil';
import { Annotation, AnnotationContent, AnnotationData } from '../data/Annotation';
import { upgradeAnnotationData } from '../data/AnnotationDataUpgrade';
import { ClientApi, RecentUpdateEvent } from '../data/ClientApi';
import { deleteIcon, recentUpdatesIcon, renameIcon, saveIcon, shareIcon } from '../util/Icons';
import { notifyToast } from '../util/Toast';
import { AppModal, AppModalContext, AppModalHandle } from '../util/AppModal';
import { render as renderTemplate } from 'lit-html';
import { commentsPanel, CommentsTarget } from '../comments/CommentsPanel';
import { AABB } from '../util/AABB';
import { groupAdjacentChips } from '../util/ChipGrouping';
import { formatRecentUpdateRow, resolveRecentUpdateChips } from '../util/RecentUpdateFormat';
import { computeChipScale } from '../scene/ChipScale';

export interface SharedChipFocus {
    bounds: AABB;
    padding: number;
}

type HistoryWrite = 'push' | 'replace' | 'none';

type RecentUpdateFilterKind = RecentUpdateEvent['kind'];

interface ViewerHistoryState {
    chipAnnotationViewer: true;
    index: number;
    chip: string;
    annotation: number;
}

const commentIcon = html`
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M21 11.5a8.4 8.4 0 0 1-9 8.5 9.8 9.8 0 0 1-4.5-1.1L3 20l1.3-4A8.3 8.3 0 0 1 3 11.5a8.4 8.4 0 0 1 9-8.5 8.4 8.4 0 0 1 9 8.5Z" />
    </svg>`;

const chipInfoIcon = html`
    <svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" aria-hidden="true">
        <path d="M12 5h.01" />
        <path d="M12 11v8" />
    </svg>`;

const clearIcon = html`
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M6 6l12 12M18 6 6 18"/>
    </svg>`;

const newAnnotationIcon = html`
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h6"/><path d="M13 3v5h5"/><path d="M15 17h6M18 14v6"/>
    </svg>`;

const openChipIcon = html`
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4 6h10"/>
        <path d="M4 11h7"/>
        <path d="M4 16h6"/>
        <circle cx="16.5" cy="15.5" r="3.5"/>
        <path d="M19 18l2 2"/>
    </svg>`;

function localDayKey(time: number): string {
    const date = new Date(time);
    const pad = (value: number) => (value < 10 ? '0' : '') + value;
    return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`;
}

function getUrlParam(url: URL, defaultValue: string, ...paramNames: string[]): string {
    let r = defaultValue;
    for (let param of paramNames) {
        let v = url.searchParams.get(param) && decodeURIComponent(url.searchParams.get(param));
        if (v) r = v;
    }
    return r;
}

@customElement('select-element')
export class SelectElement extends LitElement {
    // chip selection box

    chip_name_toload: string;

    @property()
    chiplist_html: TemplateResult[];
    chiplist_array: Chip[];

    chip_current: Chip;
    @property()
    onSelectChip: (chip: Chip) => void;

    @property()
    chip_content_current: ChipContent;

    @property()
    onSelectChipContent: (chipContent: ChipContent, sharedFocus?: SharedChipFocus) => void;

    // chip selection box


    // annotation selection box

    annotation_id_toload: number;

    annotationlist_array: Annotation[] = [];

    @property()
    onSelectAnnotation: (annotation: Annotation, data: AnnotationData, focus: boolean) => void;
    @property()
    onDetachDeletedAnnotation: () => void;
    @property()
    canDiscardCurrentAnnotation: () => boolean;
    @property()
    isCurrentAnnotationDirty: () => boolean;

    @property({type: Number})
    chipCommentCount: number = null;
    @property({type: Number})
    annotationCommentCount: number = null;
    @property({type: Number})
    private annotationCommentTargetId: number = 0;
    @property({type: Boolean})
    showCreateAnnotation: boolean = false;
    @property({type: Boolean})
    canCreateAnnotation: boolean = false;
    @property({type: Boolean})
    highlightCreateAnnotation: boolean = false;
    @property()
    canvas: Canvas;
    @property({type: Number})
    userId: number = 0;
    @property()
    titleValue: string = '';
    @property()
    editMode: 'none' | 'create' | 'update' = 'none';
    @property({type: Boolean})
    creatingFromScratch: boolean = false;
    @property({type: Boolean})
    dirty: boolean = false;
    @property()
    getCreateAnnotationData: () => AnnotationData;
    @property()
    onAnnotationChanged: (title: string) => void;
    @property()
    onAnnotationSaved: () => void;
    @property()
    onAnnotationCreated: (annotation?: Annotation, data?: AnnotationData) => void;

    @property()
    annotation_current: Annotation;
    annotation_content_current: AnnotationContent;
    private annotationContentCache: Map<number, AnnotationData> = new Map();
    private annotationSelectionVersion = 0;
    private annotationListRequestVersion = 0;
    private annotationListInFlight: Promise<void> | null = null;
    private seenAnnotationUpdateTimes: Map<number, number> = new Map();
    private focusAnnotationId = 0;
    private sharedFocusToLoad: SharedChipFocus = null;
    private sharedFocusChipName = '';
    private recentUpdatesCache: RecentUpdateEvent[] = null;
    private recentUpdatesHandle: AppModalHandle = null;
    private recentResolveVersion = 0;
    private mobileUtilityPanel: HTMLElement = null;
    private recentUpdatesFilter: { [kind in RecentUpdateFilterKind]: boolean } = {
        'chip': true,
        'annotation-create': true,
        'annotation-update': true,
        'comment': true,
    };
    private chipSelectionVersion = 0;
    @property()
    private chipQuery = '';
    @property()
    private chipFilter = '';
    @property({ type: Boolean })
    private chipPickerOpen = false;
    @property({ type: Boolean })
    private annotationPickerOpen = false;
    @property({ type: Boolean })
    private annotationListLoading = false;
    @property({ type: Boolean })
    private annotationListLoaded = false;
    @property({ type: Boolean })
    private editingTitle = false;
    @property()
    private annotationBadges: { [aid: number]: 'new' | 'updated' } = {};
    private titleBeforeRename = '';
    private createdAnnotationIdToSelect = 0;
    private annotationDataToCreate: AnnotationData = null;
    @property({ type: Boolean })
    private advancedBrowserOpen = false;
    @property()
    private advancedName = '';
    @property()
    private advancedVendor = '';
    @property()
    private advancedType = '';
    @property()
    private advancedFamily = '';
    @property()
    private advancedSort: 'name' | 'classification' = 'classification';
    @property()
    private advancedSortDirection: 'asc' | 'desc' = 'asc';
    @property()
    private advancedSelectedChip: Chip = null;
    private advancedCurrentChip: Chip = null;
    private advancedBrowserTitle = 'Open Chip';
    private advancedBrowserSubtitle = 'Filter the complete chip catalog, then click a row to open it.';
    private advancedBrowserOnSelect: ((chip: Chip) => void) | null = null;
    private static readonly chipDetailCache = new Map<string, Promise<ChipContent>>();
    private static readonly resolvedChipContentCache = new Map<string, ChipContent>();
    private historyIndex = 0;
    private restoringHistory = false;

    private static getDummyAnnotation: () => Annotation = () => ({ aid: 0, chips: [], title: '', createTime: 0, updateTime: 0, userName: '', userId: 0 });

    // annotation selection box

    private static isViewerHistoryState(value: unknown): value is ViewerHistoryState {
        const state = value as ViewerHistoryState;
        return !!state && state.chipAnnotationViewer === true && Number.isInteger(state.index);
    }

    private targetUrl(chipName: string, annotationId: number): string {
        let url = `${window.location.pathname}?chip=${encodeURIComponent(chipName || 'Fiji')}`;
        if (annotationId > 0) url += `&annotation=${annotationId}`;
        return url;
    }

    private writeUrl(chipName: string, annotationId: number, write: HistoryWrite) {
        if (write === 'none') return;
        const index = write === 'push' ? this.historyIndex + 1 : this.historyIndex;
        const state: ViewerHistoryState = {
            chipAnnotationViewer: true,
            index,
            chip: chipName || 'Fiji',
            annotation: annotationId > 0 ? annotationId : 0,
        };
        if (write === 'push') history.pushState(state, '', this.targetUrl(state.chip, state.annotation));
        else history.replaceState(state, '', this.targetUrl(state.chip, state.annotation));
        this.historyIndex = index;
    }

    private currentTarget(): { chip: string; annotation: number } {
        return {
            chip: this.chip_current ? this.chip_current.name : (this.chip_name_toload || 'Fiji'),
            annotation: this.annotation_current && this.annotation_current.aid > 0 ? this.annotation_current.aid : 0,
        };
    }

    private syncChipSearchToCurrent(blurInput: boolean = false) {
        this.chipQuery = this.chip_current ? (this.chip_current.listname || this.chip_current.name) : '';
        this.chipFilter = this.chipQuery;
        this.chipPickerOpen = false;
        const input = this.querySelector('#chipSearch') as HTMLInputElement | null;
        if (input) {
            input.value = this.chipQuery;
            if (blurInput && document.activeElement === input) input.blur();
        }
    }

    private navigateFromUser(chipName: string, annotationId: number): boolean {
        if (!chipName) return false;
        const annotation = annotationId > 0 ? annotationId : 0;
        const current = this.currentTarget();
        if (current.chip === chipName && current.annotation === annotation) {
            this.syncChipSearchToCurrent(true);
            return true;
        }
        if (!this.canDiscardCurrent()) return false;
        this.navigateToTarget(chipName, annotation, 'push');
        return true;
    }

    private navigateToTarget(chipName: string, annotationId: number, write: HistoryWrite) {
        const chip = chipName || 'Fiji';
        const annotation = annotationId > 0 ? annotationId : 0;
        this.writeUrl(chip, annotation, write);
        this.chip_name_toload = chip;
        this.annotation_id_toload = annotation;

        if (this.chip_current && this.chip_current.name === chip) {
            this.syncChipSearchToCurrent(true);
            if (!this.chip_content_current) return;
            if (annotation === 0) {
                this.selectNoAnnotation();
                return;
            }
            const target = (this.annotationlist_array || []).find(item => item && item.aid === annotation);
            if (target) {
                this.selectedAnnotation(target);
            } else {
                this.selectedAnnotation(SelectElement.getDummyAnnotation());
                this.annotation_id_toload = annotation;
                this.refreshAnnotationList();
            }
            return;
        }

        const targetChip = (this.chiplist_array || []).find(item => item && item.name === chip);
        if (targetChip) this.selectedChip(targetChip);
        else this.refreshChipList();
    }

    private initializeHistory(chipName: string, annotationId: number) {
        const state = history.state;
        this.historyIndex = SelectElement.isViewerHistoryState(state) ? state.index : 0;
        history.replaceState({
            chipAnnotationViewer: true,
            index: this.historyIndex,
            chip: chipName,
            annotation: annotationId > 0 ? annotationId : 0,
        } as ViewerHistoryState, '', window.location.href);
        window.addEventListener('popstate', this.onPopState);
    }

    private readonly onPopState = (event: PopStateEvent) => {
        const state = event.state;
        if (this.restoringHistory) {
            this.restoringHistory = false;
            if (SelectElement.isViewerHistoryState(state)) this.historyIndex = state.index;
            return;
        }

        const url = new URL(window.location.href);
        const chip = getUrlParam(url, 'Fiji', 'chip', 'map');
        const annotation = parseInt(getUrlParam(url, '0', 'annotation'), 10) || 0;
        const nextIndex = SelectElement.isViewerHistoryState(state) ? state.index : this.historyIndex;
        const previousIndex = this.historyIndex;
        if (!this.canDiscardCurrent()) {
            const delta = previousIndex - nextIndex;
            if (delta) {
                this.restoringHistory = true;
                history.go(delta);
            }
            return;
        }

        this.historyIndex = nextIndex;
        this.navigateToTarget(chip, annotation, 'none');
    };

    protected firstUpdated(): void {
        let url_string = window.location.href;
        let url = new URL(url_string);
        const explicitChip = getUrlParam(url, '', 'chip', 'map');
        this.chip_name_toload = explicitChip || 'Fiji';
        this.annotation_id_toload = parseInt(getUrlParam(url, '0', 'annotation'), 10);
        const focusMode = url.searchParams.get('focus');
        if (focusMode === 'annotation' && this.annotation_id_toload > 0) {
            this.focusAnnotationId = this.annotation_id_toload;
        } else if ((focusMode === 'selection' && this.annotation_id_toload > 0) || focusMode === 'view') {
            const values = (url.searchParams.get('bounds') || '').split(',').map(Number);
            if (values.length === 4 && values.every(Number.isFinite) && values[2] >= values[0] && values[3] >= values[1]) {
                this.sharedFocusToLoad = {
                    bounds: new AABB(values[0], values[1], values[2], values[3]),
                    padding: focusMode === 'selection' ? 48 : 0,
                };
                this.sharedFocusChipName = this.chip_name_toload;
            }
        }
        if (url.searchParams.has('focus') || url.searchParams.has('bounds')) {
            url.searchParams.delete('focus');
            url.searchParams.delete('bounds');
            history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
        }
        this.initializeHistory(this.chip_name_toload, this.annotation_id_toload);

        //legacy urls use commentId (GitHub issue comment id); resolve it to an annotation id
        //before loading, then the normal selection flow rewrites the url to the new params
        const commentId = parseInt(url.searchParams.get('commentId') || '0', 10);
        if (!(this.annotation_id_toload > 0) && commentId > 0) {
            ClientApi.getAnnotationByCommentId(commentId).then(annotation => {
                if (annotation && annotation.aid > 0) {
                    this.annotation_id_toload = annotation.aid;
                    this.chip_name_toload = (Array.isArray(annotation.chips) && annotation.chips[0]) || this.chip_name_toload;
                    this.writeUrl(this.chip_name_toload, this.annotation_id_toload, 'replace');
                } else {
                    notifyToast('The linked annotation no longer exists', 'warning');
                    this.writeUrl(this.chip_name_toload, 0, 'replace');
                }
                this.refreshChipList();
            }).catch(error => {
                const missing = error instanceof Error && error.message.indexOf('400') >= 0;
                if (missing) {
                    notifyToast('The linked annotation no longer exists', 'warning');
                } else {
                    SelectElement.warnNetwork('Could not resolve the linked annotation', error);
                }
                this.annotation_id_toload = 0;
                this.writeUrl(this.chip_name_toload, 0, 'replace');
                this.refreshChipList();
            });
        } else if (!explicitChip && this.annotation_id_toload > 0) {
            ClientApi.getAnnotationDetail(this.annotation_id_toload).then(detail => {
                if (detail && detail.aid > 0 && Array.isArray(detail.chips) && detail.chips.length > 0) {
                    this.chip_name_toload = detail.chips[0];
                    if (this.sharedFocusToLoad) {
                        this.sharedFocusChipName = this.chip_name_toload;
                    }
                    this.writeUrl(this.chip_name_toload, this.annotation_id_toload, 'replace');
                } else {
                    notifyToast('The linked annotation no longer exists', 'warning');
                    this.annotation_id_toload = 0;
                    this.writeUrl(this.chip_name_toload, 0, 'replace');
                }
                this.refreshChipList();
            }).catch(error => {
                const missing = error instanceof HttpError && (error.status === 400 || error.status === 404);
                if (missing) {
                    notifyToast('The linked annotation no longer exists', 'warning');
                } else {
                    SelectElement.warnNetwork('Could not resolve the linked annotation', error);
                }
                this.annotation_id_toload = 0;
                this.writeUrl(this.chip_name_toload, 0, 'replace');
                this.refreshChipList();
            });
        } else {
            this.refreshChipList();
        }
        this.mountMobileUtilityPanel();
        commentsPanel.setCountRefreshHandler(target => this.refreshCommentsTarget(target));
        commentsPanel.setStateChangeHandler(() => this.requestUpdate());

        document.addEventListener('pointerdown', this.onDocumentPointerDown);

        window.addEventListener('chipannotation-annotation-created', (ev: Event) => {
            const custom = ev as CustomEvent<number>;
            if (!this.chip_content_current || !custom.detail) return;
            this.navigateFromUser(this.chip_content_current.name, custom.detail);
        });
        window.addEventListener('chipannotation-annotation-deleted', (ev: Event) => {
            const custom = ev as CustomEvent<number>;
            if (!this.chip_content_current || !custom.detail) return;
            this.annotation_id_toload = 0;
            this.writeUrl(this.chip_content_current.name, 0, 'replace');
            this.refreshAnnotationList();
        });
        window.addEventListener('chipannotation-annotation-updated', (ev: Event) => {
            const custom = ev as CustomEvent<number>;
            if (!this.chip_content_current || !custom.detail) return;
            this.requestUpdate();
            this.refreshAnnotationListInBackground(false);
        });
        window.addEventListener('chipannotation-annotation-missing', (ev: Event) => {
            const custom = ev as CustomEvent<number>;
            if (!this.chip_content_current || !custom.detail) return;
            if (!this.annotation_current || this.annotation_current.aid !== custom.detail) return;
            this.refreshAnnotationListInBackground(true);
        });
        window.addEventListener('chipannotation-open-recent-updates', this.onOpenRecentUpdatesEvent);
    }

    private readonly onOpenRecentUpdatesEvent = () => {
        this.openRecentUpdates();
    };

    private openChipInfoModal(chip: ChipContent) {
        const sourceText = chip.source || '';
        const widthMm = chip.widthMillimeter || 0;
        const heightMm = chip.heightMillimeter || 0;
        const hasDieSize = widthMm > 0 && heightMm > 0;
        const dieAreaMm2 = widthMm * heightMm;
        const specUrl = chip.specUrl || '';
        const authorName = chip.imageAuthorName || '';
        const authorUrl = chip.imageAuthorUrl || '';
        const hasAuthor = !!authorName;

        const fmt = (value: number) => {
            return Number.isFinite(value) ? value.toFixed(2).replace(/\.00$/, '') : '';
        };

        const rows: TemplateResult[] = [];
        const row = (keyText: string, value: TemplateResult | string, extraClass: string = "") => html`
            <div class="chipInfoRow ${extraClass}">
                <span class="chipInfoKey">${keyText}</span>
                <span class="chipInfoValue">${value}</span>
            </div>
        `;
        const link = (text: string, href: string) => html`
            <a class="chipInfoLink" href="${href}" title="${href}" target="_blank">${text}</a>
        `;

        rows.push(row("Name", chip.name || ""));
        rows.push(row("Type", `${chip.vendor || ''} / ${chip.type || ''} / ${chip.family || ''}`));
        rows.push(row("Size (px)", `${chip.width} x ${chip.height}`));
        if (hasDieSize) rows.push(row("Die Size", `${fmt(dieAreaMm2)} mm², ${fmt(widthMm)} mm x ${fmt(heightMm)} mm`));
        if (specUrl) rows.push(row("Spec", link(specUrl, specUrl)));
        if (hasAuthor || sourceText) {
            const attributionRows: TemplateResult[] = [];
            if (hasAuthor) attributionRows.push(row("Credit", authorUrl ? link(authorName, authorUrl) : authorName, "chipInfoCreditRow"));
            attributionRows.push(row("Source", sourceText ? link(sourceText, sourceText) : "", "chipInfoSourceRow"));
            rows.push(html`<div class="chipInfoAttributionGroup">${attributionRows}</div>`);
        } else {
            rows.push(row("Source", ""));
        }

        AppModal.open({
            title: "Chip Information",
            ariaLabel: "Chip Information",
            primaryText: "Close",
            showCancel: false,
            body: html`${rows}`,
            onSubmit: () => true,
        });
    }

    private openGlobalChipInfoModal() {
        const chip = this.chip_content_current;
        if (!chip) return;

        this.openChipInfoModal(chip);
    }


    //load chip list

    private refreshChipList() {
        SelectElement.fetchChipList().then(chips => {
            let { html, array, current } = SelectElement.showChipList(chips, this.chip_name_toload);
            if (!current) {
                const availableChips = chips || [];
                current = availableChips.find(chip => chip.name === 'Fiji') || availableChips[0] || null;
                if (current) {
                    this.chip_name_toload = current.name;
                    this.annotation_id_toload = 0;
                    this.writeUrl(current.name, 0, 'replace');
                    ({html, array} = SelectElement.showChipList(chips, current.name));
                }
            }
            this.chip_current = current;
            this.chiplist_html = html;
            this.chiplist_array = array;
            if (current) this.selectedChip(current);
        }).catch(error => {
            SelectElement.warnNetwork('Could not load chip list', error);
        });
    }
    private static fetchChipList(): Promise<Chip[]> {
        return new Promise<Chip[]>((resolve, reject) => {
            NetUtil.get('https://chip.rgbuv.xyz/list.json', text => {
                try {
                    let chips = JSON.parse(text) as Chip[];
                    resolve(chips);
                } catch (error) {
                    reject(error);
                }
            }, undefined, false, reject);
        });
    }
    private static showChipList(chips: Chip[], chip_current_name: string): { html: TemplateResult[], array: Chip[], current: Chip } {
        let name_chip: { [key: string]: Chip } = {};

        let selections: TemplateResult[] = [];
        let selection_chip: Chip[] = [];

        let sortChip: { [key: string]: Chip } = {};
        let sortKeys: string[] = [];

        if (chips && chips.length) {
            for (let chip of chips) {
                let id = `${chip.vendor} ${chip.type} ${chip.family} ${chip.name}`;
                sortKeys.push(id);
                sortChip[id] = chip;

                name_chip[chip.name] = chip;
            }
        }

        let current: Chip = null;
        sortKeys.sort();
        let last_VenderType = "";
        let last_Family = "";
        for (let key of sortKeys) {
            let chip = sortChip[key];
            let curr_VenderType = `${chip.vendor} ${chip.type}`;
            let curr_Family = `${chip.family}`;
            let name = chip.listname ? chip.listname : chip.name;

            if (last_VenderType !== curr_VenderType && curr_VenderType && curr_VenderType.length) {
                selections.push(html`<option>${curr_VenderType}</option>`);
                selection_chip.push(null);
            }
            if (last_Family !== curr_Family && curr_Family && curr_Family.length) {
                selections.push(html`<option>\xA0\xA0\xA0\xA0${curr_Family}</option>`);
                selection_chip.push(null);
            }
            if (chip_current_name && chip_current_name === chip.name) {
                current = chip;
                selections.push(html`<option selected>\xA0\xA0\xA0\xA0\xA0\xA0\xA0\xA0${name}</option>`);
            } else {
                selections.push(html`<option>\xA0\xA0\xA0\xA0\xA0\xA0\xA0\xA0${name}</option>`);
            }
            selection_chip.push(chip);

            last_VenderType = curr_VenderType;
            last_Family = curr_Family;
        }

        return { html: selections, array: selection_chip, current: current };
    }

    //select chip

    private uiSelectedChip(index: number) {
        let chip = this.chiplist_array[index];
        if (!chip || !this.navigateFromUser(chip.name, 0)) this.restoreChipSelect();
    }
    private selectedChip(chip: Chip) {
        const selectionVersion = ++this.chipSelectionVersion;
        if (this.sharedFocusToLoad && chip && chip.name !== this.sharedFocusChipName) {
            this.sharedFocusToLoad = null;
            this.sharedFocusChipName = '';
        }
        this.chip_name_toload = chip ? chip.name : '';
        this.chip_current = chip;
        this.chip_content_current = null;
        this.chipQuery = chip ? (chip.listname || chip.name) : '';
        this.chipFilter = this.chipQuery;
        this.chipPickerOpen = false;
        this.chipCommentCount = null;
        this.annotationCommentCount = null;
        commentsPanel.followChip(chip ? chip.name : '', 0);
        if (this.onSelectChip) this.onSelectChip(chip);
        this.annotationlist_array = [];
        this.annotationListLoaded = false;
        this.annotationPickerOpen = false;
        this.annotationListLoading = !!chip;
        this.annotationBadges = {};
        this.seenAnnotationUpdateTimes.clear();
        this.annotationListInFlight = null;
        this.annotationListRequestVersion++;
        this.annotation_current = null;
        this.annotationCommentTargetId = 0;

        if (chip) {
            this.loadChipCommentCount(chip.name, selectionVersion);
            //fire both requests up front so they run in parallel; the list is applied only after the chip content
            const annotationsPromise = ClientApi.listAnnotationByChip(chip.name);
            annotationsPromise.catch(() => {}); //rejection is handled in applyAnnotationList
            SelectElement.fetchChipDetail(chip).then(chipDetail => {
                if (selectionVersion !== this.chipSelectionVersion) return;
                this.chip_content_current = chipDetail;
                const sharedFocus = chip.name === this.sharedFocusChipName ? this.sharedFocusToLoad : null;
                if (sharedFocus) {
                    this.sharedFocusToLoad = null;
                    this.sharedFocusChipName = '';
                }
                if (this.onSelectChipContent) this.onSelectChipContent(chipDetail, sharedFocus);
                let save = this.annotation_id_toload;
                this.selectedAnnotation(SelectElement.getDummyAnnotation());
                this.annotation_id_toload = save;
                this.applyAnnotationList(chipDetail, annotationsPromise);
            }).catch(error => {
                SelectElement.warnNetwork(`Could not load chip data for ${chip.name}`, error);
            });
        }
    }

    public findChipByName(name: string): Chip | null {
        if (!name || !Array.isArray(this.chiplist_array)) return null;
        return this.chiplist_array.find(item => !!item && item.name === name) || null;
    }

    public getCachedChipContent(name: string): ChipContent | null {
        if (!name) return null;
        if (this.chip_content_current && this.chip_content_current.name === name) {
            return this.chip_content_current;
        }
        return SelectElement.resolvedChipContentCache.get(name) || null;
    }

    public fetchChipContentByName(name: string): Promise<ChipContent | null> {
        const cached = this.getCachedChipContent(name);
        if (cached) return Promise.resolve(cached);
        const chip = this.findChipByName(name);
        if (!chip) return Promise.resolve(null);
        return SelectElement.fetchChipDetail(chip);
    }

    public openChipBrowser(options?: {
        title?: string;
        subtitle?: string;
        onSelect?: (chip: Chip) => void;
    }): void {
        this.chipPickerOpen = false;
        this.annotationPickerOpen = false;
        this.advancedName = '';
        this.advancedVendor = '';
        this.advancedType = '';
        this.advancedFamily = '';
        this.advancedBrowserTitle = options?.title || 'Open Chip';
        this.advancedBrowserSubtitle = options?.subtitle || 'Filter the complete chip catalog, then click a row to open it.';
        this.advancedBrowserOnSelect = options?.onSelect || null;
        const activeChipName = this.canvas?.getActiveNode()?.chip?.name;
        const currentChip = (activeChipName ? this.findChipByName(activeChipName) : null) || this.chip_current || null;
        this.advancedCurrentChip = currentChip;
        this.advancedSelectedChip = currentChip;
        this.advancedBrowserOpen = true;
    }

    private openAdvancedBrowser() {
        this.openChipBrowser();
    }

    private closeAdvancedBrowser() {
        this.advancedBrowserOpen = false;
        this.advancedBrowserOnSelect = null;
        this.advancedCurrentChip = null;
    }

    private confirmAdvancedChip() {
        if (!this.advancedSelectedChip) return;
        const picked = this.advancedSelectedChip;
        const onSelect = this.advancedBrowserOnSelect;
        if (onSelect) {
            this.closeAdvancedBrowser();
            onSelect(picked);
            return;
        }
        if (this.navigateFromUser(picked.name, 0)) {
            this.closeAdvancedBrowser();
        }
    }

    private toggleAdvancedSort(sort: 'name' | 'classification') {
        if (this.advancedSort === sort) {
            this.advancedSortDirection = this.advancedSortDirection === 'asc' ? 'desc' : 'asc';
        } else {
            this.advancedSort = sort;
            this.advancedSortDirection = 'asc';
        }
        this.advancedSelectedChip = null;
    }

    private advancedClassification(chip: Chip): string {
        return [chip.vendor, chip.type, chip.family].filter(Boolean).join(' / ');
    }

    private setAdvancedFacet(key: 'vendor' | 'type' | 'family', value: string) {
        const property = `advanced${key.charAt(0).toUpperCase()}${key.slice(1)}` as 'advancedVendor' | 'advancedType' | 'advancedFamily';
        this[property] = value;
        const chips = (this.chiplist_array || []).filter((item): item is Chip => !!item);
        const name = this.advancedName.trim().toLowerCase();
        const otherKeys = (['vendor', 'type', 'family'] as const).filter(item => item !== key);

        for (const otherKey of otherKeys) {
            const otherProperty = `advanced${otherKey.charAt(0).toUpperCase()}${otherKey.slice(1)}` as 'advancedVendor' | 'advancedType' | 'advancedFamily';
            const selected = this[otherProperty];
            if (!selected) continue;
            const compatible = chips.some(chip => {
                const displayName = `${chip.name} ${chip.listname || ''}`.toLowerCase();
                return (!name || displayName.includes(name)) && (!value || chip[key] === value) && chip[otherKey] === selected;
            });
            if (!compatible) this[otherProperty] = '';
        }
        this.advancedSelectedChip = null;
    }

    protected updated(changedProperties: Map<PropertyKey, unknown>): void {
        const root = document.getElementById('advancedChipModalRoot');
        if (root) renderTemplate(this.renderAdvancedBrowser(), root);
        if (this.advancedBrowserOpen && changedProperties.has('advancedBrowserOpen')) {
            this.scrollAdvancedCurrentItemIntoView();
        }
        if (changedProperties.has('annotation_current') || changedProperties.has('editMode')) {
            this.editingTitle = false;
        }
        if (this.chipPickerOpen && !this.chipFilter.trim()
            && (changedProperties.has('chipPickerOpen') || changedProperties.has('chipFilter'))) {
            this.scrollCurrentQuickItemIntoView('.chip-picker .chip-quick-list');
        }
        if (this.annotationPickerOpen && changedProperties.has('annotationPickerOpen')) {
            this.scrollCurrentQuickItemIntoView('.annotation-picker .annotation-quick-list');
        }
    }

    private readonly onDocumentPointerDown = (ev: Event) => {
        if (!this.annotationPickerOpen) return;
        const target = ev.target as Node | null;
        const picker = this.querySelector('.annotation-picker');
        if (picker && target && picker.contains(target)) return;
        this.annotationPickerOpen = false;
    };

    disconnectedCallback(): void {
        window.removeEventListener('popstate', this.onPopState);
        window.removeEventListener('chipannotation-open-recent-updates', this.onOpenRecentUpdatesEvent);
        document.removeEventListener('pointerdown', this.onDocumentPointerDown);
        this.cancelPendingCommentOpen();
        commentsPanel.setCountRefreshHandler(null);
        commentsPanel.setStateChangeHandler(null);
        commentsPanel.clearTarget();
        const root = document.getElementById('advancedChipModalRoot');
        if (root) renderTemplate(html``, root);
        if (this.mobileUtilityPanel) {
            renderTemplate(html``, this.mobileUtilityPanel);
            this.mobileUtilityPanel.remove();
            this.mobileUtilityPanel = null;
        }
        super.disconnectedCallback();
    }
    private refreshAnnotationList() {
        if (!this.chip_content_current) return;
        this.applyAnnotationList(this.chip_content_current, ClientApi.listAnnotationByChip(this.chip_content_current.name));
    }

    private cacheAnnotationContents(annotations: Annotation[], reset: boolean) {
        if (reset) this.annotationContentCache.clear();
        const chipScale = this.chip_content_current ? computeChipScale(this.chip_content_current) : undefined;
        const chipName = this.chip_content_current ? this.chip_content_current.name : undefined;
        for (let annotation of annotations || []) {
            if (!annotation.title) {
                annotation.title = 'untitled';
            }
            if (!annotation.content) continue;
            try {
                this.annotationContentCache.set(annotation.aid, upgradeAnnotationData(annotation.content, { chipScale, chipName }));
            } catch (error) {
                console.warn('Could not parse annotation content', annotation.aid, error);
            }
        }
    }

    private applyAnnotationList(chipContent: ChipContent, annotationsPromise: Promise<Annotation[]>) {
        const requestVersion = ++this.annotationListRequestVersion;
        this.annotationListLoading = true;
        const finish = () => {
            if (requestVersion === this.annotationListRequestVersion) {
                this.annotationListLoading = false;
            }
        };
        annotationsPromise.then(annotations => {
            if (this.chip_content_current !== chipContent || requestVersion !== this.annotationListRequestVersion) {
                finish();
                return;
            }
            const list = annotations || [];
            this.cacheAnnotationContents(list, true);
            this.seenAnnotationUpdateTimes.clear();
            for (const item of list) {
                this.seenAnnotationUpdateTimes.set(item.aid, item.updateTime || 0);
            }
            this.annotationBadges = {};
            this.annotationlist_array = list;
            this.annotationListLoaded = true;
            const requestedAnnotationId = this.annotation_id_toload;
            const current = list.find(item => item.aid === requestedAnnotationId) || null;
            this.annotation_current = current;

            if (current) {
                this.selectedAnnotation(current);
            } else {
                this.focusAnnotationId = 0;
                this.selectedAnnotation(SelectElement.getDummyAnnotation());
                if (requestedAnnotationId > 0) {
                    notifyToast('The linked annotation no longer exists', 'warning');
                    this.writeUrl(chipContent.name, 0, 'replace');
                }
            }
            finish();
        }).catch(error => {
            if (this.chip_content_current === chipContent && requestVersion === this.annotationListRequestVersion) {
                SelectElement.warnNetwork('Could not load annotations from the server', error);
            }
            finish();
        });
    }

    private refreshAnnotationListInBackground(fromMissingSave: boolean = false) {
        const chipContent = this.chip_content_current;
        if (!chipContent) return;
        if (this.annotationListInFlight && !fromMissingSave) return;
        const requestVersion = ++this.annotationListRequestVersion;
        this.annotationListLoading = true;
        const finish = () => {
            if (requestVersion === this.annotationListRequestVersion) {
                this.annotationListLoading = false;
                this.annotationListInFlight = null;
            }
        };
        const promise = ClientApi.listAnnotationByChip(chipContent.name).then(annotations => {
            if (this.chip_content_current !== chipContent || requestVersion !== this.annotationListRequestVersion) {
                finish();
                return;
            }
            const list = annotations || [];
            this.cacheAnnotationContents(list, true);

            const currentAid = this.annotation_current && this.annotation_current.aid > 0
                ? this.annotation_current.aid
                : 0;
            const currentUpdateTime = currentAid > 0 ? (this.annotation_current.updateTime || 0) : 0;
            const nextBadges: { [aid: number]: 'new' | 'updated' } = {};
            if (this.annotationListLoaded) {
                for (const item of list) {
                    const remoteUpdateTime = item.updateTime || 0;
                    if (currentAid > 0 && item.aid === currentAid) {
                        if (remoteUpdateTime > currentUpdateTime) {
                            nextBadges[item.aid] = 'updated';
                        }
                    } else if (!this.seenAnnotationUpdateTimes.has(item.aid)) {
                        nextBadges[item.aid] = 'new';
                    } else if (remoteUpdateTime > (this.seenAnnotationUpdateTimes.get(item.aid) || 0)) {
                        nextBadges[item.aid] = 'updated';
                    }
                }
            }
            this.seenAnnotationUpdateTimes.clear();
            for (const item of list) {
                this.seenAnnotationUpdateTimes.set(item.aid, item.updateTime || 0);
            }
            this.annotationlist_array = list;
            this.annotationListLoaded = true;
            this.annotationBadges = nextBadges;

            if (currentAid > 0 && !list.some(item => item.aid === currentAid)) {
                this.handleCurrentAnnotationDeleted(chipContent.name);
            } else if (fromMissingSave) {
                notifyToast('Save failed', 'warning');
            }
            finish();
        }).catch(error => {
            if (this.chip_content_current === chipContent && requestVersion === this.annotationListRequestVersion) {
                SelectElement.warnNetwork('Could not refresh annotations from the server', error);
            }
            finish();
        });
        this.annotationListInFlight = promise;
    }

    private handleCurrentAnnotationDeleted(chipName: string) {
        this.annotationSelectionVersion++;
        this.annotation_id_toload = 0;
        this.annotation_current = SelectElement.getDummyAnnotation();
        this.annotationCommentTargetId = 0;
        this.annotationCommentCount = null;
        commentsPanel.followChip(chipName, 0);
        this.writeUrl(chipName, 0, 'replace');
        if (this.onDetachDeletedAnnotation) this.onDetachDeletedAnnotation();
        notifyToast('Current annotation was deleted on the server', 'warning');
    }

    //select annotation

    private toggleAnnotationPicker() {
        if (!this.chip_content_current) return;
        const nextOpen = !this.annotationPickerOpen;
        this.annotationPickerOpen = nextOpen;
        if (nextOpen) {
            this.chipPickerOpen = false;
            this.refreshAnnotationListInBackground(false);
        }
    }

    private selectAnnotationFromPicker(annotation: Annotation) {
        this.annotationPickerOpen = false;
        if (this.annotationBadges[annotation.aid]) {
            const nextBadges = { ...this.annotationBadges };
            delete nextBadges[annotation.aid];
            this.annotationBadges = nextBadges;
        }
        if (this.annotation_current && this.annotation_current.aid === annotation.aid) {
            if (!this.canDiscardCurrent()) return;
            this.selectedAnnotation(annotation);
            return;
        }
        this.navigateFromUser(this.chip_current?.name, annotation.aid);
    }

    private clearAnnotationSelection() {
        this.annotationPickerOpen = false;
        if (!this.annotation_current || this.annotation_current.aid <= 0) return;
        if (!this.navigateFromUser(this.chip_current?.name, 0)) return;
    }

    private selectNoAnnotation() {
        this.selectedAnnotation(SelectElement.getDummyAnnotation());
    }

    private requestNewAnnotation() {
        if (!this.chip_content_current) return;
        if (!this.canCreateAnnotation) {
            notifyToast('Please log in to create a new annotation', 'warning');
            return;
        }
        this.openCreateAnnotationModal();
    }

    private startRename() {
        if (this.editMode !== 'update' || !this.annotation_current || this.annotation_current.aid <= 0) return;
        this.annotationPickerOpen = false;
        const current = this.titleValue !== undefined && this.titleValue !== null
            ? this.titleValue
            : (this.annotation_current.title || '');
        this.titleBeforeRename = current;
        this.editingTitle = true;
        this.updateComplete.then(() => {
            const input = this.querySelector('#annotationSelect') as HTMLInputElement;
            if (input) {
                input.value = current;
                input.focus();
                input.select();
            }
        });
    }

    private commitRename() {
        if (!this.editingTitle) return;
        const input = this.querySelector('#annotationSelect') as HTMLInputElement;
        if (input) {
            const trimmed = input.value.trim();
            if (!trimmed) {
                this.editingTitle = false;
                this.titleValue = this.titleBeforeRename;
                if (this.onAnnotationChanged) {
                    this.onAnnotationChanged(this.titleBeforeRename);
                }
                notifyToast('Title cannot be empty', 'warning');
                return;
            }
            this.titleValue = trimmed;
            if (this.onAnnotationChanged) {
                this.onAnnotationChanged(trimmed);
            }
        }
        this.editingTitle = false;
    }

    private cancelRename() {
        if (!this.editingTitle) return;
        this.editingTitle = false;
        this.titleValue = this.titleBeforeRename;
        if (this.onAnnotationChanged) {
            this.onAnnotationChanged(this.titleBeforeRename);
        }
    }

    private onTitleInput(event: Event) {
        const value = (event.target as HTMLInputElement).value;
        this.titleValue = value;
        if (this.onAnnotationChanged) this.onAnnotationChanged(value);
    }

    private onTitleKeyDown(event: KeyboardEvent) {
        if (event.key === 'Enter') {
            event.preventDefault();
            this.commitRename();
        } else if (event.key === 'Escape') {
            event.preventDefault();
            this.cancelRename();
        }
        if (!(event.ctrlKey || event.metaKey)) {
            event.stopPropagation();
        }
    }

    private getResolvedTitle(): string {
        if (this.editingTitle) {
            const inputTitle = this.querySelector('#annotationSelect') as HTMLInputElement;
            if (inputTitle) return inputTitle.value;
        }
        if (this.titleValue !== undefined && this.titleValue !== null) return this.titleValue;
        return this.annotation_current ? (this.annotation_current.title || '') : '';
    }

    private getData(nextTitle?: string): AnnotationData {
        const data = this.canvas.save();
        if (nextTitle !== undefined) {
            this.annotation_current.title = nextTitle;
        } else {
            const resolved = this.getResolvedTitle().trim();
            if (resolved) this.annotation_current.title = resolved;
        }
        return data;
    }

    private uploadAnnotation() {
        if (!this.chip_content_current || !this.annotation_current || !this.canvas) return;
        if (!this.userId || this.editMode !== 'update' || this.annotation_current.aid <= 0) return;

        const nextTitle = this.getResolvedTitle().trim();
        if (!nextTitle) {
            notifyToast('Title cannot be empty', 'warning');
            return;
        }
        if (this.editingTitle) {
            this.editingTitle = false;
            this.titleValue = nextTitle;
            if (this.onAnnotationChanged) this.onAnnotationChanged(nextTitle);
        }

        const data = this.getData(nextTitle);
        const aid = this.annotation_current.aid;
        notifyToast('Saving...', 'saving');
        ClientApi.updateAnnotation(aid, this.annotation_current.title, data).then(r => {
            Object.assign(this.annotation_current, r);
            notifyToast('Saved');
            if (this.onAnnotationSaved) this.onAnnotationSaved();
            window.dispatchEvent(new CustomEvent<number>('chipannotation-annotation-updated', { detail: r.aid }));
        }).catch(e => {
            console.log('updateAnnotation error:', e);
            if (e instanceof HttpError && e.status === 404 && aid > 0) {
                window.dispatchEvent(new CustomEvent('chipannotation-annotation-missing', { detail: aid }));
                return;
            }
            if (e instanceof HttpError && e.status === 426) {
                notifyToast('Viewer version outdated — please refresh the page', 'warning');
                return;
            }
            notifyToast('Save failed', 'warning');
        });
    }

    private openCreateAnnotationModal() {
        if (!this.canCreateAnnotation || !this.chip_content_current) return;
        if (!this.creatingFromScratch && !this.canDiscardCurrent()) return;

        this.createdAnnotationIdToSelect = 0;
        this.annotationDataToCreate = this.getCreateAnnotationData
            ? this.getCreateAnnotationData()
            : AnnotationData.dummy();
        const temporaryItemCount = (this.annotationDataToCreate.polylines || []).length
            + (this.annotationDataToCreate.texts || []).length;
        AppModal.open({
            title: 'New Annotation',
            ariaLabel: 'New Annotation',
            body: temporaryItemCount > 0 ? html`
                <div class="createAnnotationDraftNotice">
                    ${temporaryItemCount} temporary item${temporaryItemCount === 1 ? '' : 's'} will be included.
                </div>` : html``,
            input: {
                label: 'Title',
                required: true,
            },
            primaryText: 'Create',
            onSubmit: context => this.confirmCreateAnnotation(context),
            onInputChange: (_value, context) => {
                if (!this.createdAnnotationIdToSelect) return;
                this.createdAnnotationIdToSelect = 0;
                context.setPrimaryText('Create');
            },
            onCancel: () => {
                this.createdAnnotationIdToSelect = 0;
                this.annotationDataToCreate = null;
            },
        });
    }

    private async confirmCreateAnnotation(context: AppModalContext): Promise<boolean> {
        if (!this.canCreateAnnotation || !this.chip_content_current) return false;

        const title = context.inputValue;
        if (!title) {
            context.setStatus('Enter a title before creating.');
            context.input?.focus({ preventScroll: true });
            return false;
        }

        context.setPrimaryDisabled(true);
        context.setStatus('Creating...', 'saving');

        try {
            let createdAid = this.createdAnnotationIdToSelect;
            if (!createdAid) {
                const data = this.annotationDataToCreate || AnnotationData.dummy();
                if ((!data.chips || data.chips.length === 0) && this.chip_content_current) {
                    const chipScale = computeChipScale(this.chip_content_current);
                    data.chips = [{
                        chip: this.chip_content_current.name,
                        x: 0,
                        y: 0,
                        rotation: 0,
                        w: chipScale.widthMm,
                        h: chipScale.heightMm,
                    }];
                }
                const created = await ClientApi.createAnnotation(title, data);
                createdAid = created.aid;
                this.createdAnnotationIdToSelect = createdAid;
                context.setPrimaryText('Retry');
            }

            const annotations = await ClientApi.listAnnotationByChip(this.chip_content_current.name);
            const listed = annotations && annotations.find(annotation => annotation.aid === createdAid);
            if (!listed) throw new Error('Created annotation was not returned by the annotation list');

            notifyToast('Created');
            if (this.onAnnotationCreated) {
                const data = this.annotationDataToCreate || AnnotationData.dummy();
                this.onAnnotationCreated(listed, data);
            }
            window.dispatchEvent(new CustomEvent<number>('chipannotation-annotation-created', { detail: createdAid }));
            this.annotationDataToCreate = null;
            return true;
        } catch (e) {
            console.log('createAnnotation error:', e);
            const outdated = e instanceof HttpError && e.status === 426;
            context.setStatus(
                outdated
                    ? 'Viewer version outdated — please refresh the page.'
                    : this.createdAnnotationIdToSelect
                    ? 'Created, but list reload failed. Retry to select it.'
                    : 'Create failed. Check login or network, then retry.'
            );
            notifyToast(outdated ? 'Viewer version outdated — please refresh' : 'Create failed', 'warning');
            context.setPrimaryDisabled(false);
            return false;
        }
    }

    private openDeleteAnnotationModal() {
        if (!this.annotation_current || this.annotation_current.aid <= 0 || this.annotation_current.userId !== this.userId) return;

        const title = this.annotation_current.title || 'untitled';
        AppModal.open({
            title: 'Delete Annotation',
            ariaLabel: 'Delete Annotation',
            input: {
                label: 'Type DELETE to confirm:',
                required: true,
                confirmText: 'DELETE',
            },
            primaryText: 'Delete Permanently',
            primaryClassName: 'deleteAnnotationSubmit',
            body: html`
                <p class="deleteAnnotationWarning">Warning: this permanently deletes the annotation.</p>
                <p class="deleteAnnotationWarning">This action cannot be undone. The annotation data cannot be recovered from this viewer.</p>
                <p class="deleteAnnotationTarget">Annotation: <strong>${title}</strong></p>
            `,
            onSubmit: context => this.confirmDeleteAnnotation(context),
        });
    }

    private async confirmDeleteAnnotation(context: AppModalContext): Promise<boolean> {
        if (!this.annotation_current || this.annotation_current.aid <= 0 || this.annotation_current.userId !== this.userId) return false;
        if (!context.input || context.input.value !== 'DELETE') return false;

        const aid = this.annotation_current.aid;
        context.setPrimaryDisabled(true);
        context.setStatus('Deleting...', 'saving');
        try {
            const deleted = await ClientApi.deleteAnnotation(aid);
            if (!deleted) throw new Error('Delete annotation rejected');
            notifyToast('Deleted', 'warning');
            window.dispatchEvent(new CustomEvent<number>('chipannotation-annotation-deleted', { detail: aid }));
            return true;
        } catch (e) {
            console.log('deleteAnnotation error:', e);
            context.setStatus('Delete failed. Check login or network, then retry.');
            notifyToast('Delete failed', 'warning');
            context.setPrimaryDisabled(false);
            return false;
        }
    }
    private selectedAnnotation(annotation: Annotation) {
        const selectionVersion = ++this.annotationSelectionVersion;
        this.annotation_id_toload = annotation ? annotation.aid : 0;
        this.annotation_current = annotation;
        this.annotationCommentTargetId = annotation && annotation.aid > 0 ? annotation.aid : 0;
        this.annotationCommentCount = null;
        commentsPanel.followAnnotation(this.chip_current ? this.chip_current.name : '', annotation ? annotation.aid : 0, 0, annotation ? annotation.title : '');
        if (annotation.aid > 0) {
            const cachedData = this.annotationContentCache.get(annotation.aid);
            let data = cachedData || AnnotationData.dummy();
            const focus = !!cachedData && this.focusAnnotationId === annotation.aid;
            if (focus) this.focusAnnotationId = 0;
            if (this.onSelectAnnotation) this.onSelectAnnotation(annotation, data, focus);
            this.loadAnnotationCommentCount(annotation, selectionVersion);
            this.revalidateAnnotationContent(annotation, selectionVersion);
        } else {
            if (this.onSelectAnnotation) this.onSelectAnnotation(annotation, AnnotationData.dummy(), false);
        }
    }

    //fetch the latest content in the background: apply it only when it differs and there are no unsaved local changes
    private revalidateAnnotationContent(annotation: Annotation, selectionVersion: number) {
        ClientApi.getAnnotationContent(annotation.aid).then(content => {
            if (selectionVersion !== this.annotationSelectionVersion) return;
            if (this.annotation_current !== annotation) return; //chip or annotation switched while loading
            if (!content || !content.content) return;
            if (annotation.content && JSON.stringify(content.content) === JSON.stringify(annotation.content)) return;
            if (this.isCurrentAnnotationDirty && this.isCurrentAnnotationDirty()) return;
            let data: AnnotationData;
            try {
                const chipScale = this.chip_content_current ? computeChipScale(this.chip_content_current) : undefined;
                const chipName = this.chip_content_current ? this.chip_content_current.name : undefined;
                data = upgradeAnnotationData(content.content, { chipScale, chipName });
            } catch (error) {
                console.warn('Could not parse annotation content', annotation.aid, error);
                return;
            }
            annotation.content = content.content;
            annotation.version = content.version;
            this.annotationContentCache.set(annotation.aid, data);
            const focus = this.focusAnnotationId === annotation.aid;
            if (focus) this.focusAnnotationId = 0;
            if (this.onSelectAnnotation) this.onSelectAnnotation(annotation, data, focus);
        }).catch(error => {
            console.warn('Could not revalidate annotation content', annotation.aid, error);
        });
    }

    public static fetchChipDetail(chip: Chip): Promise<ChipContent> {
        const cacheKey = chip.url || chip.name;
        const existing = cacheKey ? SelectElement.chipDetailCache.get(cacheKey) : undefined;
        if (existing) return existing;
        const request = new Promise<ChipContent>((resolve, reject) => {
            NetUtil.get(chip.url + '/content.json', json => {
                try {
                    let chipContent: ChipContent = JSON.parse(json) as ChipContent;
                    chipContent.baseUrl = chip.url;
                    if (!chipContent.vendor) chipContent.vendor = chip.vendor;
                    if (!chipContent.type) chipContent.type = chip.type;
                    if (!chipContent.family) chipContent.family = chip.family;
                    if (chip.name) SelectElement.resolvedChipContentCache.set(chip.name, chipContent);
                    if (chipContent.name) SelectElement.resolvedChipContentCache.set(chipContent.name, chipContent);
                    resolve(chipContent);
                } catch (error) {
                    if (cacheKey) SelectElement.chipDetailCache.delete(cacheKey);
                    reject(error);
                }
            }, undefined, false, error => {
                if (cacheKey) SelectElement.chipDetailCache.delete(cacheKey);
                reject(error);
            });
        });
        if (cacheKey) SelectElement.chipDetailCache.set(cacheKey, request);
        return request;
    }

    private static warnNetwork(message: string, error: unknown) {
        console.warn(message, error);
        notifyToast(message, 'warning');
    }

    private canDiscardCurrent(): boolean {
        return !this.canDiscardCurrentAnnotation || this.canDiscardCurrentAnnotation();
    }

    private openRecentUpdates() {
        const handle = AppModal.open({
            title: 'Recent updates',
            ariaLabel: 'Recent updates',
            primaryText: 'Close',
            showCancel: false,
            initialStatus: 'Refreshing...',
            initialStatusKind: 'saving',
            statusPlacement: 'header',
            footerExtra: () => this.renderRecentUpdatesFilters(),
            body: this.renderRecentUpdatesState(this.recentUpdatesCache),
            onSubmit: () => true,
        });
        this.recentUpdatesHandle = handle;
        ClientApi.listRecentUpdates().then(events => {
            this.recentUpdatesCache = events || [];
            handle.setStatus('');
            handle.setBody(this.renderRecentUpdatesState(this.recentUpdatesCache));
        }).catch(error => {
            console.warn('Could not load recent updates', error);
            handle.setStatus('Could not refresh recent updates.', 'error');
            handle.setBody(this.renderRecentUpdatesState(this.recentUpdatesCache, true));
        });
    }

    private renderRecentUpdatesFilters(): TemplateResult {
        const filters: { kind: RecentUpdateFilterKind, label: string, title: string, modifier: string }[] = [
            {kind: 'chip', label: 'Chip', title: 'Show new chips', modifier: 'Chip'},
            {kind: 'annotation-create', label: 'Annotation', title: 'Show new annotations', modifier: 'AnnotationCreate'},
            {kind: 'annotation-update', label: 'Updated', title: 'Show updated annotations', modifier: 'AnnotationUpdate'},
            {kind: 'comment', label: 'Comment', title: 'Show comments', modifier: 'Comment'},
        ];
        return html`
            <div class="recentUpdatesFilters" role="group" aria-label="Filter recent updates">
                ${filters.map(({kind, label, title, modifier}) => {
                    const on = this.recentUpdatesFilter[kind];
                    return html`
                        <button
                            class="recentUpdatesFilter recentUpdatesFilter${modifier} ${on ? 'recentUpdatesFilterOn' : ''}"
                            type="button"
                            role="checkbox"
                            aria-checked=${on ? 'true' : 'false'}
                            title="${title}"
                            @click=${() => this.toggleRecentUpdatesFilter(kind)}>
                            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                                <rect x="3" y="3" width="18" height="18" rx="4.5" fill="none" stroke="currentColor" stroke-width="2"></rect>
                                <path class="recentUpdatesFilterCheck" d="M8 12.4l2.7 2.7 5.3-5.6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"></path>
                            </svg>
                            <span>${label}</span>
                        </button>`;
                })}
            </div>`;
    }

    private toggleRecentUpdatesFilter(kind: RecentUpdateFilterKind) {
        this.recentUpdatesFilter[kind] = !this.recentUpdatesFilter[kind];
        if (this.recentUpdatesHandle) {
            this.recentUpdatesHandle.setBody(this.renderRecentUpdatesState(this.recentUpdatesCache));
        }
    }

    private recentUpdateMatchesFilter(event: RecentUpdateEvent): boolean {
        return this.recentUpdatesFilter[event.kind] !== false;
    }

    private renderRecentUpdatesState(events: RecentUpdateEvent[], refreshFailed: boolean = false): TemplateResult {
        return html`
            ${events
                ? this.renderRecentUpdates(events)
                : html`<div class="recentUpdatesEmpty">${refreshFailed ? 'No cached updates available.' : 'Loading recent updates...'}</div>`}
        `;
    }

    private mountMobileUtilityPanel() {
        if (this.mobileUtilityPanel) return;
        const panel = document.createElement('div');
        panel.className = 'mobileUtilityPanel';
        panel.setAttribute('role', 'toolbar');
        panel.setAttribute('aria-label', 'Quick actions');
        renderTemplate(html`
            <button type="button" class="mobileUtilityButton mobileUtilityRecent" title="Recent updates" aria-label="Recent updates"
                @click=${() => this.openRecentUpdates()}>${recentUpdatesIcon}</button>
            <button type="button" class="mobileUtilityButton mobileUtilityShare" title="Share" aria-label="Share current view"
                @click=${() => window.dispatchEvent(new CustomEvent('chipannotation-open-share'))}>${shareIcon}</button>
        `, panel);
        (document.getElementById('container') || document.body).appendChild(panel);
        this.mobileUtilityPanel = panel;
    }

    private renderRecentUpdates(events: RecentUpdateEvent[]): TemplateResult {
        if (!events || events.length === 0) return html`<div class="recentUpdatesEmpty">No recent updates.</div>`;
        const visible = events.filter(event => this.recentUpdateMatchesFilter(event));
        if (visible.length === 0) return html`<div class="recentUpdatesEmpty">No updates match these filters.</div>`;
        const days: { day: string, events: RecentUpdateEvent[] }[] = [];
        for (const event of visible) {
            const day = localDayKey(event.time);
            const last = days[days.length - 1];
            if (last && last.day === day) last.events.push(event);
            else days.push({day, events: [event]});
        }
        const chipDisplayMap = new Map<string, string>();
        for (const item of this.chiplist_array || []) {
            if (item && item.name) {
                chipDisplayMap.set(item.name, item.listname || item.name);
            }
        }
        return html`<div class="recentUpdatesList">${days.map(day => html`
            <div class="recentUpdatesDay">${day.day}</div>
            ${day.events.map(event => this.renderRecentUpdateRow(event, chipDisplayMap))}
        `)}</div>`;
    }

    private renderRecentUpdateRow(event: RecentUpdateEvent, chipDisplayMap: Map<string, string>): TemplateResult {
        const row = formatRecentUpdateRow(event, name => chipDisplayMap.get(name));
        const time = new Date(event.time).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'});
        return html`
            <a class="recentUpdatesRow" href="${row.href}" title="${row.title}" @click=${(ev: MouseEvent) => this.onRecentUpdateClick(ev, event)}>
                <span class="recentUpdatesBadge recentUpdatesBadge-${row.badgeClass}">${row.badge}</span>
                <span class="recentUpdatesText">${row.text}</span>
                <span class="recentUpdatesTime">${time}</span>
            </a>`;
    }

    private onRecentUpdateClick(ev: MouseEvent, event: RecentUpdateEvent) {
        if (ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
        ev.preventDefault();
        AppModal.close();
        const aid = event.kind === 'chip' ? 0 : (event.aid || 0);
        const chips = resolveRecentUpdateChips(event);
        const primaryChip = chips[0] || '';
        const hasLoadedChipList = (this.chiplist_array || []).some(item => !!item);
        const hasUsableChip = !!primaryChip
            && (!hasLoadedChipList || (this.chiplist_array || []).some(item => !!item && item.name === primaryChip));
        if (aid > 0 && !hasUsableChip) {
            this.openAnnotationByIdFromRecent(aid, event.kind === 'comment' ? (event.title || '') : undefined);
            return;
        }
        this.recentResolveVersion++;
        if (event.kind === 'comment' && this.navigateFromUser(primaryChip, aid)) {
            this.openCommentsWhenReady(primaryChip, aid, event.title);
            return;
        }
        this.cancelPendingCommentOpen();
        this.openFromRecent(primaryChip, aid);
    }

    private openAnnotationByIdFromRecent(aid: number, commentTitle?: string) {
        if (!this.canDiscardCurrent()) return;
        const version = ++this.recentResolveVersion;
        if (commentTitle === undefined) {
            this.cancelPendingCommentOpen();
        }
        ClientApi.getAnnotationDetail(aid).then(detail => {
            if (version !== this.recentResolveVersion) return;
            const targetChip = detail && detail.aid > 0 && Array.isArray(detail.chips) && detail.chips.length > 0
                ? detail.chips[0]
                : '';
            if (!targetChip) {
                notifyToast('The linked annotation no longer exists', 'warning');
                return;
            }
            this.navigateToTarget(targetChip, aid, 'push');
            if (commentTitle !== undefined) {
                this.openCommentsWhenReady(targetChip, aid, commentTitle);
            }
        }).catch(error => {
            if (version !== this.recentResolveVersion) return;
            const missing = error instanceof HttpError && (error.status === 400 || error.status === 404);
            if (missing) {
                notifyToast('The linked annotation no longer exists', 'warning');
            } else {
                SelectElement.warnNetwork('Could not resolve the linked annotation', error);
            }
        });
    }

    private pendingCommentOpenVersion = 0;

    private cancelPendingCommentOpen() {
        this.pendingCommentOpenVersion++;
    }

    private openCommentsWhenReady(chipName: string, annotation: number, title?: string) {
        const version = ++this.pendingCommentOpenVersion;
        const tryOpen = (attemptsLeft: number) => {
            if (version !== this.pendingCommentOpenVersion) return;
            const chipReady = !!this.chip_current && this.chip_current.name === chipName;
            const ready = annotation === 0
                ? chipReady
                : chipReady && !!this.annotation_current && this.annotation_current.aid === annotation;
            if (ready) {
                commentsPanel.open({
                    chipName,
                    annotation,
                    count: annotation === 0 ? (this.chipCommentCount || 0) : (this.annotationCommentCount || 0),
                    label: annotation === 0 ? 'Chip comments' : 'Annotation comments',
                    title: annotation > 0 ? (title || '') : undefined,
                });
                return;
            }
            if (attemptsLeft > 0) window.setTimeout(() => tryOpen(attemptsLeft - 1), 100);
        };
        tryOpen(100);
    }

    private openFromRecent(chipName: string, aid: number) {
        this.navigateFromUser(chipName, aid);
    }

    private loadChipCommentCount(chipName: string, selectionVersion: number) {
        ClientApi.getCommentCount(chipName, 0).then(count => {
            if (selectionVersion !== this.chipSelectionVersion || this.chip_current.name !== chipName) return;
            this.chipCommentCount = count;
            commentsPanel.updateCount(this.commentsTarget(0, count));
        }).catch(error => {
            if (selectionVersion !== this.chipSelectionVersion) return;
            console.warn('Could not load chip comment count', error);
        });
    }

    private loadAnnotationCommentCount(annotation: Annotation, selectionVersion: number) {
        ClientApi.getCommentCount('', annotation.aid).then(count => {
            if (selectionVersion !== this.annotationSelectionVersion || this.annotation_current !== annotation) return;
            this.annotationCommentCount = count;
            commentsPanel.updateCount(this.commentsTarget(annotation.aid, count));
        }).catch(error => {
            if (selectionVersion !== this.annotationSelectionVersion) return;
            console.warn('Could not load annotation comment count', error);
        });
    }

    private openComments(annotation: number) {
        this.cancelPendingCommentOpen();
        const chip = this.chip_current;
        if (!chip) return;
        const count = annotation === 0 ? this.chipCommentCount : this.annotationCommentCount;
        commentsPanel.toggle(this.commentsTarget(annotation, count || 0));
    }

    private commentsTarget(annotation: number, count: number): CommentsTarget {
        return {
            chipName: this.chip_current ? this.chip_current.name : '',
            annotation,
            count: count || 0,
            label: annotation === 0 ? 'Chip comments' : 'Annotation comments',
            title: annotation > 0 && this.annotation_current && this.annotation_current.aid === annotation
                ? (this.annotation_current.title || '') : undefined,
        };
    }

    private refreshCommentsTarget(target: CommentsTarget) {
        if (!this.chip_current || target.chipName !== this.chip_current.name) return;
        if (target.annotation === 0) {
            this.loadChipCommentCount(target.chipName, this.chipSelectionVersion);
        } else if (this.annotation_current && this.annotation_current.aid === target.annotation) {
            this.loadAnnotationCommentCount(this.annotation_current, this.annotationSelectionVersion);
        }
    }

    private renderCommentButton(annotation: number, count: number, title: string, disabled: boolean) {
        const target = disabled ? null : this.commentsTarget(annotation, count || 0);
        const active = !!target && commentsPanel.isOpen(target);
        return html`
            <button class="topBarIconButton commentButton ${active ? 'commentButtonActive' : ''}" ?disabled=${disabled} aria-pressed=${active ? 'true' : 'false'} title=${title} aria-label=${title} @click=${() => this.openComments(annotation)}>
                ${commentIcon}
                ${count === null ? html`` : html`<span class="commentCount ${count === 0 ? 'commentCountEmpty' : ''}" aria-label=${`${count} comments`}>${count}</span>`}
            </button>`;
    }

    private restoreChipSelect() {
        const select = this.querySelector("#chipSelect") as HTMLSelectElement;
        if (!select || !this.chiplist_array) return;
        const index = this.chiplist_array.indexOf(this.chip_current);
        if (index >= 0) select.selectedIndex = index;
    }

    // chip search: filter by the input value minus the selected text, so select-all means "show everything"

    private syncChipFilter(input: HTMLInputElement) {
        const value = input.value;
        const start = input.selectionStart || 0;
        const end = input.selectionEnd || 0;
        this.chipFilter = value.slice(0, start) + value.slice(end);
    }

    private scrollCurrentQuickItemIntoView(selector: string) {
        const list = this.querySelector(selector) as HTMLElement | null;
        if (!list) return;
        const current = list.querySelector('.chip-quick-item[data-current="true"]') as HTMLElement | null;
        if (!current) return;
        const listRect = list.getBoundingClientRect();
        const currentRect = current.getBoundingClientRect();
        list.scrollTop += currentRect.top - listRect.top - (list.clientHeight - currentRect.height) / 2;
    }

    private scrollAdvancedCurrentItemIntoView() {
        const root = document.getElementById('advancedChipModalRoot');
        if (!root) return;
        const list = root.querySelector('.advanced-chip-results') as HTMLElement | null;
        if (!list) return;
        const current = list.querySelector('.advanced-chip-row[data-current="true"]') as HTMLElement | null;
        if (!current) return;
        const head = list.querySelector('.advanced-chip-head') as HTMLElement | null;
        const headHeight = head ? head.getBoundingClientRect().height : 0;
        const listRect = list.getBoundingClientRect();
        const currentRect = current.getBoundingClientRect();
        const visibleHeight = Math.max(0, list.clientHeight - headHeight);
        list.scrollTop += currentRect.top - (listRect.top + headHeight) - (visibleHeight - currentRect.height) / 2;
    }

    private onChipSearchFocus(ev: FocusEvent) {
        this.annotationPickerOpen = false;
        this.chipPickerOpen = true;
        const input = ev.target as HTMLInputElement;
        input.select();
        this.syncChipFilter(input);
        // a mouse click collapses the selection on mouseup, after the focus event, so select all again
        window.setTimeout(() => {
            if (document.activeElement !== input) return;
            input.select();
            this.syncChipFilter(input);
        }, 0);
    }

    render() {
        const chip = this.chip_content_current;
        const query = this.chipFilter.trim().toLowerCase();
        const chips = (this.chiplist_array || []).filter((item): item is Chip => !!item);
        const filteredChips = chips.filter(item => {
            const searchText = `${item.name} ${item.listname || ''} ${item.vendor || ''} ${item.type || ''} ${item.family || ''}`.toLowerCase();
            return !query || searchText.includes(query);
        });
        const quickChips = filteredChips;
        const groupedQuickChips = groupAdjacentChips(quickChips);
        const annotationItems = (this.annotationlist_array || []).filter((item): item is Annotation => !!item);
        const currentAid = this.annotation_current && this.annotation_current.aid > 0 ? this.annotation_current.aid : 0;
        const annotationCount = annotationItems.length;
        const canEditAnnotation = this.editMode === 'update'
            && currentAid > 0
            && !!this.annotation_current
            && this.annotation_current.userId === this.userId;
        const showRename = canEditAnnotation && !this.editingTitle;
        const showAnnotationClearSlot = !this.editingTitle && (this.annotationListLoading || currentAid > 0);
        const rawAnnotationTitle = currentAid > 0
            ? (this.titleValue !== undefined && this.titleValue !== null ? this.titleValue : (this.annotation_current.title || ''))
            : '';
        const resolvedAnnotationTitle = rawAnnotationTitle.trim() ? rawAnnotationTitle : 'untitled';
        const annotationInputValue = this.editingTitle
            ? rawAnnotationTitle
            : (currentAid > 0
                ? `${resolvedAnnotationTitle} @${this.annotation_current.userName}`
                : (!this.chip_content_current || (!this.annotationListLoaded && this.annotationListLoading)
                    ? 'Loading annotations...'
                    : `${annotationCount} ${annotationCount === 1 ? 'annotation' : 'annotations'}...`));
        const canSaveAnnotation = this.dirty && !!this.getResolvedTitle().trim();

        return html`
            <div class="workspace-selectors">
                <div class="selector-field">
                    <span class="selector-control">
                        <span class="chip-picker ${chip ? 'picker-has-secondary' : ''} ${this.chipQuery ? 'picker-has-clear' : ''}">
                            <input id="chipSearch" type="search" aria-label="Search chip" placeholder="Search chip..." autocomplete="off"
                                .value=${this.chipQuery}
                                @focus=${(ev: FocusEvent) => this.onChipSearchFocus(ev)}
                                @blur=${(ev: FocusEvent) => { const input = ev.target as HTMLInputElement; window.setTimeout(() => { if (document.activeElement !== input) this.syncChipSearchToCurrent(false); }, 0); }}
                                @input=${(ev: Event) => { const input = ev.target as HTMLInputElement; this.chipQuery = input.value; this.syncChipFilter(input); this.chipPickerOpen = true; }}
                                @select=${(ev: Event) => this.syncChipFilter(ev.target as HTMLInputElement)}
                                @keydown=${(ev: KeyboardEvent) => {
                                    if (ev.key === 'Escape') this.chipPickerOpen = false;
                                    if (ev.key === 'Enter' && quickChips.length === 1) this.navigateFromUser(quickChips[0].name, 0);
                                }}>
                            ${chip ? html`
                                <button type="button" class="picker-inline-button picker-inline-secondary" title="Advanced chip browser" aria-label="Advanced chip browser"
                                    @click=${() => { this.chipPickerOpen = false; this.openAdvancedBrowser(); }}>
                                    ${openChipIcon}
                                </button>` : html``}
                            ${this.chipQuery ? html`
                                <button type="button" class="picker-inline-button picker-inline-clear chip-search-clear" title="Clear chip search" aria-label="Clear chip search"
                                    @mousedown=${(ev: Event) => ev.preventDefault()}
                                    @click=${() => { this.chipQuery = ''; this.chipFilter = ''; this.chipPickerOpen = true; }}>
                                    ${clearIcon}
                                </button>` : html``}
                            ${this.chipPickerOpen ? html`
                                <div class="chip-quick-list" @mousedown=${(ev: Event) => ev.preventDefault()}>
                                    ${groupedQuickChips.length ? groupedQuickChips.map(({item, tone}) => html`
                                        <button type="button" class="chip-quick-item chip-group-${tone}" data-current=${item.name === this.chip_current?.name ? 'true' : 'false'}
                                            @click=${() => this.navigateFromUser(item.name, 0)}>
                                            <strong>${item.listname || item.name}</strong>
                                            <span>${[item.vendor, item.type, item.family].filter(Boolean).join(' · ')}</span>
                                        </button>`) : html`<div class="chip-quick-empty">No matching chips</div>`}
                                </div>` : html``}
                        </span>
                        ${chip
                            ? html`
                                ${this.renderCommentButton(0, this.chipCommentCount, 'Chip comments', false)}
                                <button class="topBarIconButton" title="Chip information" aria-label="Chip information" @click=${() => this.openGlobalChipInfoModal()}>${chipInfoIcon}</button>`
                            : html`
                                ${this.renderCommentButton(0, this.chipCommentCount, 'Chip comments', true)}
                                <span class="topBarIconButton topBarIconButtonDisabled" title="Chip information" aria-disabled="true">${chipInfoIcon}</span>`}
                    </span>
                </div>
                <div class="selector-field">
                    <span class="selector-control">
                        <span class="annotation-picker ${showRename ? 'picker-has-secondary' : ''} ${showAnnotationClearSlot ? 'picker-has-clear' : ''}">
                            <input id="annotationSelect" type="text"
                                class="annotation-picker-trigger ${this.editingTitle ? 'annotation-picker-editing' : ''}"
                                ?readonly=${!this.editingTitle}
                                ?disabled=${!this.chip_content_current}
                                autocomplete="off"
                                aria-label=${this.editingTitle ? 'Annotation title' : 'Annotation'}
                                aria-haspopup=${this.editingTitle ? 'false' : 'listbox'}
                                aria-expanded=${!this.editingTitle && this.annotationPickerOpen ? 'true' : 'false'}
                                title=${this.editingTitle ? '' : annotationInputValue}
                                .value=${annotationInputValue}
                                @click=${() => { if (!this.editingTitle) this.toggleAnnotationPicker(); }}
                                @select=${(ev: Event) => { if (!this.editingTitle) { const input = ev.target as HTMLInputElement; input.setSelectionRange(0, 0); } }}
                                @input=${(ev: Event) => { if (this.editingTitle) this.onTitleInput(ev); }}
                                @blur=${() => { if (this.editingTitle) this.commitRename(); }}
                                @keydown=${(ev: KeyboardEvent) => {
                                    if (this.editingTitle) {
                                        this.onTitleKeyDown(ev);
                                        return;
                                    }
                                    if (ev.key === 'Escape') this.annotationPickerOpen = false;
                                    if ((ev.key === 'ArrowDown' || ev.key === 'Enter' || ev.key === ' ') && !this.annotationPickerOpen) {
                                        ev.preventDefault();
                                        this.toggleAnnotationPicker();
                                    }
                                }}>
                            ${showRename ? html`
                                <button id="buttonRenameAnnotation" type="button" class="picker-inline-button picker-inline-secondary"
                                    title="Rename annotation" aria-label="Rename annotation"
                                    @click=${() => this.startRename()}>${renameIcon}</button>
                            ` : html``}
                            ${this.annotationListLoading && !this.editingTitle
                                ? html`<span class="annotation-select-spinner" role="status" aria-label="Refreshing annotations" title="Refreshing annotations"></span>`
                                : (!this.editingTitle && currentAid > 0
                                    ? html`<button type="button" class="picker-inline-button picker-inline-clear chip-search-clear annotation-select-clear" title="Clear annotation selection" aria-label="Clear annotation selection" @click=${() => this.clearAnnotationSelection()}>${clearIcon}</button>`
                                    : html``)}
                            ${!this.editingTitle && this.annotationPickerOpen ? html`
                                <div class="chip-quick-list annotation-quick-list" role="listbox" aria-label="Annotations">
                                    ${annotationItems.length > 0 ? annotationItems.map(item => {
                                        const badge = this.annotationBadges[item.aid];
                                        return html`
                                            <button type="button" role="option" class="chip-quick-item annotation-quick-item"
                                                data-current=${item.aid === currentAid ? 'true' : 'false'}
                                                aria-selected=${item.aid === currentAid ? 'true' : 'false'}
                                                @click=${() => this.selectAnnotationFromPicker(item)}>
                                                <strong>${item.title || 'untitled'}</strong>
                                                <span class="annotation-quick-meta">
                                                    ${badge ? html`<span class="annotation-quick-badge annotation-quick-badge-${badge}">${badge === 'new' ? 'New' : 'Updated'}</span>` : html``}
                                                    <span class="annotation-quick-author">@${item.userName}</span>
                                                </span>
                                            </button>`;
                                    }) : html`<div class="chip-quick-empty">${this.annotationListLoading ? 'Loading annotations...' : 'No annotations'}</div>`}
                                </div>` : html``}
                        </span>
                        ${this.renderCommentButton(this.annotationCommentTargetId, this.annotationCommentCount, 'Annotation comments', this.annotationCommentTargetId <= 0)}
                        ${canEditAnnotation
                            ? html`
                                <button id="buttonSaveAnnotation" type="button" class="topBarIconButton saveAnnotationButton" ?disabled=${!canSaveAnnotation} @click=${() => this.uploadAnnotation()} title="Save Annotation (Ctrl+S)" aria-label="Save Annotation">${saveIcon}</button>
                                <button type="button" class="topBarIconButton deleteAnnotationButton" @click=${() => this.openDeleteAnnotationModal()} title="Delete Annotation" aria-label="Delete Annotation">${deleteIcon}</button>`
                            : (this.showCreateAnnotation && this.chip_content_current && currentAid <= 0
                                ? html`<button
                                    type="button"
                                    class="topBarIconButton ${this.canCreateAnnotation
                                        ? (this.highlightCreateAnnotation ? 'newAnnotationHighlighted' : '')
                                        : (this.highlightCreateAnnotation
                                            ? 'topBarIconButtonDisabled newAnnotationLoginRequired newAnnotationPendingLogin'
                                            : 'topBarIconButtonDisabled newAnnotationLoginRequired')}"
                                    aria-disabled=${this.canCreateAnnotation ? 'false' : 'true'}
                                    title=${this.canCreateAnnotation
                                        ? (this.highlightCreateAnnotation ? 'Save temporary items as a new annotation' : 'New annotation')
                                        : (this.highlightCreateAnnotation ? 'Log in to save temporary items as a new annotation' : 'Log in to create a new annotation')}
                                    aria-label=${this.canCreateAnnotation ? 'New annotation' : 'New annotation (log in required)'}
                                    @click=${() => this.requestNewAnnotation()}
                                >${newAnnotationIcon}</button>`
                                : html``)}
                    </span>
                </div>
            </div>
        `;
    }

    private renderAdvancedBrowser() {
        if (!this.advancedBrowserOpen) return html``;
        const chips = (this.chiplist_array || []).filter((item): item is Chip => !!item);
        const advancedName = this.advancedName.trim().toLowerCase();
        const matchesName = (item: Chip) => {
            const displayName = `${item.name} ${item.listname || ''}`.toLowerCase();
            return !advancedName || displayName.includes(advancedName);
        };
        const facetValues = (key: 'vendor' | 'type' | 'family') => Array.from(new Set(chips.filter(item => {
            return matchesName(item)
                && (key === 'vendor' || !this.advancedVendor || item.vendor === this.advancedVendor)
                && (key === 'type' || !this.advancedType || item.type === this.advancedType)
                && (key === 'family' || !this.advancedFamily || item.family === this.advancedFamily);
        }).map(item => item[key]).filter(Boolean))).sort();
        const advancedChips = chips.filter(item => {
            return matchesName(item)
                && (!this.advancedVendor || item.vendor === this.advancedVendor)
                && (!this.advancedType || item.type === this.advancedType)
                && (!this.advancedFamily || item.family === this.advancedFamily);
        }).sort((left, right) => {
            const leftValue = this.advancedSort === 'name' ? (left.listname || left.name || '') : this.advancedClassification(left);
            const rightValue = this.advancedSort === 'name' ? (right.listname || right.name || '') : this.advancedClassification(right);
            const result = leftValue.localeCompare(rightValue, undefined, { numeric: true, sensitivity: 'base' });
            return this.advancedSortDirection === 'asc' ? result : -result;
        });
        const sortIndicator = (sort: 'name' | 'classification') => this.advancedSort === sort ? (this.advancedSortDirection === 'asc' ? ' ↑' : ' ↓') : '';
        const groupedAdvancedChips = groupAdjacentChips(advancedChips);

        return html`
                <div class="advanced-chip-overlay" role="presentation">
                    <button class="advanced-chip-backdrop" type="button" aria-label="Close advanced chip browser" @click=${() => this.closeAdvancedBrowser()}></button>
                    <section class="advanced-chip-modal" role="dialog" aria-modal="true" aria-labelledby="advanced-chip-title">
                        <header>
                            <div><h2 id="advanced-chip-title">${this.advancedBrowserTitle}</h2><p>${this.advancedBrowserSubtitle}</p></div>
                            <button class="advanced-chip-close" type="button" aria-label="Close" @click=${() => this.closeAdvancedBrowser()}>×</button>
                        </header>
                        <div class="advanced-chip-filters">
                            <label><span>Name</span><input type="search" .value=${this.advancedName} @input=${(ev: Event) => { this.advancedName = (ev.target as HTMLInputElement).value; this.advancedSelectedChip = null; }} placeholder="Search chip name"></label>
                            <label><span>Vendor</span><select .value=${this.advancedVendor} @change=${(ev: Event) => this.setAdvancedFacet('vendor', (ev.target as HTMLSelectElement).value)}><option value="">All vendors</option>${facetValues('vendor').map(value => html`<option value=${value}>${value}</option>`)}</select></label>
                            <label><span>Type</span><select .value=${this.advancedType} @change=${(ev: Event) => this.setAdvancedFacet('type', (ev.target as HTMLSelectElement).value)}><option value="">All types</option>${facetValues('type').map(value => html`<option value=${value}>${value}</option>`)}</select></label>
                            <label><span>Family</span><select .value=${this.advancedFamily} @change=${(ev: Event) => this.setAdvancedFacet('family', (ev.target as HTMLSelectElement).value)}><option value="">All families</option>${facetValues('family').map(value => html`<option value=${value}>${value}</option>`)}</select></label>
                        </div>
                        <div class="advanced-chip-results" role="grid" aria-label="Chip results">
                            <div class="advanced-chip-row advanced-chip-head" role="row">
                                <button type="button" @click=${() => this.toggleAdvancedSort('name')}>Name${sortIndicator('name')}</button>
                                <button type="button" @click=${() => this.toggleAdvancedSort('classification')}>Vendor / Type / Family${sortIndicator('classification')}</button>
                            </div>
                            ${groupedAdvancedChips.map(({item, tone}) => html`
                                <button type="button" role="row" data-current=${this.advancedCurrentChip === item ? 'true' : 'false'}
                                    class="advanced-chip-row chip-group-${tone} ${this.advancedSelectedChip === item ? 'selected' : ''}"
                                    @click=${() => { this.advancedSelectedChip = item; this.confirmAdvancedChip(); }}>
                                    <strong>${item.listname || item.name}</strong><span>${this.advancedClassification(item) || '—'}</span>
                                </button>`)}
                            ${advancedChips.length ? html`` : html`<div class="advanced-chip-no-results">No chips match these filters.</div>`}
                        </div>
                        <footer><span>${advancedChips.length} results</span><button type="button" class="configButton" @click=${() => this.closeAdvancedBrowser()}>Cancel</button></footer>
                    </section>
                </div>`;
    }

    createRenderRoot() {
        return this;
    }

}
