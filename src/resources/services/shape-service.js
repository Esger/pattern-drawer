// all drawn lines, shared by draw, pen and select mode; worms are no shapes
export class ShapeService {
    // { type, paths: one per copy, grid, center }; each shape keeps the grid it was drawn with
    shapes = [];
    _history = [];

    add(shape) {
        this.shapes.push(shape);
    }

    remove(shape) {
        shape.paths.forEach(path => path.remove());
        this.shapes = this.shapes.filter(other => other !== shape);
    }

    clear() {
        paper.project.activeLayer.removeChildren();
        this.shapes = [];
        this._history = [];
    }

    includes(shape) {
        return this.shapes.includes(shape);
    }

    // which shape and copy does this path belong to
    find(path) {
        const shape = this.shapes.find(shape => shape.paths.includes(path));
        return shape && { shape, copy: shape.paths.indexOf(path) };
    }

    getRotation(shape, copy) {
        return shape.grid[copy].rotation || 0;
    }

    // the vector as seen from one copy, rotated for every copy
    getVectors({ shape, copy }, vector) {
        const baseVector = vector.rotate(-this.getRotation(shape, copy));
        return shape.paths.map((_, index) => baseVector.rotate(this.getRotation(shape, index)));
    }

    recordNew(shape) {
        this._history.push(_ => {
            if (!this.includes(shape)) return false;
            this.remove(shape);
        });
    }

    // call before changing or removing shapes
    recordChange(shapes) {
        const states = shapes.map(shape => ({
            shape,
            closed: shape.paths[0].closed,
            segments: shape.paths.map(path => path.segments.map(segment => segment.clone()))
        }));
        this._history.push(_ => states.forEach(state => this._restore(state)));
    }

    _restore({ shape, closed, segments }) {
        if (!this.includes(shape)) {
            this.add(shape);
            paper.project.activeLayer.addChildren(shape.paths);
        }
        shape.paths.forEach((path, index) => {
            path.segments = segments[index];
            path.closed = closed;
        });
    }

    undo() {
        // skip shapes that are already gone
        while (this._history.length && this._history.pop()() === false);
    }
}
