import {FolderWindows,parentPath} from "./window-model";
import {FolderScrollbars} from "./scrollbars";

/** Structural type of the native virtual list element used by Folder Limit. */
export interface VirtualItem{
    file?:{path:string;parent?:{path:string}|null;children?:unknown};
    info?:{hidden?:boolean;[key:string]:unknown};
}
type Flags={info:NonNullable<VirtualItem["info"]>;had:boolean;previous:boolean|undefined};
export function folderFromArg(a:unknown):string{
    if(!a||typeof a!=="object")return "";
    const x=a as {file?:{path?:unknown};path?:unknown};
    const path=x.file?.path??x.path;
    return typeof path==="string"?path:"";
}
export class ExplorerWindow {
    readonly model:FolderWindows;
    private hidden=new Map<string,Flags[]>();
    private observer:MutationObserver|null=null;
    private resizeObserver:ResizeObserver|null=null;
    private readonly bars:FolderScrollbars;
    private raf=0;
    private sortPending=false;
    private disposed=false;
    constructor(private root:HTMLElement,limit:number,private requestSort:()=>void,private chainAtEdges:()=>boolean,private showScrollbar:()=>boolean=()=>true){
        this.model=new FolderWindows(limit);
        this.bars=new FolderScrollbars(root,this.model,showScrollbar,chainAtEdges,()=>this.request());
        root.addEventListener("scroll",this.onScroll,true);
        root.ownerDocument.defaultView?.addEventListener("resize",this.onScroll);
        this.resizeObserver=new ResizeObserver(()=>this.schedule());
        this.resizeObserver.observe(root);
        root.addEventListener("wheel",this.onWheel,{capture:true,passive:false});
        this.observer=new MutationObserver(()=>this.schedule());
        this.observer.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:["data-path","aria-expanded"]});
        this.schedule();
    }
    restore(folder:string):void{
        const flags=this.hidden.get(folder);if(!flags)return;
        for(const f of flags){
            if(f.info.hidden!==true)continue;
            if(f.had)f.info.hidden=f.previous;
            else delete f.info.hidden;
        }
        this.hidden.delete(folder);
    }
    project(sorted:VirtualItem[],argPath:string):VirtualItem[]{
        if(!Array.isArray(sorted)||!sorted.length)return sorted;
        const folder=sorted[0]?.file?.parent?.path||argPath;
        // Do not obscure root-level folders/files in the whole explorer.
        if(!folder||folder==="/")return sorted;
        this.restore(folder);
        const files=sorted.filter(v=>v.file && !("children" in v.file)&&!v.info?.hidden).map(v=>v.file!.path);
        const visible=this.model.update(folder,files);
        const candidates=new Set(files);
        const flags:Flags[]=[];
        const result=sorted.filter(v=>{
            if(!v.file||!candidates.has(v.file.path)||visible.has(v.file.path))return true;
            if(v.info){
                flags.push({info:v.info,had:Object.prototype.hasOwnProperty.call(v.info,"hidden"),previous:v.info.hidden});
                v.info.hidden=true;
            }
            return false;
        });
        if(flags.length)this.hidden.set(folder,flags);
        this.schedule();
        return result;
    }
    refresh():void{this.schedule();}
    request():void{this.sortPending=true;this.schedule();}
    setLimit(n:number):void{this.model.setLimit(n);this.request();}
    reveal(path:string):void{if(this.model.reveal(path))this.request();}
    dispose():void{
        this.disposed=true;
        this.observer?.disconnect();
        this.resizeObserver?.disconnect();
        this.bars.clear();
        this.root.removeEventListener("scroll",this.onScroll,true);
        this.root.ownerDocument.defaultView?.removeEventListener("resize",this.onScroll);
        this.root.removeEventListener("wheel",this.onWheel,true);
        if(this.raf)this.root.ownerDocument.defaultView?.cancelAnimationFrame(this.raf);
        for(const folder of [...this.hidden.keys()])this.restore(folder);
        this.root.querySelectorAll(".folder-scroll-range").forEach(e=>e.remove());
        this.root.querySelectorAll(".folder-scroll-window-row").forEach(e=>e.classList.remove("folder-scroll-window-row"));
        this.model.clear();
    }
    private onScroll=()=>this.schedule();
    private schedule():void{
        if(this.disposed||this.raf)return;
        const win=this.root.ownerDocument.defaultView;if(!win)return;
        this.raf=win.requestAnimationFrame(()=>{
            this.raf=0;
            if(this.sortPending){this.sortPending=false;this.requestSort();}
            this.decorate();
            this.bars.render();
        });
    }
    private onWheel=(event:WheelEvent):void=>{
        if(this.disposed||event.ctrlKey||event.shiftKey||Math.abs(event.deltaX)>Math.abs(event.deltaY)||!event.deltaY)return;
        const target=event.target;
        if(!(target instanceof Element))return;
        const row=target.closest(".nav-file-title[data-path]")??target.closest(".nav-file")?.querySelector(".nav-file-title[data-path]");
        if(!row||!this.root.contains(row))return;
        const path=row.getAttribute("data-path");
        if(!path||!this.model.owns(path))return;
        const folder=parentPath(path);const s=this.model.state(folder);
        if(!s)return;
        const atEdge=(event.deltaY<0&&s.offset===0)||(event.deltaY>0&&s.offset===s.files.length-this.model.limit);
        if(!event.cancelable)return;
        event.preventDefault();event.stopPropagation();
        if(this.chainAtEdges()&&atEdge){
            // Explicitly hand off the wheel delta: Chromium can latch the same
            // gesture to a previously prevented event and ignore native chaining.
            const outer=this.root.querySelector<HTMLElement>(".nav-files-container")??this.root;
            outer.scrollBy(0,event.deltaMode===1?event.deltaY*34:event.deltaMode===2?event.deltaY*outer.clientHeight:event.deltaY);
            return;
        }
        if(this.model.move(folder,event.deltaY,event.deltaMode))this.request();
    };
    private decorate():void{
        if(this.disposed)return;
        this.root.querySelectorAll(".folder-scroll-window-row").forEach(el=>el.classList.remove("folder-scroll-window-row"));
        for(const el of Array.from(this.root.querySelectorAll<HTMLElement>(".nav-folder-title[data-path]"))){
            const collapsed=el.closest(".nav-folder")?.classList.contains("is-collapsed")||el.getAttribute("aria-expanded")==="false";
            const text=collapsed?"":this.model.range(el.dataset.path??"");
            const badge=el.querySelector<HTMLElement>(":scope > .folder-scroll-range");
            if(!text){badge?.remove();continue;}
            const node=badge??el.ownerDocument.createElement("span");
            if(!badge){node.className="folder-scroll-range";el.append(node);}
            if(node.textContent!==text)node.textContent=text;
        }
    }
}
