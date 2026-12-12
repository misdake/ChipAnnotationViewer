import {documentSnapshot, resolveResources} from "./data/DocumentSession";
import {Canvas} from "./Canvas";
import {Chip, ChipContent} from "./data/Chip";
import { ANNOTATION_DATA_VERSION, Annotation, AnnotationData, AnnotationMask } from './data/Annotation';
import {html, render} from "lit-html";
import {SelectElement, SharedChipFocus} from "./elements/SelectElement";
import "./elements/TitleElement";
import "./elements/ZoomElement";
import "./elements/ScaleBarElement";
import "./elements/CanvasViewSettingsElement";
import type {ChipNode} from "./scene/ChipNode";
import {ChipTransform} from "./scene/ChipTransform";
import {Selection, SelectType} from "./scene/Selection";
import {createMaskPolyline, DrawablePolyline, DrawablePolylinePack, Point} from "./editable/DrawablePolyline";
import {DrawableText, DrawableTextPack} from "./editable/DrawableText";
import {EditorName, Editors} from "./editors/Editors";
import {aabbToWorldRect} from "./editors/RectGeometry";
import {EXPORT_VIEW_FIT_PADDING_MM, padWorldRect} from "./export/ExportMath";
import {Drawable} from "./editable/Drawable";
import {EditablePick} from "./editable/Editable";
import {EditorCameraControl} from "./editors/EditorCameraControl";
import {EditorSelect} from "./editors/EditorSelect";
import {EditorChipSelect} from "./editors/EditorChipSelect";
import {EditableRectStyle, EditableRectTarget, EditorRectEdit} from "./editors/EditorRectEdit";
import packageJson from "../package.json";
import {packRgba} from "./util/Color";
import {upgradeAnnotationData} from "./data/AnnotationDataUpgrade";
import {annotationHistory, CameraHistoryTransaction} from "./history/AnnotationHistory";
import {notifyToast, ToastDetail} from "./util/Toast";
import {commentsPanel} from "./comments/CommentsPanel";

const editorLayoutMedia = window.matchMedia("(min-width: 900px)");
let isEditingEnabled = false;
let isScratchEditing = false;
let isSelectionEnabled = false;
type WorkspaceMode = "annotate" | "chip";
let workspaceMode: WorkspaceMode = "annotate";
let chipAnnotationOpacity = 50;
let chipMaskOutsideOpacity = 0;
type PrimaryMouseTool = "select" | "pan";
let primaryMouseTool: PrimaryMouseTool = "select";
let primaryMouseToolSelectedByUser = false;
let activeCameraTransaction: CameraHistoryTransaction = null;
let activeExportViewTransaction: CameraHistoryTransaction = null;

const CAMERA_RECT_STYLE: EditableRectStyle = {
    strokeColor: "rgba(245, 158, 11, 0.95)",
    fillColor: "rgba(245, 158, 11, 0.07)",
    handleFillColor: "rgba(245, 158, 11, 1)",
    handleStrokeColor: "rgba(15, 23, 42, 0.95)",
    label: "Initial View",
};

const EXPORT_VIEW_RECT_STYLE: EditableRectStyle = {
    strokeColor: "rgba(168, 85, 247, 0.96)",
    fillColor: "rgba(168, 85, 247, 0.08)",
    handleFillColor: "rgba(192, 132, 252, 1)",
    handleStrokeColor: "rgba(15, 23, 42, 0.95)",
    label: "Export View",
};

let canvas = new Canvas(document.getElementById("container"), 'canvas2d', {
    onDragStateChange: (dragging) => {
        document.querySelectorAll(".ui-panel").forEach(panel => panel.classList.toggle("dragging", dragging));
    },
    onUsagesChange: (usagesHtml) => {
        const hint = document.getElementById("hint");
        if (hint) hint.innerHTML = usagesHtml;
    },
});
canvas.init();
const cameraPanel = document.getElementById("cameraPanel");
if (cameraPanel) {
    render(html`<zoom-element .canvas="${canvas}" .viewport="${canvas.getViewport()}"></zoom-element>`, cameraPanel);
}
const scaleBarPanel = document.getElementById("scaleBarPanel");
if (scaleBarPanel) {
    render(html`<scale-bar-element .canvas="${canvas}" .viewport="${canvas.getViewport()}"></scale-bar-element>`, scaleBarPanel);
}
const viewSettingsPanel = document.getElementById("viewSettingsPanel");
if (viewSettingsPanel) {
    render(html`<canvas-view-settings-element .canvas="${canvas}"></canvas-view-settings-element>`, viewSettingsPanel);
}
canvas.addEditors(...Editors.create(canvas));

const cameraRectTarget: EditableRectTarget = {
    getRect: () => canvas.getCameraRect(),
    setRect: (rect) => canvas.setCameraRect(rect),
    onInteractionStart: (kind) => {
        const mappedKind = kind === "rect.create"
            ? "camera.create"
            : kind === "rect.move"
                ? "camera.move"
                : "camera.resize";
        activeCameraTransaction = annotationHistory.beginCamera(canvas, mappedKind);
    },
    onInteractionCommit: () => {
        if (activeCameraTransaction) {
            annotationHistory.commitCamera(canvas, activeCameraTransaction);
            activeCameraTransaction = null;
        }
        syncExportActionButton();
    },
    onInteractionCancel: () => {
        if (activeCameraTransaction) {
            annotationHistory.cancelCamera(canvas, activeCameraTransaction);
            activeCameraTransaction = null;
        }
        syncExportActionButton();
    },
    onKeyboardMove: (dx, dy) => {
        const current = canvas.getCameraRect();
        if (!current) return;
        annotationHistory.setCamera(canvas, {
            x1: current.x1 + dx,
            y1: current.y1 + dy,
            x2: current.x2 + dx,
            y2: current.y2 + dy,
        }, "camera.move.keyboard", "camera.move.keyboard");
    },
    onDelete: () => {
        annotationHistory.setCamera(canvas, null, "camera.clear");
    },
    onDeselect: () => {
        Selection.deselect(SelectType.CAMERA);
    },
    getStyle: () => CAMERA_RECT_STYLE,
};

const chipSelectEditor = canvas.findEditor(EditorName.CHIP_SELECT) as EditorChipSelect;
const exportViewRectTarget: EditableRectTarget = {
    getRect: () => canvas.getExportRect(),
    setRect: (rect) => canvas.setExportRect(rect),
    onInteractionStart: (kind) => {
        const mappedKind = kind === "rect.create"
            ? "exportView.create"
            : kind === "rect.move"
                ? "exportView.move"
                : "exportView.resize";
        activeExportViewTransaction = annotationHistory.beginExportView(canvas, mappedKind);
    },
    onInteractionCommit: () => {
        if (activeExportViewTransaction) {
            annotationHistory.commitExportView(canvas, activeExportViewTransaction);
            activeExportViewTransaction = null;
        }
        syncExportActionButton();
    },
    onInteractionCancel: () => {
        if (activeExportViewTransaction) {
            annotationHistory.cancelExportView(canvas, activeExportViewTransaction);
            activeExportViewTransaction = null;
        }
        syncExportActionButton();
    },
    onKeyboardMove: (dx, dy) => {
        const current = canvas.getExportRect();
        if (!current) return;
        annotationHistory.setExportView(canvas, {
            x1: current.x1 + dx,
            y1: current.y1 + dy,
            x2: current.x2 + dx,
            y2: current.y2 + dy,
        }, "exportView.move.keyboard", "exportView.move.keyboard");
    },
    onDelete: () => {
        annotationHistory.setExportView(canvas, null, "exportView.clear");
        Selection.deselect(SelectType.EXPORT_VIEW);
    },
    onDeselect: () => {
        Selection.deselect(SelectType.EXPORT_VIEW);
    },
    getStyle: () => EXPORT_VIEW_RECT_STYLE,
};

if (chipSelectEditor) {
    chipSelectEditor.onSelectCamera = (startDrag?: { screenX: number; screenY: number }) => {
        Selection.select(SelectType.CAMERA, cameraRectTarget);
        if (startDrag) {
            const rectEditor = canvas.findEditor(EditorName.RECT_EDIT) as EditorRectEdit;
            rectEditor?.beginExternalMove(canvas.env, startDrag.screenX, startDrag.screenY);
        }
    };
    chipSelectEditor.onSelectExportView = (startDrag?: { screenX: number; screenY: number }) => {
        Selection.select(SelectType.EXPORT_VIEW, exportViewRectTarget);
        if (startDrag) {
            const rectEditor = canvas.findEditor(EditorName.RECT_EDIT) as EditorRectEdit;
            rectEditor?.beginExternalMove(canvas.env, startDrag.screenX, startDrag.screenY);
        }
    };
}
annotationHistory.setCameraSelectionTarget(() => cameraRectTarget);
annotationHistory.setExportViewSelectionTarget(() => exportViewRectTarget);

let isExportDialogOpen = false;
let isExportViewSelected = false;
let currentExportTitleProvider: () => string = () => "";

function syncExportActionButton() {
    const hasExport = !!canvas.getExportRect();
    const hasCamera = !!canvas.getCameraRect();
    const button = document.getElementById("buttonOpenExportDialog") as HTMLButtonElement | null;
    if (button) button.hidden = !hasExport;
    const cameraBtn = document.getElementById("buttonChipCamera");
    if (cameraBtn) cameraBtn.classList.toggle("has-rect", hasCamera);
    const exportViewBtn = document.getElementById("buttonChipExportView");
    if (exportViewBtn) exportViewBtn.classList.toggle("has-rect", hasExport);
}

function renderExportDialog() {
    const root = document.getElementById("exportModalRoot");
    if (!root) return;
    render(html`
        <export-dialog-element
            .canvas=${canvas}
            .exportTitle=${currentExportTitleProvider()}
            .open=${isExportDialogOpen}
            .onClose=${() => {
                isExportDialogOpen = false;
                syncRenderOptionsForMode();
                renderExportDialog();
            }}
        ></export-dialog-element>
    `, root);
}

async function openExportDialog() {
    if (!canvas.getExportRect()) return;
    if (Selection.pendingCreation()) {
        notifyToast("Finish or cancel the drawing before exporting.", "warning");
        return;
    }
    try {
        await import(/* webpackChunkName: "export-dialog" */ "./elements/ExportDialogElement");
    } catch {
        notifyToast("Could not load image export. Please retry.", "warning");
        return;
    }
    if (!canvas.getExportRect()) return;
    isExportDialogOpen = true;
    syncRenderOptionsForMode();
    renderExportDialog();
}

function isMaskDrawable(item: unknown): item is DrawablePolyline {
    return item instanceof DrawablePolyline && item.isMask;
}

function isMaskSelection(item: unknown): boolean {
    if (Array.isArray(item)) {
        return item.length > 0 && item.every(isMaskDrawable);
    }
    return isMaskDrawable(item);
}

function getMaskOwnerNode(item: unknown): ChipNode | null {
    const first = Array.isArray(item) ? item[0] : item;
    if (!isMaskDrawable(first)) return canvas.getActiveNode();
    return (first.maskOwnerId ? canvas.findNodeById(first.maskOwnerId) : null) || canvas.getActiveNode();
}

function getFocusedMaskChipNode(): ChipNode | null {
    if (!isEditingEnabled || workspaceMode !== "chip") return null;
    const selected = Selection.getSelected();
    if (!selected.type || !selected.item) return null;
    if (selected.type === SelectType.CHIP) {
        return selected.item as ChipNode;
    }
    if ((selected.type === SelectType.POLYLINE || selected.type === SelectType.POLYLINE_CREATE)
        && isMaskDrawable(selected.item)) {
        return getMaskOwnerNode(selected.item);
    }
    if (selected.type === SelectType.MULTIPLE && isMaskSelection(selected.item)) {
        return getMaskOwnerNode(selected.item);
    }
    return null;
}

function configureSelectEditorForMode(inMaskMode: boolean) {
    const selectEditor = canvas.findEditor(EditorName.SELECT) as EditorSelect;
    if (!selectEditor) return;
    selectEditor.measurementOnly = !isEditingEnabled;
    if (inMaskMode) {
        selectEditor.targetMode = "masks";
        selectEditor.onBeforeUnselectedMouseDown = (env, event) =>
            chipSelectEditor ? chipSelectEditor.tryBeginCameraDrag(env, event) : false;
        selectEditor.onTryBeginChipDrag = (env, event, allowOnMask) =>
            chipSelectEditor ? chipSelectEditor.tryBeginSelectedChipDrag(env, event, allowOnMask) : false;
        selectEditor.onChipDragMove = (env, event) =>
            chipSelectEditor ? chipSelectEditor.handleChipDragMove(env, event) : false;
        selectEditor.onChipDragUp = (env, event) =>
            chipSelectEditor ? chipSelectEditor.finishChipDragUp(env, event) : false;
        selectEditor.onEmptyClick = (env, event) =>
            chipSelectEditor?.handleEmptyClick(env, event);
        selectEditor.onHoverEmpty = (env, event) =>
            chipSelectEditor ? chipSelectEditor.getHoverCursor(env, event) : "";
    } else {
        selectEditor.targetMode = "annotations";
        selectEditor.onBeforeUnselectedMouseDown = undefined;
        selectEditor.onTryBeginChipDrag = undefined;
        selectEditor.onChipDragMove = undefined;
        selectEditor.onChipDragUp = undefined;
        selectEditor.onEmptyClick = undefined;
        selectEditor.onHoverEmpty = undefined;
    }
}

function syncRenderOptionsForMode(focusedIdOverride?: string | null) {
    if (!canvas) return;
    const forceExportPreview = isExportViewSelected || isExportDialogOpen;
    if (isEditingEnabled && workspaceMode === "chip" && !forceExportPreview) {
        const alpha = Math.max(0, Math.min(1, chipAnnotationOpacity / 100));
        const focusedId = focusedIdOverride !== undefined
            ? focusedIdOverride
            : (() => {
                const focused = getFocusedMaskChipNode();
                return focused ? focused.id : null;
            })();
        canvas.setRenderOptions({
            showAnnotations: alpha > 0,
            annotationAlpha: alpha,
            maskDisplayMode: "edit",
            focusedMaskNodeId: focusedId,
            maskOutsideAlpha: Math.max(0, Math.min(1, chipMaskOutsideOpacity / 100)),
        });
    } else {
        canvas.setRenderOptions({
            showAnnotations: true,
            annotationAlpha: 1,
            maskDisplayMode: "clip",
            focusedMaskNodeId: null,
            maskOutsideAlpha: 0,
        });
    }
}

function focusedChipHasMask(focused: ChipNode | null): boolean {
    return !!(focused && focused.getMaskGeometry().polygons.length > 0);
}

function hasAnyAnnotations(): boolean {
    return (canvas.env.polylines.length + canvas.env.texts.length) > 0;
}

function syncChipRailControls(focused: ChipNode | null) {
    const hasFocusedChip = !!focused;
    const polyBtn = document.getElementById("buttonCreateMaskPolyline") as HTMLButtonElement;
    const rectBtn = document.getElementById("buttonCreateMaskRect") as HTMLButtonElement;
    if (polyBtn) {
        polyBtn.disabled = !hasFocusedChip;
        polyBtn.title = hasFocusedChip ? "Mask polygon (4)" : "Select a chip first to add a mask";
    }
    if (rectBtn) {
        rectBtn.disabled = !hasFocusedChip;
        rectBtn.title = hasFocusedChip ? "Mask rectangle (5)" : "Select a chip first to add a mask";
    }
    const hasMask = focusedChipHasMask(focused);
    if (isExportViewSelected) {
        syncVisibilityRailButton(
            "buttonToggleMaskOutside",
            false,
            "Masked Out",
            true,
            "Masked-out exterior is hidden in Export View"
        );
        syncVisibilityRailButton(
            "buttonToggleAnnotations",
            hasAnyAnnotations(),
            "Annotations",
            true,
            hasAnyAnnotations()
                ? "Annotations are forced visible in Export View"
                : "No annotations to display"
        );
        return;
    }
    syncVisibilityRailButton(
        "buttonToggleMaskOutside",
        chipMaskOutsideOpacity > 0,
        "Masked Out",
        !hasMask,
        hasFocusedChip
            ? "Add a mask on the selected chip to toggle masked-out area"
            : "Select a chip with a mask to toggle masked-out area"
    );
    syncVisibilityRailButton(
        "buttonToggleAnnotations",
        chipAnnotationOpacity > 0,
        "Annotations",
        !hasAnyAnnotations(),
        "No annotations to display"
    );
}

function renderChipListPanel(focusedId?: string | null) {
    const el = document.getElementById("panelChipList");
    if (!el) return;
    const inChipMode = isEditingEnabled && workspaceMode === "chip";
    el.hidden = !inChipMode;
    if (inChipMode) loadEditPanels();
    if (!inChipMode) {
        render(html``, el);
        return;
    }
    const effectiveId = focusedId !== undefined
        ? focusedId
        : (() => {
            const focused = getFocusedMaskChipNode();
            return focused ? focused.id : null;
        })();
    render(html`<chiplist-element .canvas=${canvas} .focusedChipId=${effectiveId}></chiplist-element>`, el);
}

function syncChipFocusState(useOverride: boolean = false, overrideNode: ChipNode | null = null) {
    const focused = useOverride ? overrideNode : getFocusedMaskChipNode();
    const focusedId = focused ? focused.id : null;
    syncRenderOptionsForMode(focusedId);
    syncChipRailControls(focused);
    renderChipListPanel(focusedId);
}

function syncVisibilityRailButton(
    buttonId: string,
    visible: boolean,
    label: string,
    disabled: boolean = false,
    disabledTitle: string = ""
) {
    const button = document.getElementById(buttonId) as HTMLButtonElement | null;
    if (!button) return;
    button.disabled = disabled;
    const isShown = visible && !disabled;
    button.classList.toggle("muted", !isShown);
    button.setAttribute("aria-checked", isShown ? "true" : "false");
    button.title = disabled
        ? disabledTitle
        : isShown
            ? `${label}: Shown (click to hide)`
            : `${label}: Hidden (click to show)`;
}

function syncModeUi() {
    const inChipMode = isEditingEnabled && workspaceMode === "chip";
    const toolRail = document.getElementById("toolRail");
    if (toolRail) {
        toolRail.classList.toggle("mode-chip", inChipMode);
        toolRail.classList.toggle("mode-annotate", isEditingEnabled && !inChipMode);
    }
    const modeTabs = document.getElementById("modeTabs");
    if (modeTabs) modeTabs.hidden = !isEditingEnabled;

    const toolsRailLabel = document.getElementById("toolsRailLabel");
    if (toolsRailLabel) toolsRailLabel.hidden = isEditingEnabled;

    const annotateTab = document.getElementById("buttonModeAnnotate");
    const chipTab = document.getElementById("buttonModeChip");
    if (annotateTab) {
        annotateTab.classList.toggle("active", !inChipMode);
        annotateTab.setAttribute("aria-selected", String(!inChipMode));
    }
    if (chipTab) {
        chipTab.classList.toggle("active", inChipMode);
        chipTab.setAttribute("aria-selected", String(inChipMode));
    }

    const annotateControls = document.getElementById("annotateEditControls");
    if (annotateControls) annotateControls.hidden = !isEditingEnabled || inChipMode;

    const chipControls = document.getElementById("chipEditControls");
    if (chipControls) chipControls.hidden = !inChipMode;

    const historyControls = document.getElementById("historyControls");
    if (historyControls) historyControls.hidden = !isEditingEnabled;

    const selectButton = document.getElementById("buttonSelect") as HTMLButtonElement;
    if (selectButton) {
        const title = !isEditingEnabled
            ? "Select and measure (1)"
            : inChipMode
                ? "Select chip (1)"
                : "Select and edit (1)";
        const ariaLabel = !isEditingEnabled
            ? "Select and measure"
            : inChipMode
                ? "Select chip"
                : "Select and edit";
        selectButton.title = title;
        selectButton.setAttribute("aria-label", ariaLabel);
    }

    const focused = inChipMode ? getFocusedMaskChipNode() : null;
    syncChipRailControls(focused);
    renderChipListPanel(focused ? focused.id : null);
    syncExportActionButton();
    if (!inChipMode) closeExportViewFlyout();
}

function setWorkspaceMode(nextMode: WorkspaceMode, options?: { keepSelection?: boolean }) {
    const resolved: WorkspaceMode = isEditingEnabled ? nextMode : "annotate";
    const changed = workspaceMode !== resolved;
    workspaceMode = resolved;
    if (changed && !options?.keepSelection) {
        Selection.deselectAny();
    }
    syncModeUi();
    syncRenderOptionsForMode();
    if (!options?.keepSelection) {
        enterBaseEditors();
        if (resolved === "chip" && primaryMouseTool === "select" && canvas.getNodes().length === 1) {
            const node = canvas.getActiveNode();
            if (node) Selection.select(SelectType.CHIP, node);
        }
    }
}

function enterBaseEditors() {
    const inChipMode = isEditingEnabled && workspaceMode === "chip";
    configureSelectEditorForMode(inChipMode);
    EditorCameraControl.allowLeftMousePan = !isSelectionEnabled || primaryMouseTool === "pan";
    canvas.getElement().style.cursor = primaryMouseTool === "pan" ? "grab" : "";
    const editors: EditorName[] = [EditorName.CAMERA_CONTROL];
    if (isSelectionEnabled && primaryMouseTool === "select") {
        if (inChipMode) editors.push(EditorName.CHIP_SELECT, EditorName.SELECT);
        else editors.push(EditorName.SELECT);
    }
    canvas.enterEditors(...editors);
    restorePrimaryToolHighlight();
}

function loadEditPanels() {
    if (customElements.get("cameraedit-element")) return;
    void import(/* webpackChunkName: "edit-panels" */ "./elements/EditPanels")
        .catch(() => notifyToast("Could not load editing controls. Please retry.", "warning"));
}

function enterEditingEditors(...editors: EditorName[]) {
    const inMaskMode = isEditingEnabled && workspaceMode === "chip";
    configureSelectEditorForMode(inMaskMode);
    primaryMouseTool = "select";
    EditorCameraControl.allowLeftMousePan = false;
    canvas.getElement().style.cursor = "";
    const stack = inMaskMode
        ? [EditorName.CHIP_SELECT, EditorName.SELECT, ...editors]
        : [EditorName.SELECT, ...editors];
    canvas.enterEditors(
        EditorName.CAMERA_CONTROL,
        ...(isEditingEnabled ? stack : []),
    );
}

enterBaseEditors();

Selection.register(() => {
    syncChipFocusState(false);
    canvas.requestOverlayRender();
}, () => {
    syncChipFocusState(true, null);
    canvas.requestOverlayRender();
});

type PolylineCreateMode = "polyline" | "rect";
let polylineCreateMode: PolylineCreateMode = "polyline";

function setActiveTool(buttonId: string) {
    document.querySelectorAll<HTMLButtonElement>("#toolRail .tool-button, #toolRail .rail-row-btn").forEach(button => {
        button.classList.toggle("active", button.id === buttonId);
    });
}

function activatePrimaryMouseTool(tool: PrimaryMouseTool) {
    primaryMouseTool = tool;
    primaryMouseToolSelectedByUser = true;
    Selection.deselectAny();
    enterBaseEditors();
}

function restorePrimaryToolHighlight() {
    setActiveTool(primaryMouseTool === "select" ? "buttonSelect" : "buttonPan");
}

function renderFocusSelectionButton(drawables: Drawable[]) {
    return html`
        <button class="iconButton selectionFocusButton" type="button" title="Focus selection" aria-label="Focus selection"
            @click=${() => {
                canvas.focusDrawables(drawables);
                canvas.getElement().focus({preventScroll: true});
            }}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 3H5a2 2 0 0 0-2 2v4M15 3h4a2 2 0 0 1 2 2v4M21 15v4a2 2 0 0 1-2 2h-4M9 21H5a2 2 0 0 1-2-2v-4"/>
                <rect x="8" y="8" width="8" height="8" rx="1"/>
            </svg>
        </button>`;
}

function prepareCreateTool(buttonId: string, selectionType: SelectType): boolean {
    const selected = Selection.getSelected();
    if (selected.type !== selectionType) return true;
    const button = document.getElementById(buttonId);
    const togglingOff = !!button && button.classList.contains("active");
    Selection.deselect(selectionType);
    return !togglingOff;
}

document.getElementById("buttonModeAnnotate").onclick = () => {
    if (isEditingEnabled) setWorkspaceMode("annotate");
};
document.getElementById("buttonModeChip").onclick = () => {
    if (isEditingEnabled) setWorkspaceMode("chip");
};
function syncExportViewFlyoutItems() {
    const fitBtn = document.getElementById("buttonExportViewFit") as HTMLButtonElement | null;
    const initBtn = document.getElementById("buttonExportViewInitial") as HTMLButtonElement | null;
    if (fitBtn) fitBtn.disabled = canvas.getNodes().length === 0;
    if (initBtn) initBtn.disabled = !canvas.getCameraRect();
}

function closeExportViewFlyout() {
    const flyout = document.getElementById("exportViewFlyout");
    const trigger = document.getElementById("buttonChipExportView");
    if (flyout) flyout.hidden = true;
    if (trigger) trigger.setAttribute("aria-expanded", "false");
}

function toggleExportViewFlyout() {
    const flyout = document.getElementById("exportViewFlyout");
    const trigger = document.getElementById("buttonChipExportView");
    if (!flyout) return;
    const nextOpen = flyout.hidden;
    if (nextOpen) {
        syncExportViewFlyoutItems();
    }
    flyout.hidden = !nextOpen;
    if (trigger) trigger.setAttribute("aria-expanded", nextOpen ? "true" : "false");
}

document.addEventListener("pointerdown", (ev: Event) => {
    const flyout = document.getElementById("exportViewFlyout");
    const anchor = document.getElementById("exportViewFlyoutAnchor");
    if (!flyout || flyout.hidden || !anchor) return;
    if (!anchor.contains(ev.target as Node)) {
        closeExportViewFlyout();
    }
});

document.getElementById("buttonChipCamera").onclick = () => {
    closeExportViewFlyout();
    if (!isEditingEnabled || workspaceMode !== "chip") return;
    if (Selection.getSelected().type === SelectType.CAMERA) {
        Selection.deselect(SelectType.CAMERA);
        return;
    }
    Selection.select(SelectType.CAMERA, cameraRectTarget);
};
document.getElementById("buttonChipExportView").onclick = () => {
    if (!isEditingEnabled || workspaceMode !== "chip") return;
    if (canvas.getExportRect()) {
        closeExportViewFlyout();
        if (Selection.getSelected().type === SelectType.EXPORT_VIEW) {
            Selection.deselect(SelectType.EXPORT_VIEW);
            return;
        }
        Selection.select(SelectType.EXPORT_VIEW, exportViewRectTarget);
        return;
    }
    toggleExportViewFlyout();
};
document.getElementById("buttonExportViewFit").onclick = () => {
    closeExportViewFlyout();
    if (!isEditingEnabled || workspaceMode !== "chip") return;
    const combined = canvas.getExportContentWorldAABB();
    if (!combined) return;
    const padded = padWorldRect(aabbToWorldRect(combined), EXPORT_VIEW_FIT_PADDING_MM);
    annotationHistory.setExportView(canvas, padded, "exportView.fitContent");
    Selection.select(SelectType.EXPORT_VIEW, exportViewRectTarget);
    openExportDialog();
};
document.getElementById("buttonExportViewCurrent").onclick = () => {
    closeExportViewFlyout();
    if (!isEditingEnabled || workspaceMode !== "chip") return;
    const visible = canvas.getVisibleWorldAABB();
    if (!visible) return;
    annotationHistory.setExportView(canvas, aabbToWorldRect(visible), "exportView.setFromView");
    Selection.select(SelectType.EXPORT_VIEW, exportViewRectTarget);
    openExportDialog();
};
document.getElementById("buttonExportViewInitial").onclick = () => {
    closeExportViewFlyout();
    if (!isEditingEnabled || workspaceMode !== "chip") return;
    const cam = canvas.getCameraRect();
    if (!cam) return;
    annotationHistory.setExportView(canvas, cam, "exportView.setFromInitialView");
    Selection.select(SelectType.EXPORT_VIEW, exportViewRectTarget);
    openExportDialog();
};
document.getElementById("buttonExportViewCustom").onclick = () => {
    closeExportViewFlyout();
    if (!isEditingEnabled || workspaceMode !== "chip") return;
    Selection.select(SelectType.EXPORT_VIEW, exportViewRectTarget);
};
document.getElementById("buttonOpenExportDialog").onclick = () => {
    closeExportViewFlyout();
    openExportDialog();
};
function startCreateMask(mode: PolylineCreateMode, explicitNode?: ChipNode, buttonId?: string): void {
    if (!isEditingEnabled || workspaceMode !== "chip") return;
    const targetNode = explicitNode || getFocusedMaskChipNode();
    if (!targetNode) return;
    if (buttonId && !prepareCreateTool(buttonId, SelectType.POLYLINE_CREATE)) return;
    canvas.setActiveNode(targetNode);
    polylineCreateMode = mode;
    const mask = createMaskPolyline([], targetNode.id);
    canvas.env.addMask(mask, undefined, targetNode);
    Selection.select(SelectType.POLYLINE_CREATE, mask);
    setActiveTool(mode === "rect" ? "buttonCreateMaskRect" : "buttonCreateMaskPolyline");
}

document.getElementById("buttonCreateMaskPolyline").onclick = () => {
    startCreateMask("polyline", undefined, "buttonCreateMaskPolyline");
};
document.getElementById("buttonCreateMaskRect").onclick = () => {
    startCreateMask("rect", undefined, "buttonCreateMaskRect");
};
document.getElementById("buttonToggleMaskOutside").onclick = () => {
    if (!isEditingEnabled || workspaceMode !== "chip") return;
    if (!focusedChipHasMask(getFocusedMaskChipNode())) return;
    chipMaskOutsideOpacity = chipMaskOutsideOpacity > 0 ? 0 : 35;
    syncModeUi();
    syncRenderOptionsForMode();
};
document.getElementById("buttonToggleAnnotations").onclick = () => {
    if (!isEditingEnabled || workspaceMode !== "chip") return;
    if (!hasAnyAnnotations()) return;
    chipAnnotationOpacity = chipAnnotationOpacity > 0 ? 0 : 50;
    syncModeUi();
    syncRenderOptionsForMode();
};

document.getElementById("buttonSelect").onclick = () => {
    if (!isSelectionEnabled) return;
    activatePrimaryMouseTool("select");
    if (isEditingEnabled && workspaceMode === "chip" && canvas.getNodes().length === 1) {
        const node = canvas.getActiveNode();
        if (node) Selection.select(SelectType.CHIP, node);
    }
};
document.getElementById("buttonPan").onclick = () => {
    activatePrimaryMouseTool("pan");
};

document.getElementById("buttonCreatePolyline").onclick = () => {
    if (!isEditingEnabled || workspaceMode !== "annotate") return;
    if (!prepareCreateTool("buttonCreatePolyline", SelectType.POLYLINE_CREATE)) return;
    polylineCreateMode = "polyline";
    let polyline = new DrawablePolyline(new DrawablePolylinePack(
        [], true, 2,
        true, packRgba(255, 255, 255, 64),
        true, packRgba(255, 255, 255, 191),
    ));
    canvas.env.addPolyline(polyline);
    Selection.select(SelectType.POLYLINE_CREATE, polyline);
    setActiveTool("buttonCreatePolyline");
};
document.getElementById("buttonCreateRect").onclick = () => {
    if (!isEditingEnabled || workspaceMode !== "annotate") return;
    if (!prepareCreateTool("buttonCreateRect", SelectType.POLYLINE_CREATE)) return;
    polylineCreateMode = "rect";
    let polyline = new DrawablePolyline(new DrawablePolylinePack(
        [], true, 2,
        true, packRgba(255, 255, 255, 64),
        true, packRgba(255, 255, 255, 191),
    ));
    canvas.env.addPolyline(polyline);
    Selection.select(SelectType.POLYLINE_CREATE, polyline);
    setActiveTool("buttonCreateRect");
};

document.getElementById("buttonCreateText").onclick = () => {
    if (!isEditingEnabled || workspaceMode !== "annotate") return;
    if (!prepareCreateTool("buttonCreateText", SelectType.TEXT_CREATE)) return;
    let text = new DrawableText(new DrawableTextPack(
        "text",
        packRgba(255, 255, 255, 255), 0.5,
        0, 0, false
    ));
    canvas.env.addText(text);
    Selection.select(SelectType.TEXT_CREATE, text);
    setActiveTool("buttonCreateText");
};
document.getElementById("buttonUndo").onclick = () => {
    if (isEditingEnabled) annotationHistory.undo(canvas);
};
document.getElementById("buttonRedo").onclick = () => {
    if (isEditingEnabled) annotationHistory.redo(canvas);
};

function updateHistoryButtons() {
    const undoButton = document.getElementById("buttonUndo") as HTMLButtonElement;
    const redoButton = document.getElementById("buttonRedo") as HTMLButtonElement;
    if (undoButton) undoButton.disabled = !isEditingEnabled || !annotationHistory.canUndo();
    if (redoButton) redoButton.disabled = !isEditingEnabled || !annotationHistory.canRedo();
}
annotationHistory.subscribe(updateHistoryButtons);
annotationHistory.subscribe(() => {
    if (isEditingEnabled && workspaceMode === "chip") {
        syncChipRailControls(getFocusedMaskChipNode());
    }
    syncExportActionButton();
});

class App {
    private chip: Chip;
    private chipContent: ChipContent;
    private annotation: Annotation;
    private userId: number = 0;
    private userName: string = '';
    private documentBaselineSnapshot: string = '';
    private documentDirty: boolean = false;
    private scratchHasData: boolean = false;
    private annotationTitleDraft: string = '';
    private promotedAnnotationData: Map<number, AnnotationData> = new Map();
    private pendingSharedFocus: SharedChipFocus = null;
    private initialCameraAppliedAid: number = 0;
    private documentEpoch: number = 0;
    private documentReady = true;

    private hasLoadedCurrentChip(): boolean {
        return !!this.chipContent && (!this.chip || this.chip.name === this.chipContent.name);
    }

    private hasSelectedAnnotation(): boolean {
        return !!this.annotation && this.annotation.aid > 0;
    }

    private isScratchDocument(): boolean {
        return this.hasLoadedCurrentChip() && !this.hasSelectedAnnotation();
    }

    private cancelIncompleteCreation() {
        const selected = Selection.getSelected();
        if (selected.type === SelectType.POLYLINE_CREATE || selected.type === SelectType.TEXT_CREATE) {
            Selection.deselect(selected.type);
        }
    }

    private getNewAnnotationData(): AnnotationData {
        const activeNode = canvas.getActiveNode();
        const chips = activeNode ? [{
            chip: activeNode.chip.name,
            x: 0,
            y: 0,
            rotation: 0 as const,
            w: activeNode.chipScale.widthMm,
            h: activeNode.chipScale.heightMm,
        }] : [];
        if (!this.isScratchDocument()) return AnnotationData.dummy(chips);
        this.cancelIncompleteCreation();
        return canvas.save();
    }

    private ownsCurrentAnnotation(): boolean {
        return !!this.annotation && this.userId > 0
            && this.annotation.aid > 0 && this.annotation.userId === this.userId;
    }

    private getEditMode(): 'none' | 'create' | 'update' {
        return this.documentReady && editorLayoutMedia.matches && this.ownsCurrentAnnotation() ? 'update' : 'none';
    }

    private applyEditMode() {
        const editMode = this.getEditMode();
        const annotationEditable = editMode !== 'none';
        const scratch = this.documentReady && editorLayoutMedia.matches && this.isScratchDocument();
        const editorEnabled = annotationEditable || scratch;
        const selectable = editorLayoutMedia.matches && this.hasLoadedCurrentChip()
            && (scratch || this.hasSelectedAnnotation());
        if (editorEnabled && !isEditingEnabled && !primaryMouseToolSelectedByUser) primaryMouseTool = "select";
        const toolRail = document.getElementById("toolRail");
        if (toolRail) toolRail.hidden = !selectable;
        const capabilityChanged = isEditingEnabled !== editorEnabled
            || isScratchEditing !== scratch
            || isSelectionEnabled !== selectable;
        isEditingEnabled = editorEnabled;
        isScratchEditing = scratch;
        isSelectionEnabled = selectable;
        if (!isEditingEnabled) {
            workspaceMode = "annotate";
        }
        syncModeUi();
        syncRenderOptionsForMode();
        const textButton = document.getElementById("buttonCreateText") as HTMLButtonElement;
        if (textButton) {
            textButton.title = scratch ? "Temporary text (5)" : "Text (5)";
            textButton.setAttribute("aria-label", scratch ? "Temporary text" : "New text");
        }
        const polylineButton = document.getElementById("buttonCreatePolyline") as HTMLButtonElement;
        if (polylineButton) {
            polylineButton.title = scratch ? "Temporary polyline (3)" : "Polyline (3)";
            polylineButton.setAttribute("aria-label", scratch ? "Temporary polyline" : "New polyline");
        }
        const rectButton = document.getElementById("buttonCreateRect") as HTMLButtonElement;
        if (rectButton) {
            rectButton.title = scratch ? "Temporary rectangle (4)" : "Rectangle (4)";
            rectButton.setAttribute("aria-label", scratch ? "Temporary rectangle" : "New rectangle");
        }
        if (!capabilityChanged) {
            restorePrimaryToolHighlight();
            updateHistoryButtons();
            return;
        }
        if (capabilityChanged) Selection.deselectAny();
        enterBaseEditors();
        updateHistoryButtons();
    }

    public start() {
        render(html`
            <select-element 
                .onSelectChip=${(chip: Chip) => this.onSelectChip(chip)}
                .onChipContextChanged=${(chip: Chip, content: ChipContent) => {
                    this.chip = chip;
                    this.chipContent = content;
                    this.refresh();
                }}
                .onSelectChipContent=${(chipContent: ChipContent, sharedFocus?: SharedChipFocus) => this.onSelectChipContent(chipContent, sharedFocus)}
                .onSelectAnnotation=${(annotation: Annotation, data: AnnotationData, focus: boolean) => this.onSelectAnnotation(annotation, data, focus)}
                .onDetachDeletedAnnotation=${(scratch: Annotation) => this.onDetachDeletedAnnotation(scratch)}
                .canDiscardCurrentAnnotation=${() => this.confirmDiscardCurrentDocument()}
                .isCurrentAnnotationDirty=${() => this.hasDocumentChanges()}
            ></select-element>
        `, document.getElementById("selectPanel"));
        this.refresh();
        editorLayoutMedia.addEventListener("change", () => this.refresh());
        annotationHistory.subscribe(() => {
            this.updateDocumentDirtyState();
            if (isEditingEnabled && workspaceMode === "chip") {
                renderChipListPanel();
            }
        });
        const addChipButton = document.getElementById("buttonAddChip");
        if (addChipButton) {
            addChipButton.onclick = () => this.openAddChipBrowser();
        }
        Selection.register(
            () => { loadEditPanels(); this.updateDocumentDirtyState(); },
            () => this.updateDocumentDirtyState(),
        );
        window.addEventListener("beforeunload", (event) => {
            if (!this.hasDocumentChanges()) return;
            event.preventDefault();
            event.returnValue = "";
        });


        Selection.register(SelectType.POLYLINE, (polyline) => {
            const isMask = isMaskDrawable(polyline);
            const targetMode: WorkspaceMode = isMask ? "chip" : "annotate";
            if (isEditingEnabled && workspaceMode !== targetMode) {
                setWorkspaceMode(targetMode, { keepSelection: true });
            }
            const ownerNode = isMask ? getMaskOwnerNode(polyline) : null;
            if (ownerNode) canvas.setActiveNode(ownerNode);
            const focusAction = renderFocusSelectionButton([polyline]);
            const panel = html`<polylineedit-element .polylines=${[polyline]} .canvas=${canvas} .chipContent=${ownerNode ? ownerNode.chip : this.chipContent}
                .measurementOnly=${!isEditingEnabled} .maskMode=${isMask}
                .ownerChipName=${ownerNode ? (ownerNode.chip.listname || ownerNode.chip.name) : ""}
                .onBackToChip=${ownerNode ? () => { canvas.setActiveNode(ownerNode); Selection.select(SelectType.CHIP, ownerNode); } : undefined}
                .extraActions=${focusAction}></polylineedit-element>`;
            render(html`${panel}`, document.getElementById("panelSelected"));
            if (isEditingEnabled) enterEditingEditors(EditorName.POLYLINE_EDIT);
            else enterBaseEditors();
            setActiveTool("buttonSelect");
        }, () => {
            render(html``, document.getElementById("panelSelected"));
            enterBaseEditors();
            restorePrimaryToolHighlight();
        });

        Selection.register(SelectType.POLYLINE_CREATE, (polyline) => {
            const isMask = isMaskDrawable(polyline);
            if (isEditingEnabled && isMask && workspaceMode !== "chip") {
                setWorkspaceMode("chip", { keepSelection: true });
            }
            const ownerNode = isMask ? getMaskOwnerNode(polyline) : null;
            if (ownerNode) canvas.setActiveNode(ownerNode);
            render(html`<polylineedit-element .polylines=${[polyline]} .canvas=${canvas} .chipContent=${ownerNode ? ownerNode.chip : this.chipContent}
                .maskMode=${isMask}
                .ownerChipName=${ownerNode ? (ownerNode.chip.listname || ownerNode.chip.name) : ""}
                .showMeasurement=${false}></polylineedit-element>`, document.getElementById("panelSelected"));
            const createEditor = polylineCreateMode === "rect" ? EditorName.RECT_CREATE : EditorName.POLYLINE_CREATE;
            enterEditingEditors(createEditor);
        }, () => {
            render(html``, document.getElementById("panelSelected"));
            polylineCreateMode = "polyline";
            enterBaseEditors();
            restorePrimaryToolHighlight();
        });

        Selection.register(SelectType.TEXT, (text) => {
            if (isEditingEnabled && workspaceMode !== "annotate") {
                setWorkspaceMode("annotate", { keepSelection: true });
            }
            const focusAction = renderFocusSelectionButton([text]);
            const panel = isEditingEnabled
                ? html`<textedit-element .texts=${[text]} .canvas=${canvas} .extraActions=${focusAction}></textedit-element>`
                : html`<div class="toolButtonRow">${focusAction}</div>`;
            render(html`${panel}`, document.getElementById("panelSelected"));
            if (isEditingEnabled) enterEditingEditors(EditorName.TEXT_EDIT);
            else enterBaseEditors();
            setActiveTool("buttonSelect");
        }, () => {
            render(html``, document.getElementById("panelSelected"));
            enterBaseEditors();
            restorePrimaryToolHighlight();
        });

        Selection.register(SelectType.TEXT_CREATE, (text) => {
            render(html`<textedit-element .texts=${[text]} .canvas=${canvas}></textedit-element>`, document.getElementById("panelSelected"));
            enterEditingEditors(EditorName.TEXT_CREATE);
        }, () => {
            render(html``, document.getElementById("panelSelected"));
            enterBaseEditors();
            restorePrimaryToolHighlight();
        });

        Selection.register(SelectType.MULTIPLE, (items) => {
            const isMask = isMaskSelection(items);
            const targetMode: WorkspaceMode = isMask ? "chip" : "annotate";
            if (isEditingEnabled && workspaceMode !== targetMode) {
                setWorkspaceMode(targetMode, { keepSelection: true });
            }
            const ownerNode = isMask ? getMaskOwnerNode(items) : null;
            if (ownerNode) canvas.setActiveNode(ownerNode);
            const polylines: DrawablePolyline[] = [];
            const texts: DrawableText[] = [];
            for (const d of items) {
                if (d instanceof DrawablePolyline) {
                    polylines.push(d);
                } else if (d instanceof DrawableText) {
                    texts.push(d);
                }
            }
            const polylinePanel = polylines.length > 0
                ? html`<polylineedit-element .polylines=${polylines} .linkedDrawables=${items as (DrawablePolyline | DrawableText)[]} .showActions=${false} .showTransformActions=${false} .measurementOnly=${!isEditingEnabled} .maskMode=${isMask}
                    .ownerChipName=${ownerNode ? (ownerNode.chip.listname || ownerNode.chip.name) : ""}
                    .onBackToChip=${ownerNode ? () => { canvas.setActiveNode(ownerNode); Selection.select(SelectType.CHIP, ownerNode); } : undefined}
                    .canvas=${canvas} .chipContent=${ownerNode ? ownerNode.chip : this.chipContent}></polylineedit-element>`
                : html``;
            const textPanel = isEditingEnabled && !isMask && texts.length > 0
                ? html`<textedit-element .texts=${texts} .showActions=${false} .canvas=${canvas}></textedit-element>`
                : html``;
            const focusAction = renderFocusSelectionButton(items as Drawable[]);
            const selectionActions = isEditingEnabled
                ? html`<multipleedit-element .drawables=${items as (DrawablePolyline | DrawableText)[]} .canvas=${canvas} .extraActions=${focusAction}></multipleedit-element>`
                : html`<div class="toolButtonRow">${focusAction}</div>`;
            render(html`${selectionActions}${polylinePanel}${textPanel}`, document.getElementById("panelSelected"));
            if (isEditingEnabled) enterEditingEditors(EditorName.MULTIPLE_EDIT);
            else enterBaseEditors();
            setActiveTool("buttonSelect");
        }, () => {
            render(html``, document.getElementById("panelSelected"));
            enterBaseEditors();
            restorePrimaryToolHighlight();
        });

        Selection.register(SelectType.CHIP, (node) => {
            if (isEditingEnabled && workspaceMode !== "chip") {
                setWorkspaceMode("chip", { keepSelection: true });
            }
            canvas.setActiveNode(node);
            render(html`<chipedit-element .node=${node} .canvas=${canvas}
                .onCreateMaskPolyline=${(target: ChipNode) => startCreateMask("polyline", target)}
                .onCreateMaskRect=${(target: ChipNode) => startCreateMask("rect", target)}></chipedit-element>`, document.getElementById("panelSelected"));
            configureSelectEditorForMode(true);
            primaryMouseTool = "select";
            EditorCameraControl.allowLeftMousePan = false;
            canvas.getElement().style.cursor = "";
            canvas.enterEditors(EditorName.CAMERA_CONTROL, EditorName.CHIP_SELECT, EditorName.SELECT);
            setActiveTool("buttonSelect");
        }, () => {
            render(html``, document.getElementById("panelSelected"));
            enterBaseEditors();
            restorePrimaryToolHighlight();
        });

        Selection.register(SelectType.CAMERA, (target) => {
            if (isEditingEnabled && workspaceMode !== "chip") {
                setWorkspaceMode("chip", { keepSelection: true });
            }
            render(html`<cameraedit-element .canvas=${canvas}></cameraedit-element>`, document.getElementById("panelSelected"));
            primaryMouseTool = "select";
            EditorCameraControl.allowLeftMousePan = false;
            const rectEditor = canvas.findEditor(EditorName.RECT_EDIT) as EditorRectEdit;
            if (rectEditor) rectEditor.setTarget(target);
            canvas.enterEditors(EditorName.CAMERA_CONTROL, EditorName.RECT_EDIT);
            setActiveTool("buttonChipCamera");
        }, () => {
            const rectEditor = canvas.findEditor(EditorName.RECT_EDIT) as EditorRectEdit;
            if (rectEditor) rectEditor.setTarget(null);
            render(html``, document.getElementById("panelSelected"));
            enterBaseEditors();
            restorePrimaryToolHighlight();
        });

        Selection.register(SelectType.EXPORT_VIEW, (target) => {
            isExportViewSelected = true;
            if (isEditingEnabled && workspaceMode !== "chip") {
                setWorkspaceMode("chip", { keepSelection: true });
            }
            render(html`<exportviewedit-element .canvas=${canvas} .onOpenExportDialog=${() => openExportDialog()}></exportviewedit-element>`, document.getElementById("panelSelected"));
            primaryMouseTool = "select";
            EditorCameraControl.allowLeftMousePan = false;
            const rectEditor = canvas.findEditor(EditorName.RECT_EDIT) as EditorRectEdit;
            if (rectEditor) rectEditor.setTarget(target);
            canvas.enterEditors(EditorName.CAMERA_CONTROL, EditorName.RECT_EDIT);
            setActiveTool("buttonChipExportView");
        }, () => {
            isExportViewSelected = false;
            const rectEditor = canvas.findEditor(EditorName.RECT_EDIT) as EditorRectEdit;
            if (rectEditor) rectEditor.setTarget(null);
            render(html``, document.getElementById("panelSelected"));
            enterBaseEditors();
            restorePrimaryToolHighlight();
        });
    }

    private refresh() {
        const editMode = this.getEditMode();
        const hasSelectedAnnotation = this.hasSelectedAnnotation();
        const showCreateAnnotation = this.documentReady && editorLayoutMedia.matches && !!this.chipContent && !hasSelectedAnnotation;
        const canCreate = showCreateAnnotation && this.userId > 0;
        const highlightCreateAnnotation = showCreateAnnotation && this.hasScratchData();
        const selectElement = document.querySelector('select-element') as SelectElement;
        if (selectElement) {
            selectElement.canvas = canvas;
            selectElement.userId = this.userId;
            selectElement.titleValue = this.annotationTitleDraft;
            selectElement.editMode = editMode;
            selectElement.creatingFromScratch = this.isScratchDocument();
            selectElement.dirty = this.documentDirty;
            selectElement.showCreateAnnotation = showCreateAnnotation;
            selectElement.canCreateAnnotation = canCreate;
            selectElement.highlightCreateAnnotation = highlightCreateAnnotation;
            selectElement.getCreateAnnotationData = () => this.getNewAnnotationData();
            selectElement.onAnnotationChanged = (title: string) => this.onAnnotationTitleChanged(title);
            selectElement.onAnnotationSaved = (snapshot: string) => {
                this.documentBaselineSnapshot = snapshot;
                this.updateDocumentDirtyState();
            };
            selectElement.onAnnotationCreated = (created?: Annotation, data?: AnnotationData) => {
                if (created && created.aid > 0 && data) {
                    this.promotedAnnotationData.set(created.aid, data);
                }
            };
        }
        render(html`
            <title-element 
                .canvas="${canvas}"
                .chipContent="${this.chipContent}"
                .annotation="${this.annotation}"
                .onOpenRecentUpdates=${() => selectElement?.openRecentUpdates?.()}
                .onUserChange=${(userId: number, userName: string) => this.onUserChange(userId, userName)}
            ></title-element>
        `, document.getElementById("annotationTitle"));
        const titleElement = document.querySelector("title-element") as HTMLElement & { updateComplete?: Promise<unknown> };
        if (titleElement && titleElement.updateComplete) titleElement.updateComplete.then(updateHistoryButtons);
        this.applyEditMode();
        this.updateDocumentDirtyState(false);
        syncExportActionButton();
        currentExportTitleProvider = () => this.annotationTitleDraft || this.annotation?.title || this.chipContent?.listname || this.chipContent?.name || "";
    }

    private onUserChange(userId: number, userName: string) {
        commentsPanel.setUser(userId, userName);
        if (this.userId === userId && this.userName === userName) return;
        this.userId = userId;
        this.userName = userName;
        this.refresh();
    }

    onSelectChip(chip: Chip) {
        this.documentEpoch++;
        this.documentReady = false;
        this.chip = chip;
        this.chipContent = null;
        this.annotation = null;
        this.annotationTitleDraft = '';
        this.pendingSharedFocus = null;
        this.initialCameraAppliedAid = 0;
        workspaceMode = "annotate";
        canvas.getElement().focus({preventScroll: true});
        annotationHistory.reset();
        this.markDocumentClean(false);
        this.refresh();
        Selection.deselectAny();
        enterBaseEditors();
    }

    onSelectChipContent(chipContent: ChipContent, sharedFocus?: SharedChipFocus) {
        this.documentEpoch++;
        this.chipContent = chipContent;
        this.annotationTitleDraft = '';
        this.pendingSharedFocus = sharedFocus || null;
        this.initialCameraAppliedAid = 0;
        workspaceMode = "annotate";
        this.refresh();
        canvas.loadChip(chipContent);
        canvas.loadData(AnnotationData.dummy());
        if (sharedFocus) canvas.focusAABB(sharedFocus.bounds, sharedFocus.padding);
        annotationHistory.reset();
        this.markDocumentClean();
        Selection.deselectAny();
        enterBaseEditors();
        canvas.requestRender();
    }

    private openAddChipBrowser() {
        if (!isEditingEnabled || workspaceMode !== "chip") return;
        const selectElement = document.querySelector("select-element") as SelectElement | null;
        if (!selectElement) return;
        selectElement.openChipBrowser({
            title: "Add Chip",
            subtitle: "Filter the complete chip catalog, then click a row to add it to the canvas.",
            onSelect: chip => {
                void this.addChipFromBrowser(chip);
            },
        });
    }

    private async addChipFromBrowser(chip: Chip): Promise<void> {
        if (!chip) return;
        const epoch = this.documentEpoch;
        try {
            const chipContent = await SelectElement.fetchChipDetail(chip);
            if (epoch !== this.documentEpoch || !isEditingEnabled || workspaceMode !== "chip") return;
            const pos = canvas.computeNextChipPosition();
            const node = annotationHistory.addChipNode(canvas, chipContent, new ChipTransform(pos.x, pos.y));
            if (!canvas.getViewport().worldProjection.localAABBInScreen(node.getWorldAABB())) {
                canvas.fitAll();
            }
            syncChipFocusState();
            this.updateDocumentDirtyState();
            canvas.requestRender();
            notifyToast(`Added ${chip.listname || chip.name}`, "success");
        } catch (error) {
            console.warn(`Could not load chip data for ${chip.name}`, error);
            notifyToast(`Could not load chip data for ${chip.name}`, "warning");
        }
    }

    onSelectAnnotation(annotation: Annotation, data: AnnotationData, focus: boolean = false) {
        const epoch = ++this.documentEpoch;
        this.documentReady = false;
        this.documentBaselineSnapshot = '';
        canvas.interruptDrag();
        (canvas.findEditor(EditorName.SELECT) as EditorSelect).resetPickCycle();
        activeCameraTransaction = null;
        activeExportViewTransaction = null;
        const previousAnnotationId = this.annotation ? this.annotation.aid : 0;
        const nextAid = annotation ? annotation.aid : 0;
        const switchingAid = nextAid !== previousAnnotationId;
        const isRealAnnotation = nextAid > 0;
        const promotedData = isRealAnnotation
            ? this.promotedAnnotationData.get(nextAid)
            : null;
        const sharedFocusToApply = isRealAnnotation ? this.pendingSharedFocus : null;
        if (isRealAnnotation) this.pendingSharedFocus = null;
        this.annotation = annotation;
        this.annotationTitleDraft = annotation ? (annotation.title || '') : '';
        workspaceMode = "annotate";
        if (isRealAnnotation && switchingAid && !this.ownsCurrentAnnotation()) {
            primaryMouseTool = "pan";
            primaryMouseToolSelectedByUser = false;
        }

        const dataToLoad = isRealAnnotation
            ? (promotedData || data)
            : AnnotationData.dummy();
        if (promotedData) {
            this.promotedAnnotationData.delete(nextAid);
        }

        const selectElement = document.querySelector("select-element") as SelectElement | null;
        const chipMap = new Map<string, ChipContent>();
        if (this.chipContent) chipMap.set(this.chipContent.name, this.chipContent);
        const missingChipNames: string[] = [];
        for (const entry of dataToLoad?.chips || []) {
            if (chipMap.has(entry.chip)) continue;
            const cached = selectElement?.getCachedChipContent(entry.chip);
            if (cached) chipMap.set(entry.chip, cached);
            else missingChipNames.push(entry.chip);
        }

        if (!isRealAnnotation && this.chipContent) canvas.loadChip(this.chipContent);
        const applyCameraAndFinish = () => {
            const hasLoadedRealContent = isRealAnnotation
                && !!(dataToLoad && (
                    (dataToLoad.chips && dataToLoad.chips.length > 0)
                    || dataToLoad.camera
                ));
            if (promotedData) {
                this.initialCameraAppliedAid = nextAid;
            } else if (focus) {
                if (!canvas.focusData() && !canvas.focusCamera()) {
                    canvas.fitAll();
                }
                if (isRealAnnotation) this.initialCameraAppliedAid = nextAid;
            } else if (sharedFocusToApply) {
                canvas.focusAABB(sharedFocusToApply.bounds, sharedFocusToApply.padding);
                this.initialCameraAppliedAid = nextAid;
            } else if (switchingAid && !isRealAnnotation) {
                this.initialCameraAppliedAid = 0;
                if (!this.pendingSharedFocus) {
                    canvas.fitAll();
                }
            } else if (isRealAnnotation && (switchingAid || (hasLoadedRealContent && this.initialCameraAppliedAid !== nextAid))) {
                if (!canvas.focusCamera()) {
                    canvas.fitAll();
                }
                if (hasLoadedRealContent) {
                    this.initialCameraAppliedAid = nextAid;
                }
            }

            annotationHistory.reset();

            Selection.deselectAny();
            enterBaseEditors();
            canvas.requestRender();
            this.refresh();
            this.markDocumentClean();
        };

        const install = (missing: string[]) => {
            if (epoch !== this.documentEpoch) return;
            this.documentReady = !isRealAnnotation || (!!dataToLoad?.chips?.length && !missing.length);
            const visible = this.documentReady ? dataToLoad : dataToLoad && {
                ...dataToLoad, chips: (dataToLoad.chips || []).filter(entry => chipMap.has(entry.chip)), exportView: undefined,
            };
            canvas.loadData(visible?.chips?.length ? visible : AnnotationData.dummy(), chipMap, this.chipContent?.name, true);
            applyCameraAndFinish();
            if (!this.documentReady) {
                const cause = missing.length ? 'Missing chips: ' + missing.join(', ') : 'Annotation content unavailable';
                notifyToast(cause + '. Read only. Reopen to retry.', 'warning');
            }
        };
        if (!missingChipNames.length || !selectElement) {
            install(missingChipNames);
            return;
        }
        // No editable partial board: install the resolved scene exactly once.
        annotationHistory.reset();
        Selection.deselectAny();
        this.refresh();
        canvas.loadData(AnnotationData.dummy(), chipMap, this.chipContent?.name, true);
        void resolveResources(missingChipNames, name => selectElement.fetchChipContentByName(name))
            .then(({resources, missing}) => {
                if (epoch !== this.documentEpoch) return;
                resources.forEach((content, name) => chipMap.set(name, content));
                install(missing);
            });
    }

    onDetachDeletedAnnotation(scratch: Annotation) {
        this.documentReady = true;
        this.documentEpoch++;
        this.annotation = scratch;
        this.annotationTitleDraft = '';
        this.initialCameraAppliedAid = 0;
        workspaceMode = "annotate";
        Selection.deselectAny();
        enterBaseEditors();
        canvas.requestRender();
        this.markDocumentClean(false);
        this.refresh();
    }

    private confirmDiscardCurrentDocument(): boolean {
        this.updateDocumentDirtyState(false);
        if (!this.documentDirty) return true;
        return window.confirm("Discard unsaved changes?");
    }

    private markDocumentClean(refresh: boolean = true) {
        this.documentBaselineSnapshot = this.createDocumentSnapshot();
        const changed = this.documentDirty;
        this.documentDirty = false;
        const nextScratch = this.hasScratchData();
        const scratchChanged = this.scratchHasData !== nextScratch;
        this.scratchHasData = nextScratch;
        if (refresh && (changed || scratchChanged)) this.refresh();
    }

    private updateDocumentDirtyState(refresh: boolean = true) {
        const next = this.hasDocumentChanges();
        const nextScratch = this.hasScratchData();
        const dirtyChanged = this.documentDirty !== next;
        const scratchChanged = this.scratchHasData !== nextScratch;
        if (!dirtyChanged && !scratchChanged) return;
        this.documentDirty = next;
        this.scratchHasData = nextScratch;
        if (refresh) this.refresh();
    }

    private hasScratchData(): boolean {
        if (!this.isScratchDocument() || !canvas) return false;
        if (canvas.getNodes().length > 1) return true;
        const activeNode = canvas.getActiveNode();
        if (activeNode) {
            const box = activeNode.getWorldAABB();
            if (activeNode.transform.rotation !== 0
                || activeNode.transform.flipX
                || activeNode.fixed
                || !activeNode.listed
                || Math.abs(activeNode.transform.scale - 1) > 1e-6
                || Math.abs(box.x1) > 1e-6
                || Math.abs(box.y1) > 1e-6) {
                return true;
            }
        }
        if (canvas.getCameraRect() || canvas.getExportRect()) return true;
        const pendingItem = Selection.pendingCreation();
        return canvas.env.polylines.some(item => item !== pendingItem)
            || canvas.env.allMasks.some(item => item !== pendingItem)
            || canvas.env.texts.some(item => item !== pendingItem);
    }

    private hasDocumentChanges(): boolean {
        if (!this.documentReady || !this.documentBaselineSnapshot) return false;
        return this.createDocumentSnapshot() !== this.documentBaselineSnapshot;
    }

    private createDocumentSnapshot(): string {
        if (!this.annotation || !canvas) return "";
        return documentSnapshot(this.getCurrentAnnotationTitle(), canvas.save());
    }

    private getCurrentAnnotationTitle(): string {
        const title = this.annotationTitleDraft !== undefined && this.annotationTitleDraft !== null
            ? this.annotationTitleDraft
            : (this.annotation ? this.annotation.title : "");
        return (title || "").trim();
    }

    private onAnnotationTitleChanged(title: string) {
        this.annotationTitleDraft = title;
        this.updateDocumentDirtyState();
    }
}

new App().start();

let toastTimeout: number = undefined;
let toastHideTimeout: number = undefined;
function showToast(detail: ToastDetail) {
    if (toastTimeout) clearTimeout(toastTimeout);
    if (toastHideTimeout) clearTimeout(toastHideTimeout);

    let element = document.getElementById("toast");
    if (element) {
        element.classList.remove("hiding");
        element.classList.remove("toast-saving", "toast-success", "toast-copied", "toast-pasted", "toast-warning", "toast-error");
        element.classList.add(`toast-${detail.kind}`);
        element.classList.add("visible");
        element.innerText = detail.message;
        element.style.display = "block";
        if (detail.kind === "saving") return;
        toastTimeout = setTimeout(() => {
            element.classList.remove("visible");
            element.classList.add("hiding");
            toastHideTimeout = setTimeout(() => {
                element.classList.remove("hiding");
                element.innerText = "";
                element.style.display = "none";
            }, 300);
        }, 2000);
    }
}

window.addEventListener("chipannotation-toast", (ev: Event) => {
    const custom = ev as CustomEvent<ToastDetail>;
    if (custom.detail) {
        showToast(custom.detail);
    }
});

function interceptKeys(evt: KeyboardEvent) {
    // @ts-ignore
    evt = evt || window.event; // IE support
    let ctrlDown = evt.ctrlKey || evt.metaKey; // Mac support

    // Check for Alt+Gr (http://en.wikipedia.org/wiki/AltGr_key)
    if (ctrlDown && evt.altKey) return true;

    if (evt.key === "Escape") {
        const flyout = document.getElementById("exportViewFlyout");
        if (flyout && !flyout.hidden) {
            closeExportViewFlyout();
            evt.preventDefault();
            return false;
        }
    }

    // Save remains available while editing the annotation title.
    if (ctrlDown && evt.key.toLowerCase() === 's') {
        const picker = document.querySelector('select-element') as SelectElement;
        if (picker?.editMode !== 'update') return true;
        evt.preventDefault();
        picker.uploadAnnotation();
        return false;
    }

    if (evt.target !== document.body && evt.target !== document.getElementById("canvas2d")) {
        return true;
    }

    if (!ctrlDown && !evt.altKey) {
        const key = evt.key.toLowerCase();
        if (isEditingEnabled && workspaceMode === "chip") {
            const chipToolByKey: Record<string, string> = {
                "3": "buttonChipCamera",
                "4": "buttonCreateMaskPolyline",
                "5": "buttonCreateMaskRect",
                "6": "buttonChipExportView",
            };
            const chipButtonId = chipToolByKey[key];
            const chipBtn = chipButtonId ? document.getElementById(chipButtonId) as HTMLButtonElement : null;
            if (chipBtn && !chipBtn.disabled) {
                evt.preventDefault();
                chipBtn.click();
                return false;
            }
        }
        const toolButtonByKey: Record<string, string> = {
            "1": "buttonSelect",
            "2": "buttonPan",
            "3": "buttonCreatePolyline",
            "4": "buttonCreateRect",
            "5": "buttonCreateText",
        };
        const buttonId = toolButtonByKey[key];
        const button = buttonId ? document.getElementById(buttonId) as HTMLButtonElement : null;
        const primaryToolAvailable = buttonId === "buttonPan" || (buttonId === "buttonSelect" && isSelectionEnabled);
        const createToolAvailable = isEditingEnabled && workspaceMode === "annotate";
        if (button && !button.disabled && (primaryToolAvailable || createToolAvailable)) {
            evt.preventDefault();
            button.click();
            return false;
        }
    }

    if (ctrlDown && !evt.shiftKey && evt.key.toLowerCase() === 'a') {
        if (!isSelectionEnabled) return true;
        if (workspaceMode === "chip") {
            if (!isEditingEnabled) return true;
            evt.preventDefault();
            selectAllMasks();
            return false;
        }
        if (workspaceMode !== "annotate") return true;
        evt.preventDefault();
        selectAllAnnotations();
        return false;
    }

    // Check for undo/redo
    if (ctrlDown && evt.key.toLowerCase() === 'z' && !evt.shiftKey) {
        if (!isEditingEnabled) return true;
        evt.preventDefault();
        canvas.interruptDrag();
        annotationHistory.undo(canvas);
        return false;
    }
    else if ((ctrlDown && evt.key.toLowerCase() === 'z' && evt.shiftKey) || (ctrlDown && evt.key.toLowerCase() === 'y')) {
        if (!isEditingEnabled) return true;
        evt.preventDefault();
        canvas.interruptDrag();
        annotationHistory.redo(canvas);
        return false;
    }

    // Check for ctrl+c, v and x
    else if (ctrlDown && evt.key.toLowerCase() === 'c') return copySelection(false);
    else if (ctrlDown && evt.key.toLowerCase() === 'v') return ctrlV();
    else if (ctrlDown && evt.key.toLowerCase() === 'x') return copySelection(true);

    // Otherwise allow
    return true;
}

function selectAllAnnotations() {
    const selected = Selection.getSelected();
    if (selected.type === SelectType.POLYLINE_CREATE || selected.type === SelectType.TEXT_CREATE) {
        Selection.deselect(selected.type);
    }
    primaryMouseTool = "select";
    const items: (DrawablePolyline | DrawableText)[] = isEditingEnabled
        ? [...canvas.env.polylines, ...canvas.env.texts]
        : [...canvas.env.polylines];
    if (items.length === 0) {
        Selection.deselectAny();
    } else if (items.length === 1) {
        if (items[0] instanceof DrawablePolyline) Selection.select(SelectType.POLYLINE, items[0]);
        else Selection.select(SelectType.TEXT, items[0]);
    } else {
        Selection.select(SelectType.MULTIPLE, items);
    }
    canvas.requestOverlayRender();
}

function selectAllMasks() {
    const selected = Selection.getSelected();
    if (selected.type === SelectType.POLYLINE_CREATE || selected.type === SelectType.TEXT_CREATE) {
        Selection.deselect(selected.type);
    }
    primaryMouseTool = "select";
    const items = [...canvas.env.masks];
    if (items.length === 0) {
        Selection.deselectAny();
    } else if (items.length === 1) {
        Selection.select(SelectType.POLYLINE, items[0]);
    } else {
        Selection.select(SelectType.MULTIPLE, items);
    }
    canvas.requestOverlayRender();
}

interface CopyFormat {
    ty: string;
    version: string;
    dataVersion?: number;
    polylines: DrawablePolylinePack[],
    texts: DrawableTextPack[],
}

interface MaskCopyFormat {
    ty: string;
    version: string;
    masks: AnnotationMask[];
}

const COPY_TY = "ChipAnnotationViewer Copy";
const COPY_MASK_TY = "ChipAnnotationViewer Mask Copy";
const COPY_VERSION = packageJson.version;

function isValidCopy(c: unknown): c is CopyFormat {
    return c !== null && c !== undefined
        && typeof (c as CopyFormat).ty === 'string'
        && typeof (c as CopyFormat).version === 'string'
        && (c as CopyFormat).ty === COPY_TY
        && Array.isArray((c as CopyFormat).polylines)
        && Array.isArray((c as CopyFormat).texts);
}

function isValidMaskCopy(c: unknown): c is MaskCopyFormat {
    return c !== null && c !== undefined
        && typeof (c as MaskCopyFormat).ty === 'string'
        && typeof (c as MaskCopyFormat).version === 'string'
        && (c as MaskCopyFormat).ty === COPY_MASK_TY
        && Array.isArray((c as MaskCopyFormat).masks);
}

const defaultCopy: CopyFormat = {
    ty: COPY_TY,
    version: COPY_VERSION,
    dataVersion: ANNOTATION_DATA_VERSION,
    polylines: [],
    texts: [],
};

function generateCopyData(selected: { item: Drawable | Drawable[]; type: SelectType }) {
    let polylines: DrawablePolyline[] = [];
    let texts: DrawableText[] = [];
    switch (selected.type) {
        case SelectType.POLYLINE:
            if (!isMaskDrawable(selected.item)) polylines.push(selected.item as DrawablePolyline);
            break;
        case SelectType.TEXT:
            texts.push(selected.item as DrawableText);
            break;
        case SelectType.MULTIPLE:
            let array = selected.item as (Drawable & EditablePick)[];
            for (let drawable of array) {
                if (drawable.pickType === SelectType.TEXT) {
                    texts.push(drawable as DrawableText);
                }
                if (drawable.pickType === SelectType.POLYLINE && !isMaskDrawable(drawable)) {
                    polylines.push(drawable as DrawablePolyline);
                }
            }
            break;
    }

    let obj = Object.assign({}, defaultCopy);
    obj.polylines = polylines.map(polyline => polyline.pack());
    obj.texts = texts.map(text => text.pack());

    return obj;
}

function collectSelectedMasks(selected: { item: unknown; type: SelectType }): DrawablePolyline[] {
    if (selected.type === SelectType.POLYLINE && isMaskDrawable(selected.item)) {
        return [selected.item];
    }
    if (selected.type === SelectType.MULTIPLE && Array.isArray(selected.item)) {
        return selected.item.filter(isMaskDrawable);
    }
    return [];
}

function generateMaskCopyData(masks: DrawablePolyline[]): MaskCopyFormat {
    return {
        ty: COPY_MASK_TY,
        version: COPY_VERSION,
        masks: masks.map(mask => ({
            points: mask.getPoints().map(pt => ({ x: pt.x, y: pt.y })),
        })),
    };
}

function copySelection(cut: boolean): boolean {
    if (cut && !isEditingEnabled) return true;
    const selected = Selection.getSelected();
    if (!selected.type || selected.type === SelectType.CHIP || selected.type === SelectType.CAMERA || selected.type === SelectType.EXPORT_VIEW) return false;
    if (![SelectType.POLYLINE, SelectType.TEXT, SelectType.MULTIPLE].includes(selected.type)) return false;
    const maskMode = workspaceMode === "chip";
    const items = maskMode ? collectSelectedMasks(selected)
        : Array.isArray(selected.item) ? selected.item : [selected.item];
    if (!items.length) return false;
    const serialize = () => JSON.stringify(maskMode
        ? generateMaskCopyData(items as DrawablePolyline[])
        : generateCopyData(selected as { item: Drawable | Drawable[]; type: SelectType }));
    const text = serialize();
    const failed = () => notifyToast("Clipboard write failed", "warning");
    if (!navigator.clipboard) {
        failed();
        return false;
    }
    navigator.clipboard.writeText(text).then(() => {
        // An async clipboard failure or a changed selection must never delete geometry.
        if (cut && isEditingEnabled && selected.item === Selection.getSelected().item && text === serialize()) {
            annotationHistory.removeDrawables(canvas, items as Drawable[], maskMode ? "mask.cut" : "selection.cut");
            Selection.deselectAny();
            canvas.requestRender();
            notifyToast("Cut", "warning");
        } else notifyToast("Copied", "copied");
    }).catch(failed);
    return false;
}

function ctrlV() {
    if (!isEditingEnabled) return true;

    const failed = () => notifyToast("Could not paste from clipboard", "warning");
    if (!navigator.clipboard) {
        failed();
        return false;
    }
    const target = canvas.env.scene.data;
    navigator.clipboard.readText().then(str => {
        if (!isEditingEnabled || target !== canvas.env.scene.data) return;
        let c: unknown = undefined;
        try {
            c = JSON.parse(str);
        } catch (e) {
        }
        if (workspaceMode === "chip") {
            const focusedChip = getFocusedMaskChipNode() || canvas.getActiveNode();
            if (c && isValidMaskCopy(c) && focusedChip) {
                const newMasks: DrawablePolyline[] = [];
                for (const entry of c.masks) {
                    if (!entry || !Array.isArray(entry.points) || entry.points.length < 3) continue;
                    const points: Point[] = [];
                    for (const pt of entry.points) {
                        const x = Number(pt?.x);
                        const y = Number(pt?.y);
                        if (Number.isFinite(x) && Number.isFinite(y)) points.push(new Point(x, y));
                    }
                    if (points.length >= 3) {
                        newMasks.push(createMaskPolyline(points, focusedChip.id));
                    }
                }
                if (newMasks.length > 0) {
                    annotationHistory.addDrawables(canvas, newMasks, "mask.paste");
                    notifyToast("Pasted", "pasted");
                }
            }
            return;
        }
        if (workspaceMode !== "annotate") return;
        if (c && isValidCopy(c)) {
            const activeNode = canvas.getActiveNode();
            const data = upgradeAnnotationData({
                version: c.dataVersion,
                polylines: c.polylines,
                texts: c.texts,
            }, {
                chipScale: activeNode ? activeNode.chipScale : undefined,
                chipName: activeNode ? activeNode.chip.name : undefined,
            });
            let newDrawables: Drawable[] = [];

            for (let polyline of data.polylines) {
                let created = new DrawablePolyline(polyline);
                newDrawables.push(created);
            }
            for (let text of data.texts) {
                let created = new DrawableText(text);
                newDrawables.push(created);
            }
            annotationHistory.addDrawables(canvas, newDrawables, "selection.paste");
            notifyToast("Pasted", "pasted");
        }
    }).catch(failed);

    return false;
}
document.body.addEventListener("keydown", interceptKeys);
