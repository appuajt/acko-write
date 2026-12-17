import { build, context } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const watch = process.argv.includes("--watch");
const version = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8")).version;
/** Where feedback is sent. Missing or empty means feedback is saved but not sent. */
const feedback = await readFile(new URL("./feedback.config.json", import.meta.url), "utf8")
  .then((text) => JSON.parse(text))
  .catch(() => ({ endpoint: "", token: "" }));
const outDir = new URL("./dist/", import.meta.url);

await mkdir(outDir, { recursive: true });

/** Figma loads the UI from a single HTML file, so the bundle is inlined. */
const inlineHtml = {
  name: "inline-html",
  setup(pluginBuild) {
    pluginBuild.onEnd(async (result) => {
      if (result.errors.length > 0) return;
      const js = await readFile(new URL("./dist/ui.js", import.meta.url), "utf8");
      const css = await readFile(new URL("./dist/ui.css", import.meta.url), "utf8").catch(() => "");
      await writeFile(
        new URL("./dist/ui.html", import.meta.url),
        `<!doctype html><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><style>${css}</style><div id="root"></div><script>${js}</script>`,
      );
    });
  },
};

/** Vite's "?raw" suffix, so the dictionary files import the same way in the
 *  web app and in the panel. */
const rawFiles = {
  name: "raw-files",
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: /\?raw$/ }, (args) => ({
      path: resolve(args.resolveDir, args.path.replace(/\?raw$/, "")),
      namespace: "raw",
    }));
    pluginBuild.onLoad({ filter: /.*/, namespace: "raw" }, async (args) => ({
      contents: await readFile(args.path, "utf8"),
      loader: "text",
    }));
  },
};

const shared = { bundle: true, target: "es2020", logLevel: "info", define: {
    __WRIGHT_VERSION__: JSON.stringify(version),
    __WRIGHT_FEEDBACK_URL__: JSON.stringify(feedback.endpoint ?? ""),
    __WRIGHT_FEEDBACK_TOKEN__: JSON.stringify(feedback.token ?? ""),
  },
};

const codeOptions = {
  ...shared,
  entryPoints: ["src/code.ts"],
  outfile: "dist/code.js",
};

const uiOptions = {
  ...shared,
  entryPoints: ["src/ui.tsx"],
  outfile: "dist/ui.js",
  jsx: "automatic",
  // The font is inlined as a data URL: plugins have no network, so it can't be fetched.
  loader: { ".woff2": "dataurl" },
  define: {
    "process.env.NODE_ENV": '"production"',
    __WRIGHT_VERSION__: JSON.stringify(version),
    __WRIGHT_FEEDBACK_URL__: JSON.stringify(feedback.endpoint ?? ""),
    __WRIGHT_FEEDBACK_TOKEN__: JSON.stringify(feedback.token ?? ""),
  },
  plugins: [rawFiles, inlineHtml],
};

if (watch) {
  const [codeCtx, uiCtx] = await Promise.all([context(codeOptions), context(uiOptions)]);
  await Promise.all([codeCtx.watch(), uiCtx.watch()]);
  console.log("watching for changes");
} else {
  await build(codeOptions);
  await build(uiOptions);
}
