import { Plugin, Platform, TAbstractFile, Notice } from 'obsidian';
import { around } from 'monkey-around';
import { DEFAULT_SETTINGS, FolderLimitSettings, FolderLimitSettingTab } from './settings';
import { ExplorerWindow, folderFromArg, VirtualItem } from './explorer-window';
import { LegacyLimit } from './legacy-limit';

type ExplorerView = { containerEl: HTMLElement; requestSort?: () => void };
type SortFn = (this: ExplorerView, ...args: unknown[]) => VirtualItem[];
type RevealFn = (this: ExplorerView, ...args: unknown[]) => unknown;
type ExplorerProto = { getSortedFolderItems?: SortFn; revealInFolder?: RevealFn };
type Session = { legacy: LegacyLimit; scroll: ExplorerWindow | null };

export default class FolderLimitPlugin extends Plugin {
    settings: FolderLimitSettings = { ...DEFAULT_SETTINGS };
    private views = new Map<ExplorerView, Session>();
    private patches = new Map<ExplorerProto, () => void>();
    private expanded = new Set<string>();
    private disposed = false;
    private warned = false;

    private get scrollEnabled() { return !Platform.isMobile && this.settings.scrollInsideFolders; }

    async onload() {
        const raw = await this.loadData() as Partial<FolderLimitSettings> | null;
        this.settings = { ...DEFAULT_SETTINGS, ...raw };
        if (!Number.isSafeInteger(this.settings.limit) || this.settings.limit < 1) this.settings.limit = 5;
        this.addSettingTab(new FolderLimitSettingTab(this.app, this));
        this.app.workspace.onLayoutReady(() => this.initPatch());
        this.registerEvent(this.app.workspace.on('layout-change', () => this.initPatch()));
        this.registerEvent(this.app.workspace.on('file-open', file => {
            if (!file) return;
            for (const session of this.views.values()) session.scroll?.reveal(file.path);
        }));
        this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => {
            if (!file || !('children' in file)) return;
            const sessions = [...this.views.values()].flatMap(v => v.scroll ? [v.scroll] : []);
            const tracked = sessions.filter(s => s.model.state(file.path));
            const isExpanded = this.scrollEnabled ? !!tracked[0]?.model.isExpanded(file.path) : this.expanded.has(file.path);
            if (this.scrollEnabled && !tracked.length) return;
            menu.addItem(item => item.setTitle(isExpanded ? 'Show less files' : 'Show all files')
                .setIcon(isExpanded ? 'minimize' : 'maximize').onClick(() => {
                    if (this.scrollEnabled) {
                        for (const s of tracked) {
                            if (s.model.isExpanded(file.path) === isExpanded) s.model.toggleAll(file.path);
                            s.request();
                        }
                    } else {
                        if (isExpanded) this.expanded.delete(file.path);
                        else this.expanded.add(file.path);
                        this.triggerSort();
                    }
                }));
        }));
        // Retain the delayed file-explorer fallback on mobile.
        const interval = window.setInterval(() => {
            if (this.disposed || this.patches.size) window.clearInterval(interval);
            else this.initPatch();
        }, 1000);
        this.registerInterval(interval);
    }

    private otherPluginActive(): boolean {
        const app = this.app as unknown as { plugins?: { getPlugin?: (id: string) => unknown } };
        return !!app.plugins?.getPlugin?.('folder-scroll-window');
    }

    private configure(view: ExplorerView, session: Session): boolean {
        if (this.scrollEnabled && !session.scroll) {
            session.legacy.clear();
            session.scroll = new ExplorerWindow(view.containerEl, this.settings.limit, () => view.requestSort?.(),
                () => this.settings.chainAtEdges, () => this.settings.showScrollbar);
            const file = this.app.workspace.getActiveFile();
            if (file) session.scroll.reveal(file.path);
            return true;
        }
        if (!this.scrollEnabled && session.scroll) {
            session.scroll.dispose();
            session.scroll = null;
            return true;
        }
        return false;
    }

    private initPatch() {
        if (this.disposed) return;
        if (this.otherPluginActive()) {
            this.clearPatches();
            if (!this.warned) {
                this.warned = true;
                new Notice('Disable the separate Folder Scroll plugin before using Folder Limit.');
            }
            return;
        }
        const active = new Set<ExplorerView>();
        for (const leaf of this.app.workspace.getLeavesOfType('file-explorer')) {
            const view = leaf.view as unknown as ExplorerView;
            const proto = Object.getPrototypeOf(view) as ExplorerProto;
            if (!view.containerEl || typeof proto.getSortedFolderItems !== 'function') continue;
            active.add(view);
            let session = this.views.get(view);
            const isNew = !session;
            if (!session) {
                session = { legacy: new LegacyLimit(), scroll: null };
                this.views.set(view, session);
            }
            const changed = this.configure(view, session);
            if (!this.patches.has(proto)) {
                const views = this.views;
                const limit = () => this.settings.limit;
                const expanded = this.expanded;
                const undo = around(proto as { getSortedFolderItems: SortFn }, {
                    getSortedFolderItems(old: SortFn) {
                        return function(this: ExplorerView, ...args: unknown[]) {
                            const current = views.get(this);
                            if (!current) return old.apply(this, args);
                            const path = folderFromArg(args[0]);
                            const projector = current.scroll ?? current.legacy;
                            if (path) projector.restore(path);
                            const original = old.apply(this, args);
                            try {
                                return current.scroll ? current.scroll.project(original, path)
                                    : current.legacy.project(original, path, limit(), expanded);
                            } catch (error) {
                                console.warn('Folder Limit: failed to process folder items', error);
                                return original;
                            }
                        };
                    },
                });
                let undoReveal: (() => void) | null = null;
                if (typeof proto.revealInFolder === 'function') {
                    undoReveal = around(proto as { revealInFolder: RevealFn }, {
                        revealInFolder(old: RevealFn) {
                            return function(this: ExplorerView, ...args: unknown[]) {
                                const first = args[0] as TAbstractFile | string | undefined;
                                const path = typeof first === 'string' ? first : first?.path;
                                if (path) views.get(this)?.scroll?.reveal(path);
                                return old.apply(this, args);
                            };
                        },
                    });
                }
                this.patches.set(proto, () => { undoReveal?.(); undo(); });
            }
            if (isNew || changed) view.requestSort?.();
            else session.scroll?.refresh();
        }
        for (const [view, session] of this.views) {
            if (!active.has(view)) {
                session.scroll?.dispose();
                session.legacy.clear();
                this.views.delete(view);
            }
        }
    }

    private triggerSort() {
        for (const [view, session] of this.views) {
            if (session.scroll) session.scroll.setLimit(this.settings.limit);
            else view.requestSort?.();
        }
    }

    onunload() {
        this.disposed = true;
        this.clearPatches();
    }

    private clearPatches() {
        for (const undo of this.patches.values()) undo();
        this.patches.clear();
        for (const [view, session] of this.views) {
            session.scroll?.dispose();
            session.legacy.clear();
            view.requestSort?.();
        }
        this.views.clear();
    }

    async saveSettings() {
        await this.saveData(this.settings);
        this.initPatch();
        this.triggerSort();
    }
}
