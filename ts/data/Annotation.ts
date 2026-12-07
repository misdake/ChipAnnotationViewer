import { DrawablePolylinePack } from '../editable/DrawablePolyline';
import { DrawableTextPack } from '../editable/DrawableText';
import { QuarterTurn } from '../scene/ChipTransform';
import { ANNOTATION_DATA_VERSION } from './AnnotationVersion';

export { ANNOTATION_DATA_VERSION };

export interface AnnotationChipInstance {
    chip: string;
    x: number;
    y: number;
    rotation: QuarterTurn;
    flipX?: boolean;
    fixed?: boolean;
    w?: number;
    h?: number;
}

export interface AnnotationCameraRect {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
}

export class Annotation {
    aid: number; //key
    title: string;

    //relation
    chips: string[];
    userId: number; //GitHub userId
    userName: string; //GitHub userName (display only)

    createTime: number;
    updateTime: number;

    //listchip may include the full content inline; selection then needs no extra request
    version?: number;
    content?: AnnotationContentPayload;
}

export class AnnotationContent {
    aid: number;
    version: number; //Server-side content format version.

    content: AnnotationContentPayload;
}

export type AnnotationContentPayload = AnnotationData | Record<string, unknown>;

export class AnnotationData {
    version: number = ANNOTATION_DATA_VERSION;
    chips: AnnotationChipInstance[] = [];
    camera?: AnnotationCameraRect;
    polylines: DrawablePolylinePack[];
    texts: DrawableTextPack[];

    static dummy(chips: AnnotationChipInstance[] = []): AnnotationData {
        let r = new AnnotationData();
        r.chips = chips.map(entry => ({ ...entry }));
        r.polylines = [];
        r.texts = [];
        return r;
    }
}
