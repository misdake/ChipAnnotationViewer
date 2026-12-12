import {Canvas} from "../Canvas";
import {BoardViewport} from "../scene/BoardViewport";
import {Renderer} from "../Renderer";
import {MouseListener} from "../MouseListener";
import {KeyboardListener} from "../KeyboardListener";
import {EditorName} from "./EditorName";
import {Env} from "../Env";

export enum UsageType {
    NONE,
    MOUSE,
    KEYBOARD,
    _LAST
}

export interface Usage {
    content: string;
    type: UsageType;
}

export abstract class Editor {

    public readonly name: EditorName;

    protected readonly canvas: Canvas;
    protected readonly viewport: BoardViewport;

    protected _mouseListener?: MouseListener = null;
    protected _keyboardListener?: KeyboardListener = null;
    get mouseListener(): MouseListener {
        return this._mouseListener;
    }
    get keyboardListener(): KeyboardListener {
        return this._keyboardListener;
    }

    protected constructor(name: EditorName, canvas: Canvas) {
        this.name = name;
        this.canvas = canvas;
        this.viewport = canvas.getViewport();
    }

    public static usage(content: string, type: UsageType = UsageType.NONE): Usage {
        return {content: content, type: type};
    }
    public abstract usages(): Usage[];

    public interruptDrag(env: Env): void {
        // Commit the gesture and replace listeners holding mouse-down state.
        this.exit(env);
        this.enter(env);
    }

    public resetRuntimeState(): void {
        this._mouseListener = null;
        this._keyboardListener = null;
    }

    public abstract enter(env: Env): void;

    public abstract exit(env: Env): void;

    public abstract render(env: Env, renderer: Renderer): void;

}
