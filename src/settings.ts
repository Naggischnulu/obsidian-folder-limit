import { App, Platform, PluginSettingTab, Setting } from 'obsidian';
import type FolderLimitPlugin from './main';

export interface FolderLimitSettings {
    limit: number;
    scrollInsideFolders: boolean;
    chainAtEdges: boolean;
    showScrollbar: boolean;
}
export const DEFAULT_SETTINGS: FolderLimitSettings = {
    limit: 5, scrollInsideFolders: false, chainAtEdges: false, showScrollbar: true,
};

export class FolderLimitSettingTab extends PluginSettingTab {
    constructor(app: App, private plugin: FolderLimitPlugin) { super(app, plugin); }

    display(): void {
        const { containerEl } = this;
        containerEl.empty();
        new Setting(containerEl).setName('File limit')
            .setDesc('Number of files to show in a folder before hiding the rest.')
            .addText(text => text.setPlaceholder('5').setValue(String(this.plugin.settings.limit)).onChange(async value => {
                const limit = Number(value);
                if (!/^\d+$/.test(value) || !Number.isSafeInteger(limit) || limit < 1) return;
                this.plugin.settings.limit = limit;
                await this.plugin.saveSettings();
            }));
        if (Platform.isMobile) return;
        new Setting(containerEl).setName('Scroll inside folders')
            .setDesc('Keep subfolders visible and scroll through direct files in each expanded folder. The root remains unlimited.')
            .addToggle(t => t.setValue(this.plugin.settings.scrollInsideFolders).onChange(async value => {
                this.plugin.settings.scrollInsideFolders = value;
                await this.plugin.saveSettings();
                this.display();
            }));
        if (!this.plugin.settings.scrollInsideFolders) return;
        new Setting(containerEl).setName('Lock parent scrolling at folder edges')
            .setDesc('Keep the outer file explorer still when the folder reaches its first or last file.')
            .addToggle(t => t.setValue(!this.plugin.settings.chainAtEdges).onChange(async value => {
                this.plugin.settings.chainAtEdges = !value;
                await this.plugin.saveSettings();
            }));
        new Setting(containerEl).setName('Show folder scrollbar')
            .setDesc('Display a draggable scrollbar inside each limited folder. Wheel navigation still works when hidden.')
            .addToggle(t => t.setValue(this.plugin.settings.showScrollbar).onChange(async value => {
                this.plugin.settings.showScrollbar = value;
                await this.plugin.saveSettings();
            }));
    }
}
