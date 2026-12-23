import assert from "node:assert/strict";
import {buildSync} from "esbuild";
import {spawn} from "node:child_process";
import {existsSync} from "node:fs";
import {mkdtemp,readFile,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {setTimeout as sleep} from "node:timers/promises";
const chrome=["C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe","C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"].find(existsSync);
assert(chrome,"Chromium required");
const dir=await mkdtemp(join(tmpdir(),"folder-scroll-test-"));
const obsidianMock="export const Platform={isMobile:false};\nexport class Plugin {\n constructor(app){this.app=app}\n async loadData(){return this.app.saved}\n async saveData(data){this.app.saved={...data}}\n addSettingTab(){}\n registerEvent(){}\n registerInterval(){}\n}\nexport class PluginSettingTab {}\nexport class Setting {}\nexport class Notice {}\n";
const code=(await import("esbuild")).build({entryPoints:["src/main.ts"],write:false,bundle:true,format:"iife",globalName:"FolderTest",plugins:[{name:"mock-obsidian",setup(b){b.onResolve({filter:/^obsidian$/},()=>({path:"obsidian",namespace:"mock"}));b.onLoad({filter:/./,namespace:"mock"},()=>({contents:obsidianMock+"\nwindow.mockPlatform=Platform;",loader:"js"}));}}]}).then(r=>r.outputFiles[0].text);
const pluginCode=await code;
const css=await readFile("styles.css","utf8");
const file=join(dir,"fixture.html");
const html='<!doctype html><meta charset=utf-8><style>body{margin:0;font:14px sans-serif}#tree{height:550px;width:420px;overflow:auto;background:#eee}.nav-folder-title,.nav-file-title{height:22px;display:flex;align-items:center}.nav-file-title{padding-left:18px;background:white}.nav-folder-title{background:#ddd;font-weight:bold}.nav-folder-children{display:block}</style><style>'+css+'</style><div id=tree></div><script>'+pluginCode+'</script><script>'+
'window.chain=false;window.showBars=true;window.sortCount=0;const tree=document.querySelector("#tree");'+
'window.data={A:Array.from({length:120},(_,i)=>({file:{path:"A/"+i+".md",parent:{path:"A"}},info:{}})),B:Array.from({length:60},(_,i)=>({file:{path:"B/"+i+".md",parent:{path:"B"}},info:{}}))};'+
'data.A.splice(0,0,{file:{path:"A/sub",parent:{path:"A"},children:[]},info:{}});data.A.push({file:{path:"A/prehidden.md",parent:{path:"A"}},info:{hidden:true}});'+
'for(const f of ["A","B"]){const folder=document.createElement("div");folder.className="nav-folder";folder.innerHTML="<div class=nav-folder-title data-path="+f+">"+f+"</div><div class=nav-folder-children id=files"+f+"></div>";tree.append(folder)};'+
'window.draw=()=>{sortCount++;for(const f of ["A","B"]){session.restore(f);const visible=session.project(data[f],f);const box=document.querySelector("#files"+f);box.replaceChildren();for(const v of visible){if(v.info?.hidden)continue;let row=document.createElement("div");row.className=("children" in v.file)?"nav-folder-title":"nav-file-title";row.dataset.path=v.file.path;row.textContent=v.file.path;box.append(row)}}};'+
'class View{constructor(){this.containerEl=tree}getSortedFolderItems(f){return data[f.path]}requestSort(){draw()}};window.view=new View();'+
'window.draw=()=>{sortCount++;for(const f of ["A","B"]){const visible=view.getSortedFolderItems({path:f}),box=document.querySelector("#files"+f);box.replaceChildren();for(const v of visible){if(v.info?.hidden)continue;let row=document.createElement("div");row.className=("children" in v.file)?"nav-folder-title":"nav-file-title";row.dataset.path=v.file.path;row.textContent=v.file.path;box.append(row)}}};'+
'window.app={saved:{limit:20,scrollInsideFolders:true,chainAtEdges:false,showScrollbar:true},workspace:{onLayoutReady(cb){cb()},on(){},getLeavesOfType(){return [{view}]},getActiveFile(){return null}}};window.plugin=new FolderTest.default(app);plugin.onload().then(()=>{window.session=plugin.views.get(view).scroll;Object.defineProperty(window,"chain",{get:()=>plugin.settings.chainAtEdges,set:v=>plugin.settings.chainAtEdges=v});Object.defineProperty(window,"showBars",{get:()=>plugin.settings.showScrollbar,set:v=>plugin.settings.showScrollbar=v});});</script>';
await writeFile(file,html);
const child=spawn(chrome,["--headless=new","--disable-gpu","--no-first-run","--disable-extensions","--no-default-browser-check","--remote-debugging-port=0","--user-data-dir="+join(dir,"profile"),"--window-size=1000,800",pathToFileURL(file).href],{windowsHide:true,stdio:"ignore"});
let sock;
try{
let port;for(let i=0;i<120;i++){try{port=(await readFile(join(dir,"profile","DevToolsActivePort"),"utf8")).split(/\r?\n/)[0];break}catch{await sleep(100)}}assert(port);
let url;for(let i=0;i<80;i++){const tabs=await(await fetch("http://127.0.0.1:"+port+"/json/list")).json();url=tabs.find(t=>t.url.includes("fixture.html"))?.webSocketDebuggerUrl;if(url)break;await sleep(100)}assert(url);
sock=new WebSocket(url);await new Promise((ok,bad)=>{sock.onopen=ok;sock.onerror=bad});
let seq=0;const pending=new Map();sock.onmessage=e=>{const m=JSON.parse(e.data);const x=pending.get(m.id);if(x){pending.delete(m.id);m.error?x[1](new Error(JSON.stringify(m.error))):x[0](m.result)}};
const cdp=(method,params={})=>new Promise((ok,bad)=>{const id=++seq;pending.set(id,[ok,bad]);sock.send(JSON.stringify({id,method,params}))});
const ev=async(expression)=>{const r=await cdp("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value};
for(let i=0;i<50&&!await ev("!!window.session");i++)await sleep(100);assert(await ev("!!window.session"));
const settle=()=>sleep(160);
const state=()=>ev("(()=>{let a=[...document.querySelectorAll('#filesA .nav-file-title')],b=[...document.querySelectorAll('#filesB .nav-file-title')];return {a:a.map(x=>x.dataset.path),b:b.map(x=>x.dataset.path),top:tree.scrollTop,count:sortCount,badge:document.querySelector('[data-path=A] .folder-scroll-range')?.textContent,sub:!!document.querySelector('[data-path=\"A/sub\"]'),hidden:data.A.at(-1).info.hidden}})()");
const scroll=async(selector,delta)=>{const pos=await ev("(()=>{const r=document.querySelector("+JSON.stringify(selector)+").getBoundingClientRect();return {x:r.left+60,y:r.top+r.height/2}})()");await cdp("Input.dispatchMouseEvent",{type:"mouseWheel",deltaX:0,deltaY:delta,...pos});await settle()};
await settle();let s=await state();assert.equal(s.a.length,20);assert.equal(s.b.length,20);assert(s.sub);assert(s.hidden);assert.equal(s.badge,"1–20 / 120");
await scroll("#filesA .nav-file-title",102);s=await state();assert.equal(s.a[0],"A/3.md");assert.equal(s.b[0],"B/0.md");assert.equal(s.top,0);assert.equal(s.badge,"4–23 / 120");
await scroll("[data-path=A]",180);s=await state();assert(s.top>0);assert.equal(s.a[0],"A/3.md");
await ev("tree.scrollTop=420");await settle();let top=(await state()).top;
await scroll("#filesB .nav-file-title",68);s=await state();assert.equal(s.b[0],"B/2.md");assert.equal(s.a[0],"A/3.md");assert.equal(s.top,top);
await ev("tree.scrollTop=0;session.reveal('A/119.md')");await settle();s=await state();assert.equal(s.a.at(-1),"A/119.md");assert.equal(s.badge,"101–120 / 120");
await scroll("#filesA .nav-file-title",102);s=await state();assert.equal(s.top,0);assert.equal(s.a.at(-1),"A/119.md");
await ev("chain=true");await scroll("#filesA .nav-file-title",102);assert((await state()).top>0);
await ev("session.setLimit(10)");await settle();s=await state();assert.equal(s.a.length,10);assert.equal(s.b.length,10);assert(s.sub);assert(s.hidden);
await ev("session.setLimit(20)");await settle();
await ev("tree.scrollTop=40;chain=false;session.model.setOffset('A',0);session.request()");await settle();
let lockedTop=(await state()).top;assert(lockedTop>0);
await scroll("#filesA .nav-file-title:nth-of-type(5)",-102);assert.equal((await state()).top,lockedTop);
await ev("chain=true");await scroll("#filesA .nav-file-title:nth-of-type(5)",-102);assert((await state()).top<lockedTop);
await ev("tree.scrollTop=0;chain=false;session.model.setOffset('A',0);session.request()");await settle();
assert(await ev("!!document.querySelector('[data-folder-scroll-path=A] .folder-scroll-thumb')"));
assert.equal(await ev("document.querySelectorAll('.folder-scroll-window-row').length"),0);
const rail=await ev("(()=>{const t=document.querySelector('[data-folder-scroll-path=A]'), r=t.getBoundingClientRect(), th=t.firstElementChild.getBoundingClientRect();return {x:th.x+th.width/2,y:th.y+th.height/2,end:r.bottom-2}})()");
await cdp("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",clickCount:1,x:rail.x,y:rail.y});
await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",button:"left",buttons:1,x:rail.x,y:rail.end});
await cdp("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,x:rail.x,y:rail.end});
await settle();s=await state();assert.equal(s.a.at(-1),"A/119.md");assert.equal(s.top,0);
assert(await ev("(()=>{const t=document.querySelector('[data-folder-scroll-path=A]'), b=document.querySelector('[data-path=A] .folder-scroll-range');return !t.hasAttribute('title')&&!t.hasAttribute('aria-label')&&!b.hasAttribute('title')&&document.getElementById(t.getAttribute('aria-labelledby')).hidden&&t.getAttribute('aria-valuenow')===t.getAttribute('aria-valuemax')})()"));
await ev("window.showBars=false;session.request()");await settle();
assert.equal(await ev("document.querySelectorAll('.folder-scroll-track').length"),0);
await scroll("#filesA .nav-file-title",-34);s=await state();assert.equal(s.a.at(-1),"A/118.md");assert.equal(s.top,0);
await ev("window.showBars=true;session.request()");await settle();
assert(await ev("!!document.querySelector('[data-folder-scroll-path=A] .folder-scroll-thumb')"));
await ev("plugin.settings.scrollInsideFolders=false;plugin.settings.limit=5;plugin.saveSettings()");await settle();
assert(await ev("plugin.views.get(view).scroll===null && document.querySelectorAll('#filesA > div').length===5 && !document.querySelector('.folder-scroll-track')"));
await ev("plugin.settings.scrollInsideFolders=true;plugin.saveSettings()");await settle();
assert(await ev("!!plugin.views.get(view).scroll && document.querySelectorAll('#filesA .nav-file-title').length===5 && !!document.querySelector('[data-path=\"A/sub\"]')"));
await ev("mockPlatform.isMobile=true;plugin.saveSettings()");await settle();
assert(await ev("plugin.views.get(view).scroll===null && document.querySelectorAll('#filesA > div').length===5 && !document.querySelector('.folder-scroll-track')"));
await ev("plugin.onunload()");assert(await ev("!document.querySelector('.folder-scroll-range') && data.A.slice(0,-1).every(v=>v.info.hidden!==true)&&data.A.at(-1).info.hidden===true"));
assert.equal(await ev("document.querySelectorAll('.folder-scroll-track').length"),0);
console.log("PASS independent wheel and native outer scroll, lock at boundaries, draggable scrollbar, hidden scrollbar retains wheel scroll, no left marker, cleanup");
}finally{sock?.close();child.kill();}
