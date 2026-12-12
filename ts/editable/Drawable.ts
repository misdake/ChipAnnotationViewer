import {Projection2D} from "../scene/Projection2D";
import {Renderer, RenderOptions} from "../Renderer";

export interface Drawable {

    render(renderer: Renderer, projection: Projection2D, options?: RenderOptions): void;

}