import { inject } from 'aurelia-framework';
import { EventAggregator } from 'aurelia-event-aggregator';
import { WormService } from 'services/worm-service';
import { DrawService } from 'services/draw-service';
import { PenService } from 'services/pen-service';
import { SelectService } from 'services/select-service';
import { MySettingsService } from 'services/my-settings-service';
import { paper } from 'paper';

@inject(EventAggregator, WormService, DrawService, PenService, SelectService, MySettingsService, paper)
export class TheCanvas {

    constructor(eventAggregator, wormService, drawService, penService, selectService, mySettingsService) {
        this._eventAggregator = eventAggregator;
        this._settingsService = mySettingsService;
        this._wormService = wormService;
        this._drawService = drawService;
        this._penService = penService;
        this._selectService = selectService;
        paper.install(window);
        this._getSettings();
    }

    _restart() {
        this._penService.finish();
        if (this._settings.draw.mode !== 'worm') this._wormService.stop();
        switch (this._settings.draw.mode) {
            case 'worm':
                this._wormService.worm(this._settings.draw);
                this._wormService.setGrid(this._settings.draw);
                break;
            case 'draw':
                this._drawService.draw(this._settings.draw);
                this._drawService.setGrid(this._settings.draw);
                break;
            case 'pen':
                this._penService.pen(this._settings.draw);
                this._penService.setGrid(this._settings.draw);
                break;
            case 'select':
                this._selectService.select();
                break;
        }
    }

    attached() {
        this._isMobile = sessionStorage.getItem('isMobile') == 'true';
        this._initCanvas();
        this._selectService.listenToModifierKey();
        this._restartSubscription = this._eventAggregator.subscribe('restart', _ => {
            this._getSettings();
            this._restart();
        });
        this._lineColorSubscription = this._eventAggregator.subscribe('lineColor', color => {
            this._getSettings();
        });
        this._lineWidthSubscription = this._eventAggregator.subscribe('lineWidth', width => {
            this._getSettings();
        });
        this._resetSettingsSubscription = this._eventAggregator.subscribe('resetSettings', _ => {
            this._settingsService.resetSettings();
        });
    }

    detached() {
        this._restartSubscription.dispose();
        this._lineColorSubscription.dispose();
        this._lineWidthSubscription.dispose();
        this._resetSettingsSubscription.dispose();
    }

    _getSettings() {
        this._settings = this._settingsService.getSettings();
    }

    _initCanvas() {
        const canvas = document.getElementById('patternCanvas');
        paper.setup(canvas);
        // keep the page around an iframe from scrolling along
        // on document, because the title and tools cover part of the canvas; sliders keep working
        document.addEventListener('touchmove', event => {
            if (!event.target.closest('input[type="range"]')) event.preventDefault();
        }, { passive: false });
    }
}
