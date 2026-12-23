import { VirtualItem } from './explorer-window';

type Flag = { info: NonNullable<VirtualItem['info']>; had: boolean; previous: boolean | undefined };

/** Preserve Folder Limit's original sorted-item limit, including root and subfolders.
 * Unlike resetting every hidden flag, restore only the flags owned by this plugin. */
export class LegacyLimit {
    private hidden = new Map<string, Flag[]>();

    restore(path: string): void {
        const flags = this.hidden.get(path);
        if (!flags) return;
        for (const f of flags) {
            if (f.info.hidden !== true) continue;
            if (f.had) f.info.hidden = f.previous;
            else delete f.info.hidden;
        }
        this.hidden.delete(path);
    }

    project(sorted: VirtualItem[], argPath: string, limit: number, expanded: ReadonlySet<string>): VirtualItem[] {
        if (!Array.isArray(sorted) || !sorted.length) return sorted;
        const path = sorted[0]?.file?.parent?.path || argPath;
        if (!path) return sorted;
        this.restore(path);
        if (expanded.has(path) || sorted.length <= limit) return sorted;
        const flags: Flag[] = [];
        const result = sorted.filter((item, index) => {
            if (index < limit) return true;
            if (item.info && item.info.hidden !== true) {
                flags.push({ info: item.info, had: Object.prototype.hasOwnProperty.call(item.info, 'hidden'), previous: item.info.hidden });
                item.info.hidden = true;
            }
            return false;
        });
        if (flags.length) this.hidden.set(path, flags);
        return result;
    }
    clear(): void { for (const path of [...this.hidden.keys()]) this.restore(path); }
}
