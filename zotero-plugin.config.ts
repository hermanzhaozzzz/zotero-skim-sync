import { defineConfig } from "zotero-plugin-scaffold";
import pkg from "./package.json";

// A fixture build runs only against the specified synthetic PDF and parent.
const sample = process.env.SKIM_SYNC_TEST;
const fixture = sample ? JSON.parse(sample) : null;
if (
  sample &&
  (!fixture ||
    !/^[A-Z0-9]{8}$/.test(fixture.parent) ||
    !/^[A-Z0-9]{8}$/.test(fixture.pdf) ||
    !/^\/tmp\/SkimSync-[A-Z0-9]+$/.test(fixture.dir) ||
    !fixture.title?.startsWith("SkimSync 测试 "))
) {
  throw new Error("Invalid test scope");
}
const id = fixture
  ? "skimsync-fixture@hermanzhaozzzz.github.io"
  : pkg.config.addonID;

export default defineConfig({
  source: ["src", "addon"],
  dist: ".scaffold/build",
  name: pkg.config.addonName,
  id,
  namespace: pkg.config.addonRef,
  updateURL: `https://github.com/{{owner}}/{{repo}}/releases/download/release/${
    pkg.version.includes("-") ? "update-beta.json" : "update.json"
  }`,
  xpiDownloadLink:
    "https://github.com/{{owner}}/{{repo}}/releases/download/v{{version}}/{{xpiName}}.xpi",

  build: {
    assets: ["addon/**/*.*"],
    define: {
      ...pkg.config,
      addonID: id,
      addonName: pkg.config.addonName + (fixture ? " (fixture)" : ""),
      author: pkg.author,
      description: pkg.description,
      homepage: pkg.homepage,
      buildVersion: pkg.version,
      buildTime: "{{buildTime}}",
    },
    prefs: {
      prefix: pkg.config.prefsPrefix,
    },
    esbuildOptions: [
      {
        entryPoints: ["src/index.ts"],
        define: {
          __fixture__: JSON.stringify(fixture),
        },
        bundle: true,
        target: "firefox140",
        outfile: `.scaffold/build/addon/content/scripts/${pkg.config.addonRef}.js`,
      },
    ],
  },

  test: {
    waitForPlugin: `() => Zotero.${pkg.config.addonInstance}?.status?.ready`,
  },

  // If you need to see a more detailed log, uncomment the following line:
  // logLevel: "trace",
});
