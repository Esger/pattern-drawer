import { inject } from 'aurelia-framework';
import { AbstractDrawService } from 'services/abstract-draw-service'
import { ShapeService } from 'services/shape-service';
import { EventAggregator } from 'aurelia-event-aggregator';
@inject(EventAggregator, ShapeService)
export class DrawService extends AbstractDrawService {
    _drawTool;
    _drawSettings = {};
    _shape; // the line that is being drawn

    constructor(eventAggregator, shapeService) {
        super(eventAggregator, shapeService);
        this._eraseSubscription = this._eventAggregator.subscribe('erase', _ => this._isActive() && this._erase());
        this._undoSubscribe = this._eventAggregator.subscribe('undo', _ => this._isActive() && this._shapeService.undo());
    }

    detached() {
        this._eraseSubscription.dispose();
        this._undoSubscribe.dispose();
    }

    _isActive() {
        return !!this._drawTool && paper.tool === this._drawTool;
    }

    draw(drawSettings) {
        this._drawSettings = drawSettings;
        this._drawTool = this._drawTool || new paper.Tool();
        this._drawTool.activate();

        this._drawTool.onMouseDown = (event) => {
            this._updateGridAfterResize();
            this._shape = {
                type: 'draw',
                paths: this._flatGrid.map(_ => new paper.Path({
                    strokeColor: this._drawSettings.lineColor,
                    strokeWidth: this._drawSettings.lineWidth,
                    strokeCap: 'round'
                })),
                grid: this._flatGrid,
                center: this._gridCenter
            };
            this._shapeService.add(this._shape);
            this._shapeService.recordNew(this._shape);
            this._addPoint(event.point);
        }

        this._drawTool.onMouseDrag = (event) => {
            if (this._shape) this._addPoint(event.point);
        }

        this._drawTool.onMouseUp = (event) => {
            if (!this._shape) return;
            if (this._shape.paths[0].segments.length > 1) this._simplify(this._shape);
            else this._shapeService.remove(this._shape);
            this._shape = undefined;
        }
    }

    _addPoint(point) {
        const { paths, grid, center } = this._shape;
        paths.forEach((path, index) => path.add(this._toGridPoint(point, grid[index], center)));
    }

    // simplify one copy and derive the others, so all copies have the same points
    _simplify(shape) {
        const [firstPath, ...otherPaths] = shape.paths;
        firstPath.simplify();
        const segments = firstPath.segments.map(({ point, handleIn, handleOut }) => ({
            point: this._fromGridPoint(point, shape.grid[0], shape.center),
            handlesIn: this._shapeService.getVectors({ shape, copy: 0 }, handleIn),
            handlesOut: this._shapeService.getVectors({ shape, copy: 0 }, handleOut)
        }));
        otherPaths.forEach((path, index) => {
            const copy = index + 1;
            path.segments = segments.map(({ point, handlesIn, handlesOut }) => new paper.Segment(
                this._toGridPoint(point, shape.grid[copy], shape.center), handlesIn[copy], handlesOut[copy]
            ));
        });
    }
}
