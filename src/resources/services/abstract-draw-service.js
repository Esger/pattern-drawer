import { inject } from 'aurelia-framework';
import { EventAggregator } from 'aurelia-event-aggregator';
import { ShapeService } from 'services/shape-service';
@inject(EventAggregator, ShapeService)
export class AbstractDrawService {
    _paths = [];
    _grid = [];

    constructor(eventAggregator, shapeService) {
        this._eventAggregator = eventAggregator;
        this._shapeService = shapeService;
        this._isMobile = sessionStorage.getItem('isMobile') == 'true';
    }

    _erase() {
        this._shapeService.clear();
        this._paths = [];
    }

    _deg2radians(deg) {
        return deg * (Math.PI / 180);
    }

    _center() {
        return new paper.Point(paper.view.size.width, paper.view.size.height).divide(2);
    }

    // rotate point around the center of the canvas and move it to its place in the grid
    _toGridPoint(point, offset, center = this._gridCenter) {
        const rotated = point.subtract(center).rotate(offset.rotation || 0);
        // same origin as the worms: offset + distance is the center of this copy
        return rotated.add(offset).add(offset.distance || 0);
    }

    // the reverse of _toGridPoint
    _fromGridPoint(point, offset, center = this._gridCenter) {
        const moved = point.subtract(offset).subtract(offset.distance || 0);
        return moved.rotate(-(offset.rotation || 0)).add(center);
    }

    setGrid(settings) {
        this._buildGrid(settings);
    }

    // the grid depends on the size of the canvas
    _updateGridAfterResize() {
        if (!this._center().equals(this._gridCenter)) this._buildGrid(this._gridSettings);
    }

    _buildGrid(settings) {
        this._gridSettings = settings;
        this._gridCenter = this._center();
        const rotation = parseInt(settings.rotation, 10);
        // two extra repetitions for 0 and max
        const extraRepetitions = new paper.Point(settings.repetitions).add(1); // minimal 2 x 2 grid
        const minSize = Math.min(paper.view.size.width, paper.view.size.height);
        const maxSquareCanvas = new paper.Point(minSize, minSize);
        const relativeSize = new paper.Point([1, 1]).divide(extraRepetitions);
        const yOffsets = [];
        const landscape = paper.view.size.width > paper.view.size.height;
        const centerXcorrection = landscape ? (paper.view.size.width / 2) - (paper.view.size.height / 2) : 0;
        const centerYcorrection = landscape ? 0 : (paper.view.size.height / 2) - (paper.view.size.width / 2);

        const getXoffsets = y => {
            const xOffsets = [];
            const endX = Math.round(extraRepetitions.x / 2);
            const startX = -endX;

            for (let x = startX; x <= endX; x++) {
                let point = relativeSize.clone();
                point = point.multiply([x, y]);
                point = point.add(.5);
                point = point.multiply(maxSquareCanvas);
                point = point.add(centerXcorrection, centerYcorrection);
                xOffsets.push(point);
            }
            return xOffsets;
        }

        const getRotations = yBase => {
            const rotations = [];
            for (let angle = 0; angle < 360; angle += rotation) {
                const angleRad = this._deg2radians(angle);
                let point = relativeSize.clone();
                const x = yBase * Math.cos(angleRad);
                const y = yBase * Math.sin(angleRad);
                point = point.multiply([x, y]);
                point = point.multiply(maxSquareCanvas);
                point = point.add(centerXcorrection, centerYcorrection);
                point.rotation = angle;
                point.distance = maxSquareCanvas.divide(2); // center of rotation
                rotations.push(point);
            }
            return rotations;
        }

        // build grid around [0, 0]
        const circularGrid = rotation > 0;
        const endY = Math.round(extraRepetitions.y / 2);
        const startY = -endY;
        for (let y = startY; y <= endY; y++) {
            const offsets = circularGrid ? getRotations(y) : getXoffsets(y);
            yOffsets.push(offsets);
        }

        this._grid = yOffsets;
        this._flatGrid = this._grid.flat(1);
    }
}
