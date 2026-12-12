const storage={get(key){try{const v=localStorage.getItem(String(key));return v===null?null:JSON.parse(v)}catch{return null}},set(key,value){try{localStorage.setItem(String(key),JSON.stringify(value));return true}catch{return false}},remove(key){try{localStorage.removeItem(String(key))}catch{}}};
export const os={storage,notify:()=>{}};
export const StorageKeys={browserAdblockEnabled:"dexx.yuki.adblock",browserSidebarWidth:"dexx.yuki.sidebarWidth",browserSidebar:"dexx.yuki.sidebarMode",browserSidebarCollapsed:"dexx.yuki.sidebarCollapsed",browserRestoreTabs:"dexx.yuki.restoreTabs",browserOpenTabs:"dexx.yuki.openTabs"};
const keymap={
"browser.focusUrl":e=>(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="l",
"browser.toggleSidebar":e=>(e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==="y",
"browser.newTab":e=>e.altKey&&e.key.toLowerCase()==="t",
"browser.closeTab":e=>e.altKey&&e.key.toLowerCase()==="w",
"browser.reloadPage":e=>e.altKey&&e.key.toLowerCase()==="r",
"browser.bookmarkPage":e=>e.altKey&&e.key.toLowerCase()==="d",
"browser.reopenTab":e=>(e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==="t",
"browser.find":e=>(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="f",
"browser.history":e=>(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="h",
"browser.downloads":e=>(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="j",
"browser.toggleBookmarkBar":e=>(e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==="b",
"browser.savePage":e=>(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s",
"browser.palette":e=>(e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==="p",
"browser.split":e=>(e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==="s"
};
for(let i=1;i<=9;i++)keymap["browser.tab"+i]=e=>e.altKey&&e.key===String(i);
export const KeybindManager={matches:(event,id)=>!!keymap[id]?.(event)};
export const getWispUrl=()=>{try{return localStorage.getItem("dexx.wisp")||"Dexx managed Wisp"}catch{return "Dexx managed Wisp"}};
export const createTabsStore=()=>{throw new Error("Dexx tab adapter was not supplied to the Yuki browser view.")};
export const bindBrowserAdClose=()=>{};
export const disableBrowserAds=(bar)=>{if(bar)bar.style.display="none"};
export const enableBrowserAds=(bar)=>{if(bar)bar.style.display="none"};
export const shouldEnableAds=()=>false;
