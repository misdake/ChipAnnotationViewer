import {Canvas} from "../Canvas";
import {Projection2D} from "../scene/Projection2D";
import {Renderer} from "../Renderer";

export interface Drawable {

    render(canvas: Canvas, renderer: Renderer, projection: Projection2D): void;

}