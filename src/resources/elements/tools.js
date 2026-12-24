import { inject, observable } from 'aurelia-framework';
import { EventAggregator } from 'aurelia-event-aggregator';
import { MySettingsService } from 'services/my-settings-service';
@inject(EventAggregator, MySettingsService)
export class ToolsCustomElement {

    @observable repetitionsYvisible;
    _submenus = ['rotation', 'repetitions', 'lineLength', 'lineWidth'];

    constructor(eventAggregator, mySettingsService) {
        this._eventAggregator = eventAggregator;
        this._settingsService = mySettingsService;
    }

    attached() {
        this.settings = this._settingsService.getSettings();
        // saved settings may contain more than one open submenu
        this._closeSubmenus(this._submenus.find(submenu => this.settings.visibility[submenu]));
        this.isDrawing = this.settings?.draw.mode === 'draw';
        this.repetitionsYvisible = this.settings.visibility.repetitionsY;
        this._eventAggregator.publish('restart');
    }

    detached() {
        this._drawSubscription.dispose();
        this._wormSubscription.dispose();
        this._lineColorSubscription.dispose();
        this._lineWidthSubscription.dispose();
        this._repetitionsSubscription.dispose();
    }

    _closeSubmenus(except) {
        this._submenus.forEach(submenu => {
            if (submenu !== except) this.settings.visibility[submenu] = false;
        });
    }

    toggleVisibility(item) {
        if (this._submenus.includes(item)) this._closeSubmenus(item);
        this.settings.visibility[item] = !this.settings.visibility[item];
        this.settings.draw.repetitions.forEach((value, index, repetitions) => {
            repetitions[index] = parseInt(value, 10);
        });
        this._settingsService.saveSettings(this.settings);
    }

    toggleVisibilityGridY() {
        this.setGrid();
    }

    draw() {
        this.isDrawing = true;
        this.settings.draw.mode = 'draw';
        this._settingsService.saveSettings(this.settings);
        this._eventAggregator.publish('restart');
    }

    worm() {
        this.isDrawing = false;
        this.settings.draw.mode = 'worm';
        this._settingsService.saveSettings(this.settings);
        this._eventAggregator.publish('restart');
    }

    resetSettings() {
        this._eventAggregator.publish('resetSettings');
        setTimeout(_ => {
            this.settings = this._settingsService.getSettings();
            this.isDrawing = this.settings?.draw.mode === 'draw';
            setTimeout(_ => {
                this._eventAggregator.publish('restart');
            });
        });
    }

    erase() {
        this._eventAggregator.publish('erase');
    }

    undo() {
        this._eventAggregator.publish('undo');
    }

    setGrid() {
        if (!this.repetitionsYvisible) {
            this.settings.draw.repetitions[1] = this.settings.draw.repetitions[0];
        }
        this._settingsService.saveSettings(this.settings);
        this._eventAggregator.publish('restart');
    }

    setRotation() {
        this._settingsService.saveSettings(this.settings);
        this._eventAggregator.publish('restart');
    }

    setLineLength() {
        this._settingsService.saveSettings(this.settings);
        this._eventAggregator.publish('restart');
    }

    setLineColor() {
        this._settingsService.saveSettings(this.settings);
        this._eventAggregator.publish('lineColor', this.settings.draw.lineColor);
    }

    setLineWidth() {
        this._settingsService.saveSettings(this.settings);
        this._eventAggregator.publish('lineWidth', this.settings.draw.lineWidth);
    }

}
