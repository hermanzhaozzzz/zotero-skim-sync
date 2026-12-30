// Adapted from windingwind/zotero-plugin-template and zotero/make-it-red.
// The addon uses the sandbox that Zotero creates for this plugin.
var pluginScope = globalThis;

function install() {}
function uninstall() {}
function onMainWindowLoad() {}
function onMainWindowUnload() {}

async function startup({ rootURI }) {
  Services.scriptloader.loadSubScriptWithOptions(
    rootURI + "content/scripts/__addonRef__.js",
    { target: pluginScope, ignoreCache: true },
  );
  await Zotero.__addonInstance__.start();
}

async function shutdown() {
  await Zotero.__addonInstance__?.stop();
  delete Zotero.__addonInstance__;
}
