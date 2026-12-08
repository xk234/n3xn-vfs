// Shared non-Monaco theme bridge for n3xn studios.
import { APP_THEMES } from "./themes-catalog.js";
const KEYS=["--bg","--bg2","--panel","--border","--text","--muted","--accent","--danger","--ok","--accent-blue","--accent-red","--phosphor","--glow-red","--glow-blue"];
export function applyAccountTheme(){
 try{
  const user=localStorage.getItem("n3xn_theme_active_account");if(!user)return false;
  const raw=localStorage.getItem("n3xn_theme_"+encodeURIComponent(user));if(!raw)return false;
  const saved=JSON.parse(raw);if(!saved||!saved.vars)return false;
  const vars={...APP_THEMES["crt-phosphor"].vars,...saved.vars};
  for(const key of KEYS)if(vars[key])document.documentElement.style.setProperty(key,vars[key]);
  document.documentElement.dataset.n3xnThemeAccount=user;
  return true;
 }catch(error){console.warn("[n3xn theme] Could not apply account theme",error);return false}
}
applyAccountTheme();