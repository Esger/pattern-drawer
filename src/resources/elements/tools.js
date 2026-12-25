import { inject, observable } from 'aurelia-framework';
import { EventAggregator } from 'aurelia-event-aggregator';
import { MySettingsService } from 'services/my-settings-service';
@inject(EventAggregator, MySettingsService)
export class ToolsCustomElement {

    @observable repetitionsYvisible;
    _submenus = ['mode', 'rotation', 'repetitions', 'lineLength', 'lineWidth'];
    _modes = [
        { name: 'worm', title: 'Worm', icon: 'all_inclusive' },
        { name: 'draw', title: 'Draw', icon: 'draw' },
        { name: 'pen', title: 'Pen', icon: 'polyline' },
        { name: 'select', title: 'Select', icon: 'near_me' }
    ];

    constructor(eventAggregator, mySettingsService) {
        this._eventAggregator = eventAggregator;
        this._settingsService = mySettingsService;
    }

    attached() {
        this.settings = this._settingsService.getSettings();
        this.settings.visibility.mode = false;
        // saved settings may contain more than one open submenu
        this._closeSubmenus(this._submenus.find(submenu => this.settings.visibility[submenu]));
        // the canvas is empty now, so there is nothing to select
        if (this.settings.draw.mode === 'select') this.settings.draw.mode = this._getLastDrawMode();
        this._selectionDoneSubscription = this._eventAggregator.subscribe('selectionDone', _ => this.setMode(this._getLastDrawMode()));
        this._updateMode();
        this.repetitionsYvisible = this.settings.visibility.repetitionsY;
        this._eventAggregator.publish('restart');
    }

    detached() {
        this._selectionDoneSubscription.dispose();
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

    _updateMode() {
        const isActive = mode => mode.name === this.settings.draw.mode;
        this.activeMode = this._modes.find(isActive);
        this.otherModes = this._modes.filter(mode => !isActive(mode));
        this.isDrawing = this.activeMode.name !== 'worm';
    }

    // where to go after selecting
    _getLastDrawMode() {
        return this.settings.draw.lastDrawMode || 'draw';
    }

    setMode(name) {
        if (['draw', 'pen'].includes(this.settings.draw.mode)) this.settings.draw.lastDrawMode = this.settings.draw.mode;
        this.settings.draw.mode = name;
        this.settings.visibility.mode = false;
        this._updateMode();
        this._settingsService.saveSettings(this.settings);
        this._eventAggregator.publish('restart');
    }

    resetSettings() {
        this._eventAggregator.publish('resetSettings');
        setTimeout(_ => {
            this.settings = this._settingsService.getSettings();
            this._updateMode();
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
