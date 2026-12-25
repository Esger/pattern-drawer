import { inject } from 'aurelia-framework';
import { AbstractDrawService } from 'services/abstract-draw-service'
import { ShapeService } from 'services/shape-service';
import { EventAggregator } from 'aurelia-event-aggregator';
@inject(EventAggregator, ShapeService)
export class PenService extends AbstractDrawService {
    _penTool;
    _penSettings = {};
    _current; // { shape, copy }; copy is the index of the path under the cursor
    _previews = [];
    _dragPart; // which handles to set while dragging: 'both', 'out' or 'close'

    constructor(eventAggregator, shapeService) {
        super(eventAggregator, shapeService);
        this._eraseSubscription = this._eventAggregator.subscribe('erase', _ => this._isActive() && this._erase());
        this._undoSubscription = this._eventAggregator.subscribe('undo', _ => this._isActive() && this._undo());
    }

    detached() {
        this._eraseSubscription.dispose();
        this._undoSubscription.dispose();
    }

    _isActive() {
        return !!this._penTool && paper.tool === this._penTool;
    }

    pen(penSettings) {
        this.finish();
        this._penSettings = penSettings;

        this._penTool = this._penTool || new paper.Tool();
        // the pen is interrupted while cmd / ctrl is held to select
        this._penTool.onActivate = _ => this._resume();
        this._penTool.onDeactivate = _ => {
            this._clearPreviews();
            this._highlight();
        };
        this._penTool.activate();
        this._penTool.onMouseDown = event => this._mouseDown(event);
        this._penTool.onMouseDrag = event => this._mouseDrag(event);
        this._penTool.onMouseMove = event => this._mouseMove(event);
        this._penTool.onMouseUp = _ => {
            if (this._dragPart === 'close') this.finish();
            this._dragPart = undefined;
        };
        this._penTool.onKeyDown = event => {
            if (this._current && ['escape', 'enter'].includes(event.key)) this.finish();
        };
    }

    _resume() {
        if (!this._current) return;
        if (this._shapeService.includes(this._current.shape)) this._highlight(this._currentPath(), true);
        else this._current = undefined;
    }

    // stop adding points to the current shape
    finish() {
        this._clearPreviews();
        this._highlight();
        if (!this._current) return;
        const shape = this._current.shape;
        this._current = undefined;
        if (shape.paths[0].segments.length < 2) this._shapeService.remove(shape);
    }

    _mouseDown(event) {
        const tolerance = this._isTouch(event) ? 20 : 8;
        const isNear = segment => segment.point.getDistance(event.point) <= tolerance;
        // otherwise enter would click the last used button
        document.activeElement?.blur();
        this._clearPreviews();
        this._dragged = false;

        if (!this._current) {
            const end = this._findEnd(event.point, tolerance);
            if (end) {
                this._shapeService.recordChange([end.shape]);
                // new points are always added after the last one
                if (end.isFirst) end.shape.paths.forEach(path => path.reverse());
                this._current = { shape: end.shape, copy: end.copy };
                this._dragPart = 'out';
            } else {
                this._startShape(event.point);
                this._addPoint(event.point);
            }
        } else {
            const path = this._currentPath();
            const canClose = path.segments.length > 2 || path.segments.length === 2 && path.hasHandles();
            if (canClose && isNear(path.firstSegment)) {
                this._current.shape.paths.forEach(path => path.closed = true);
                this._dragPart = 'close';
            } else if (isNear(path.lastSegment)) {
                this.finish();
                return;
            } else {
                this._addPoint(event.point);
            }
        }
        this._highlight(this._currentPath(), true);
    }

    _mouseDrag(event) {
        if (!this._current || !this._dragPart) return;
        const closing = this._dragPart === 'close';
        const getSegment = path => closing ? path.firstSegment : path.lastSegment;
        const { shape, copy } = this._current;
        const handle = event.point.subtract(getSegment(this._currentPath()).point);
        // ignore the small movements of a click
        if (!this._dragged && handle.length < (this._isTouch(event) ? 10 : 4)) return;
        this._dragged = true;

        const rotatedHandles = this._shapeService.getVectors({ shape, copy }, handle);
        shape.paths.forEach((path, index) => {
            const segment = getSegment(path);
            const rotatedHandle = rotatedHandles[index];
            if (!closing) segment.handleOut = rotatedHandle;
            if (this._dragPart !== 'out') segment.handleIn = rotatedHandle.multiply(-1);
        });
        this._highlight(this._currentPath(), true);
    }

    _mouseMove(event) {
        if (this._isTouch(event)) return;
        // paper also tracks the mouse over the menu
        if (event.event.target !== paper.view.element) {
            this._clearPreviews();
            return;
        }
        if (this._current) {
            this._showPreviews(event.point);
        } else {
            const end = this._findEnd(event.point, 8);
            this._highlight(end?.shape.paths[end.copy]);
        }
    }

    _isTouch(event) {
        return event.event.type.startsWith('touch');
    }

    _currentPath() {
        return this._current.shape.paths[this._current.copy];
    }

    _makePath(options) {
        return new paper.Path({
            strokeColor: this._penSettings.lineColor,
            strokeWidth: this._penSettings.lineWidth,
            strokeCap: 'round',
            strokeJoin: 'round',
            ...options
        });
    }

    _startShape(point) {
        this._updateGridAfterResize();
        const shape = {
            type: 'pen',
            paths: this._flatGrid.map(_ => this._makePath()),
            grid: this._flatGrid,
            center: this._gridCenter
        };
        // the copy that is neither moved nor rotated
        const copy = shape.grid.findIndex(offset => this._toGridPoint(point, offset, shape.center).isClose(point, .01));
        this._shapeService.add(shape);
        this._shapeService.recordNew(shape);
        this._current = { shape, copy: Math.max(copy, 0) };
    }

    // position of the point in every copy of the current shape
    _getCopies(point) {
        const { shape, copy } = this._current;
        const basePoint = this._fromGridPoint(point, shape.grid[copy], shape.center);
        return shape.grid.map(offset => this._toGridPoint(basePoint, offset, shape.center));
    }

    _addPoint(point) {
        this._getCopies(point).forEach((copy, index) => this._current.shape.paths[index].add(copy));
        this._dragPart = 'both';
    }

    // nearest end point of all open pen paths
    _findEnd(point, tolerance) {
        let nearest;
        this._shapeService.shapes.forEach(shape => shape.paths.forEach((path, copy) => {
            if (shape.type !== 'pen' || path.closed) return;
            [path.firstSegment, path.lastSegment].forEach((segment, index) => {
                const distance = segment.point.getDistance(point);
                if (distance <= tolerance && (!nearest || distance < nearest.distance)) {
                    nearest = { shape, copy, distance, isFirst: index === 0 };
                }
            });
        }));
        return nearest;
    }

    // line from the last point to the cursor
    _showPreviews(point) {
        const paths = this._current.shape.paths;
        if (!this._previews.length) {
            this._previews = paths.map(path => this._makePath({
                strokeColor: path.strokeColor,
                strokeWidth: path.strokeWidth,
                opacity: .4
            }));
        }
        this._getCopies(point).forEach((copy, index) => {
            const last = paths[index].lastSegment;
            this._previews[index].segments = [new paper.Segment(last.point, null, last.handleOut), copy];
        });
    }

    _clearPreviews() {
        this._previews.forEach(preview => preview.remove());
        this._previews = [];
    }

    // show the points, and optionally the handles, of one path
    _highlight(path, withHandles = false) {
        if (this._highlighted && this._highlighted !== path) this._highlighted.fullySelected = false;
        this._highlighted = path;
        if (!path) return;
        if (withHandles) path.fullySelected = true;
        else path.selected = true;
    }

    // removes the last point while drawing, otherwise undoes the last change
    _undo() {
        this._clearPreviews();
        if (!this._current) {
            this._highlight();
            this._shapeService.undo();
            return;
        }
        this._current.shape.paths.forEach(path => path.lastSegment.remove());
        if (!this._currentPath().segments.length) this.finish();
        else this._highlight(this._currentPath(), true);
    }

    _erase() {
        this.finish();
        super._erase();
    }
}
