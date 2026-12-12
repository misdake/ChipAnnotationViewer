export interface RenderOptions {
    readonly annotationAlpha: number;
    readonly showAnnotations: boolean;
    readonly maskDisplayMode: 'clip' | 'edit';
    readonly focusedMaskNodeId: string | null;
    readonly maskOutsideAlpha: number;
}

export const DEFAULT_RENDER_OPTIONS: RenderOptions = {
    annotationAlpha: 1,
    showAnnotations: true,
    maskDisplayMode: 'clip',
    focusedMaskNodeId: null,
    maskOutsideAlpha: 0.35,
};
