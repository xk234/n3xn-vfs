import { state, relativePath } from "./project.js";
import { host } from "./bridge.js";
import { insertAtCursor, getValue } from "./editor.js";
const snippets = {
 hero:`<section class="hero">\n  <p class="eyebrow">YOUR NEXT BIG IDEA</p>\n  <h1>A headline that makes people stop.</h1>\n  <p>Explain what makes this page worth visiting.</p>\n  <a class="button" href="#learn-more">Explore</a>\n</section>\n`,
 nav:`<nav class="site-nav" aria-label="Main navigation">\n  <a class="brand" href="./index.html">Your Site</a>\n  <div class="nav-links"><a href="./index.html">Home</a><a href="./about.html">About</a><a href="./contact.html">Contact</a></div>\n</nav>\n`,
 grid:`<section class="card-grid">\n  <article class="card"><h2>First item</h2><p>Describe it here.</p></article>\n  <article class="card"><h2>Second item</h2><p>Describe it here.</p></article>\n  <article class="card"><h2>Third item</h2><p>Describe it here.</p></article>\n</section>\n`,
 card:`<article class="card">\n  <img src="./assets/cover.png" alt="Describe this image">\n  <h2>Card title</h2><p>Supporting text goes here.</p><a href="#">Learn more</a>\n</article>\n`,
 button:`<a class="button" href="#">Button label</a>\n`,
 image:`<img src="./assets/image.png" alt="Describe the image" loading="lazy">\n`,
 form:`<form action="#" method="post">\n  <label>Name <input name="name" autocomplete="name" required></label>\n  <label>Email <input type="email" name="email" autocomplete="email" required></label>\n  <label>Message <textarea name="message" rows="5" required></textarea></label>\n  <button type="submit">Send message</button>\n</form>\n`,
 footer:`<footer class="site-footer"><p>© <span id="year"></span> Your Site</p><a href="./privacy.html">Privacy</a></footer>\n`
};
export function insertSnippet(name){if(snippets[name])insertAtCursor(snippets[name]);}
export async function drawAsset(){
  const base=state.root.replace(/\/$/,"")+"/assets";
  await host.request; // keep the host capability explicit for integrations
  await host.mkdir(base);
  await host.openPaint({fileName:"drawing.png",saveDirectory:base});
}
export async function editImage(path){
  await host.openPaint({path,fileName:path.split("/").pop(),saveDirectory:state.root.replace(/\/$/,"")+"/assets"});
}
export function relativeAssetPath(path){return relativePath(state.activePath||state.entry,path);}
export function imageTag(path){return '<img src="'+relativeAssetPath(path)+'" alt="Drawing">';}
export function currentHtml(){return getValue();}
export async function addMetadata(){
  const html=getValue();
  const block='<meta name="description" content="Describe this page for search and social previews.">\n<meta property="og:title" content="Your page title">\n<meta property="og:description" content="A short page description.">\n<meta name="theme-color" content="#101722">\n';
  const head=html.match(/<head[^>]*>/i);
  if(head)insertAtCursor(block);else insertAtCursor('<head>\n'+block+'</head>\n');
}
