import {FolderWindows,parentPath} from "./window-model";

interface Rail {
    track: HTMLDivElement;
    thumb: HTMLDivElement;
    drag: {pointer:number; y:number; offset:number; travel:number; maximum:number}|null;
}
interface Bounds {top:number;bottom:number;right:number}
let nextLabelId=0;
const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));

/** Overlay only: the native explorer's virtual rows and layout are never resized. */
export class FolderScrollbars {
    private rails=new Map<string,Rail>();
    constructor(private root:HTMLElement,private model:FolderWindows,
        private enabled:()=>boolean,private chainAtEdges:()=>boolean,private changed:()=>void){}
    private viewport():HTMLElement{
        return this.root.querySelector<HTMLElement>(".nav-files-container")??this.root;
    }
    render():void{
        const viewport=this.viewport(),rect=viewport.getBoundingClientRect();
        if(!this.enabled()||!rect.width||!rect.height){this.clear();return;}
        const bounds=new Map<string,Bounds>();
        const edge=rect.left+viewport.clientWidth;
        for(const row of Array.from(this.root.querySelectorAll<HTMLElement>(".nav-file-title[data-path]"))){
            const path=row.dataset.path??"";
            if(!this.model.owns(path))continue;
            const r=row.getBoundingClientRect();
            if(!r.width||!r.height||r.bottom<=rect.top||r.top>=rect.bottom)continue;
            const folder=parentPath(path);
            const prev=bounds.get(folder);
            const top=Math.max(rect.top,r.top),bottom=Math.min(rect.bottom,r.bottom);
            // Reserve the explorer's own scrollbar; rails are inside the file rows.
            const right=Math.min(r.right,edge)-2;
            if(prev){prev.top=Math.min(prev.top,top);prev.bottom=Math.max(prev.bottom,bottom);prev.right=Math.min(prev.right,right);}
            else bounds.set(folder,{top,bottom,right});
        }
        for(const [folder,b] of bounds){
            const height=b.bottom-b.top;
            const s=this.model.state(folder);
            if(!s||height<28)continue;
            let rail=this.rails.get(folder);
            if(!rail){rail=this.create(folder);this.rails.set(folder,rail);}
            const {track,thumb}=rail;
            const thumbHeight=Math.min(height,Math.max(18,height*this.model.limit/s.files.length));
            const max=s.files.length-this.model.limit;
            track.style.top=b.top+"px";
            track.style.left=(b.right-9)+"px";
            track.style.height=height+"px";
            thumb.style.height=thumbHeight+"px";
            thumb.style.top=((height-thumbHeight)*(max>0?s.offset/max:0))+"px";
            track.setAttribute("aria-valuemax",String(max));
            track.setAttribute("aria-valuenow",String(s.offset));
            track.setAttribute("aria-valuetext",this.model.range(folder));
            // No hover tooltip: the thumb and range badge already show position.
            track.hidden=false;
        }
        for(const [folder,rail] of this.rails){
            const b=bounds.get(folder);
            if(!b||b.bottom-b.top<28){
                if(!rail.drag){rail.track.remove();this.rails.delete(folder);}
                else rail.track.hidden=true;
            }
        }
    }
    private create(folder:string):Rail{
        const doc=this.root.ownerDocument;
        const track=doc.createElement("div");
        track.className="folder-scroll-track";
        track.dataset.folderScrollPath=folder;
        track.tabIndex=0;
        track.setAttribute("role","scrollbar");
        track.setAttribute("aria-orientation","vertical");
        track.setAttribute("aria-valuemin","0");
        // Obsidian can use aria-label as a hover tooltip. Keep the accessible name without a visible tooltip.
        const thumb=doc.createElement("div");
        thumb.className="folder-scroll-thumb";
        const label=doc.createElement("span");
        label.id="folder-scroll-label-"+(++nextLabelId);
        label.hidden=true;
        label.textContent="フォルダ内スクロール";
        track.setAttribute("aria-labelledby",label.id);
        track.append(thumb,label);
        doc.body.append(track);
        const rail:Rail={track,thumb,drag:null};
        const jump=(offset:number)=>{if(this.model.setOffset(folder,offset))this.changed();};
        track.addEventListener("pointerdown",e=>{
            if(e.button!==0)return;
            const state=this.model.state(folder);if(!state||!this.model.limited(folder))return;
            e.preventDefault();e.stopPropagation();
            const rect=track.getBoundingClientRect();
            const thumbHeight=thumb.getBoundingClientRect().height;
            const max=state.files.length-this.model.limit;
            const travel=rect.height-thumbHeight;
            if(travel<=0||max<=0)return;
            if(e.target!==thumb)jump(max*clamp((e.clientY-rect.top-thumbHeight/2)/travel,0,1));
            const current=this.model.state(folder)?.offset??0;
            rail.drag={pointer:e.pointerId,y:e.clientY,offset:current,travel,maximum:max};
            track.classList.add("is-dragging");
            try{track.setPointerCapture(e.pointerId);}catch{/* synthetic pointer */}
        });
        track.addEventListener("pointermove",e=>{
            const d=rail.drag;if(!d||d.pointer!==e.pointerId)return;
            e.preventDefault();e.stopPropagation();
            jump(d.offset+(e.clientY-d.y)/d.travel*d.maximum);
        });
        const end=(e:PointerEvent)=>{
            if(rail.drag?.pointer!==e.pointerId)return;
            rail.drag=null;track.classList.remove("is-dragging");
            if(track.hasPointerCapture(e.pointerId))track.releasePointerCapture(e.pointerId);
            this.changed();
        };
        track.addEventListener("pointerup",end);track.addEventListener("pointercancel",end);
        track.addEventListener("lostpointercapture",end);
        track.addEventListener("wheel",e=>{
            if(e.ctrlKey||e.shiftKey||!e.deltaY)return;
            const state=this.model.state(folder);if(!state||!this.model.limited(folder))return;
            if(!e.cancelable)return;
            e.preventDefault();e.stopPropagation();
            const edge=(e.deltaY<0&&state.offset===0)||(e.deltaY>0&&state.offset===state.files.length-this.model.limit);
            if(edge&&this.chainAtEdges()){
                const outer=this.viewport();
                outer.scrollBy(0,e.deltaMode===1?e.deltaY*34:e.deltaMode===2?e.deltaY*outer.clientHeight:e.deltaY);
            }else if(this.model.move(folder,e.deltaY,e.deltaMode))this.changed();
        },{passive:false});
        track.addEventListener("keydown",e=>{
            const state=this.model.state(folder);if(!state)return;
            let next=state.offset;
            if(e.key==="ArrowDown")next++;
            else if(e.key==="ArrowUp")next--;
            else if(e.key==="PageDown")next+=this.model.limit;
            else if(e.key==="PageUp")next-=this.model.limit;
            else if(e.key==="Home")next=0;
            else if(e.key==="End")next=state.files.length-this.model.limit;
            else return;
            e.preventDefault();e.stopPropagation();jump(next);
        });
        return rail;
    }
    clear():void{
        for(const r of this.rails.values())r.track.remove();
        this.rails.clear();
    }
}
