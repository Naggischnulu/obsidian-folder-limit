/** Independent visible windows of direct files; the native tree retains subfolders. */
export function normalizeLimit(raw: unknown): number {
    const n=Number(raw);
    return Number.isFinite(n) && n>=1 ? Math.max(1,Math.floor(n)) : 20;
}
export function parentPath(path: string): string {
    const i=path.lastIndexOf("/");
    return i<0 ? "/" : path.slice(0,i) || "/";
}
interface WindowState { files: string[]; offset: number; expanded: boolean; remainder: number }
export class FolderWindows {
    private folders=new Map<string,WindowState>();
    private pendingReveal: string | null=null;
    limit:number;
    constructor(limit=20){this.limit=normalizeLimit(limit);}
    state(path:string){return this.folders.get(path);}
    private clamp(state:WindowState){state.offset=Math.max(0,Math.min(state.offset,Math.max(0,state.files.length-this.limit)));}
    update(path:string,files:string[]):Set<string>{
        let s=this.folders.get(path);
        if(!s){s={files:[],offset:0,expanded:false,remainder:0};this.folders.set(path,s);}
        if(s.files.length!==files.length||s.files.some((f,i)=>f!==files[i])){
            const anchor=s.files[s.offset];
            if(anchor&&s.offset>0){const i=files.indexOf(anchor);if(i>=0)s.offset=i;}
            s.files=files;
        }
        this.clamp(s);
        if(this.pendingReveal&&parentPath(this.pendingReveal)===path){
            const target=this.pendingReveal;this.pendingReveal=null;this.reveal(target);
        }
        return new Set(s.expanded?files:files.slice(s.offset,s.offset+this.limit));
    }
    limited(path:string):boolean{
        const s=this.folders.get(path);return !!s&&!s.expanded&&s.files.length>this.limit;
    }
    range(path:string):string{
        const s=this.folders.get(path);
        return this.limited(path)&&s ? (s.offset+1)+"–"+Math.min(s.offset+this.limit,s.files.length)+" / "+s.files.length : "";
    }
    owns(path:string):boolean{
        const s=this.folders.get(parentPath(path));
        return this.limited(parentPath(path))&&!!s?.files.includes(path);
    }
    setLimit(limit:number):void{this.limit=normalizeLimit(limit);for(const s of this.folders.values()){s.remainder=0;this.clamp(s);}}
    toggleAll(path:string):void{
        const s=this.folders.get(path);
        if(s){s.expanded=!s.expanded;s.remainder=0;}
    }
    isExpanded(path:string):boolean{return !!this.folders.get(path)?.expanded;}
    reveal(file:string):boolean{
        const s=this.folders.get(parentPath(file));
        if(!s){this.pendingReveal=file;return false;}
        const i=s.files.indexOf(file);
        if(i<0){this.pendingReveal=file;return false;}
        if(s.expanded)return false;
        const old=s.offset;
        if(i<old)s.offset=i;
        else if(i>=old+this.limit)s.offset=i-this.limit+1;
        this.clamp(s);return s.offset!==old;
    }
    setOffset(path:string,offset:number):boolean{
        const state=this.folders.get(path);if(!state||!this.limited(path)||!Number.isFinite(offset))return false;
        const old=state.offset;state.offset=Math.round(offset);state.remainder=0;this.clamp(state);
        return old!==state.offset;
    }
    move(path:string,deltaY:number,deltaMode:number):boolean{
        const s=this.folders.get(path);if(!s||!this.limited(path))return false;
        const units=deltaMode===1?deltaY:deltaMode===2?deltaY*this.limit:deltaY/34;
        if(s.remainder&&Math.sign(s.remainder)!==Math.sign(units))s.remainder=0;
        s.remainder+=units;
        const step=Math.trunc(s.remainder);
        s.remainder-=step;
        const old=s.offset;
        s.offset+=step;this.clamp(s);
        if((s.offset===0&&units<0)||(s.offset===s.files.length-this.limit&&units>0))s.remainder=0;
        return old!==s.offset;
    }
    clear():void{this.folders.clear();this.pendingReveal=null;}
}
