import { inject } from 'aurelia-framework';
import { EventAggregator } from 'aurelia-event-aggregator';
import { ShapeService } from 'services/shape-service';
@inject(EventAggregator, ShapeService)
export class SelectService {
    _selectTool;
    _suspendedTool; // the tool to return to when cmd / ctrl is released
    _selected = []; // { shape, copy }; copy is the index of the path that was clicked
    _anchor; // { shape, copy, index }
    _drag; // { type: 'handle', 'anchor', 'shapes' or 'area', from, moved }

    constructor(eventAggregator, shapeService) {
        this._eventAggregator = eventAggregator;
        this._shapeService = shapeService;
        this._isMac = /mac|iphone|ipad/i.test(navigator.platform);
        this._eraseSubscription = this._eventAggregator.subscribe('erase', _ => this._isActive() && this._erase());
        this._undoSubscription = this._eventAggregator.subscribe('undo', _ => this._isActive() && this._undo());
    }

    detached() {
        this._eraseSubscription.dispose();
        this._undoSubscription.dispose();
    }

    _isActive() {
        return !!this._selectTool && paper.tool === this._selectTool;
    }

    select() {
        this._suspendedTool = undefined;
        if (!this._isActive()) this._activate();
    }

    // hold cmd / ctrl to select while in another mode
    listenToModifierKey() {
        const update = event => this._modifierChanged(event);
        ['keydown', 'keyup', 'mousemove', 'mousedown', 'mouseup'].forEach(type => document.addEventListener(type, update, true));
        window.addEventListener('blur', _ => this._setTemporary(false));
    }

    _modifierChanged(event) {
        if (event.type === 'mouseup') {
            this._isMouseDown = false;
            return;
        }
        if (event.type === 'mousemove') this._isMouseDown = event.buttons > 0;
        // never switch halfway through a line
        if (!this._isMouseDown) this._setTemporary(this._isMac ? event.metaKey : event.ctrlKey);
        if (event.type === 'mousedown') this._isMouseDown = true;
    }

    _setTemporary(isTemporary) {
        const canSelect = this._shapeService.shapes.length > 0; // not in worm mode
        if (isTemporary && canSelect && !this._isActive()) {
            this._suspendedTool = paper.tool;
            this._activate();
        } else if (!isTemporary && this._suspendedTool) {
            // the mode may have been changed in the meantime
            if (this._isActive()) this._suspendedTool.activate();
            this._suspendedTool = undefined;
        }
    }

    _activate() {
        if (!this._selectTool) {
            this._selectTool = new paper.Tool();
            this._selectTool.onMouseDown = event => this._mouseDown(event);
            this._selectTool.onMouseDrag = event => this._mouseDrag(event);
            this._selectTool.onMouseMove = event => this._mouseMove(event);
            this._selectTool.onMouseUp = event => this._mouseUp(event);
            this._selectTool.onKeyDown = event => this._keyDown(event);
            this._selectTool.onDeactivate = _ => this._deselect();
        }
        this._selectTool.activate();
    }

    _mouseDown(event) {
        const { point } = event;
        const tolerance = this._isTouch(event) ? 20 : 8;
        // otherwise backspace or enter would go to the last used button
        document.activeElement?.blur();
        this._hovered = undefined;
        this._drag = { from: point, last: point };

        const handle = this._findHandle(point, tolerance);
        if (handle) {
            this._drag.type = 'handle';
            this._drag.handle = handle;
            return;
        }

        const anchor = this._findAnchor(point, tolerance);
        const hit = anchor || this._findPath(point, tolerance);
        this._anchor = anchor;
        if (anchor) {
            this._selected = [{ shape: anchor.shape, copy: anchor.copy }];
            this._drag.type = 'anchor';
        } else if (hit) {
            const selected = this._selected.find(({ shape }) => shape === hit.shape);
            if (selected) selected.copy = hit.copy;
            else this._selected = [hit];
            this._drag.type = 'shapes';
        } else {
            this._drag.type = 'area';
        }
        this._highlight();
    }

    _mouseDrag(event) {
        const drag = this._drag;
        if (!drag) return;
        const { point } = event;
        if (!drag.moved) {
            // ignore the small movements of a click
            if (point.getDistance(drag.from) < (this._isTouch(event) ? 10 : 4)) return;
            drag.moved = true;
            if (drag.type !== 'area') this._shapeService.recordChange(this._selected.map(({ shape }) => shape));
        }
        const vector = point.subtract(drag.last);
        drag.last = point;
        switch (drag.type) {
            case 'handle':
                this._moveHandle(point);
                break;
            case 'anchor':
                this._shapeService.getVectors(this._anchor, vector).forEach((copyVector, copy) => {
                    const segment = this._anchor.shape.paths[copy].segments[this._anchor.index];
                    segment.point = segment.point.add(copyVector);
                });
                break;
            case 'shapes':
                this._selected.forEach(selected => {
                    this._shapeService.getVectors(selected, vector)
                        .forEach((copyVector, copy) => selected.shape.paths[copy].translate(copyVector));
                });
                break;
            case 'area':
                this._showArea(new paper.Rectangle(drag.from, point));
                break;
        }
    }

    _mouseUp() {
        const drag = this._drag;
        this._drag = undefined;
        this._area?.remove();
        this._area = undefined;
        if (drag?.type !== 'area') return;
        if (drag.moved) {
            this._selected = this._findInArea(new paper.Rectangle(drag.from, drag.last));
            this._highlight();
            return;
        }
        this._deselect();
        // clicked outside all lines: back to the previous mode
        if (!this._suspendedTool) this._eventAggregator.publish('selectionDone');
    }

    _mouseMove(event) {
        if (this._isTouch(event)) return;
        const isOnCanvas = event.event.target === paper.view.element;
        const hit = isOnCanvas && (this._findAnchor(event.point, 8) || this._findPath(event.point, 8)) || undefined;
        if (hit?.shape === this._hovered?.shape && hit?.copy === this._hovered?.copy) return;
        this._hovered = hit;
        this._highlight();
    }

    _keyDown(event) {
        if (!this._selected.length) return;
        if (event.key === 'escape') this._deselect();
        if (['backspace', 'delete'].includes(event.key)) {
            this._erase();
            event.preventDefault();
        }
    }

    _isTouch(event) {
        return event.event.type.startsWith('touch');
    }

    _anchorSegment() {
        const { shape, copy, index } = this._anchor;
        return shape.paths[copy].segments[index];
    }

    _findHandle(point, tolerance) {
        if (!this._anchor) return;
        const segment = this._anchorSegment();
        const [nearest] = ['handleIn', 'handleOut']
            .filter(name => !segment[name].isZero())
            .map(name => ({ name, distance: segment.point.add(segment[name]).getDistance(point) }))
            .filter(({ distance }) => distance <= tolerance && distance < segment.point.getDistance(point))
            .sort((a, b) => a.distance - b.distance);
        if (!nearest) return;
        // the opposite handle of a smooth point stays in line
        const isSmooth = Math.abs(segment.handleIn.getDirectedAngle(segment.handleOut)) > 179;
        return { name: nearest.name, isSmooth: isSmooth && !segment.handleIn.isZero() && !segment.handleOut.isZero() };
    }

    _moveHandle(point) {
        const { name, isSmooth } = this._drag.handle;
        const segment = this._anchorSegment();
        const vector = point.subtract(segment.point);
        const setHandle = (name, vector) => {
            this._shapeService.getVectors(this._anchor, vector).forEach((copyVector, copy) => {
                this._anchor.shape.paths[copy].segments[this._anchor.index][name] = copyVector;
            });
        };
        setHandle(name, vector);
        if (isSmooth && !vector.isZero()) {
            const opposite = name === 'handleIn' ? 'handleOut' : 'handleIn';
            setHandle(opposite, vector.normalize(-segment[opposite].length));
        }
    }

    _findAnchor(point, tolerance) {
        const findNearest = items => {
            let nearest;
            items.forEach(({ shape, copy }) => {
                const path = shape.paths[copy];
                // keep the sections between points that are close together clickable
                const maxDistance = Math.min(tolerance, path.length / path.curves.length / 3);
                path.segments.forEach((segment, index) => {
                    const distance = segment.point.getDistance(point);
                    if (distance <= maxDistance && (!nearest || distance < nearest.distance)) {
                        nearest = { shape, copy, index, distance };
                    }
                });
            });
            return nearest;
        };
        // the points that are visible go first
        return findNearest(this._selected)
            || findNearest(this._shapeService.shapes.flatMap(shape => shape.paths.map((_, copy) => ({ shape, copy }))));
    }

    _findPath(point, tolerance) {
        const hitResult = paper.project.hitTest(point, {
            stroke: true, tolerance, match: ({ item }) => !!this._shapeService.find(item)
        });
        return hitResult ? this._shapeService.find(hitResult.item) : undefined;
    }

    // shapes with a copy that is inside or crosses the area
    _findInArea(area) {
        const areaPath = new paper.Path.Rectangle({ rectangle: area, insert: false });
        return this._shapeService.shapes.map(shape => {
            const isInside = path => path.isInside(area);
            let copy = shape.paths.findIndex(isInside);
            if (copy < 0) copy = shape.paths.findIndex(path => path.intersects(areaPath));
            return { shape, copy };
        }).filter(({ copy }) => copy >= 0);
    }

    _showArea(area) {
        this._area?.remove();
        this._area = new paper.Path.Rectangle({ rectangle: area, strokeColor: '#009dec', strokeWidth: 1, dashArray: [4, 4] });
    }

    _highlight() {
        paper.project.deselectAll();
        [...this._selected, this._hovered].filter(item => item).forEach(({ shape, copy }) => shape.paths[copy].selected = true);
        // shows the handles too
        if (this._anchor) this._anchorSegment().selected = true;
    }

    _deselect() {
        this._area?.remove();
        this._area = undefined;
        this._drag = undefined;
        this._selected = [];
        this._anchor = undefined;
        this._hovered = undefined;
        this._highlight();
    }

    // removes the selected point or the selected shapes, or everything if nothing is selected
    _erase() {
        if (!this._selected.length) {
            this._deselect();
            this._shapeService.clear();
            return;
        }
        const shapes = this._selected.map(({ shape }) => shape);
        this._shapeService.recordChange(shapes);
        if (this._anchor && this._anchor.shape.paths[0].segments.length > 2) {
            this._anchor.shape.paths.forEach(path => path.removeSegment(this._anchor.index));
            this._anchor = undefined;
            this._hovered = undefined;
            this._highlight();
        } else {
            this._deselect();
            shapes.forEach(shape => this._shapeService.remove(shape));
        }
    }

    _undo() {
        this._deselect();
        this._shapeService.undo();
    }
}
