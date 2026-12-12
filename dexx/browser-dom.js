/* YukiOS Browser UI attribution: Copyright (c) 2026 YukiOS. Licensed under the MIT License.
 * The MIT license notice and permission terms are retained in /dexx/YUKIOS-LICENSE.txt.
 * This file is a DexX-adapted integration; YukiOS proxy/Wisp code is intentionally not included.
 */
export const $=(selector,root=document)=>{try{return root?.querySelector(selector)||null}catch{return null}};
export const $$=(selector,root=document)=>{try{return Array.from(root?.querySelectorAll(selector)||[])}catch{return []}};
export const bindEvent=(el,event,handler,options)=>{if(el)el.addEventListener(event,handler,options)};
export const setStyle=(el,styles)=>{if(el)Object.assign(el.style,styles)};
export const setHTML=(el,html)=>{if(el)el.innerHTML=html};
export const createElement=(tag,options={})=>{const el=document.createElement(tag);if(options.className)el.className=options.className;if(options.id)el.id=options.id;if(options.text!==undefined)el.textContent=options.text;if(options.html!==undefined)el.innerHTML=options.html;if(options.attributes)for(const [k,val] of Object.entries(options.attributes))el.setAttribute(k,String(val));if(options.styles)Object.assign(el.style,options.styles);return el;};
