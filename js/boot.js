// Marks the page as script-capable before first paint; browsers without module support keep the static page.
if ("noModule" in HTMLScriptElement.prototype) document.documentElement.classList.add("js");
