import { packager } from "@electron/packager";
import { execFileSync } from "node:child_process";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const pkg = JSON.parse(await readFile(new URL("package.json", import.meta.url), "utf8"));
const version = (await readFile(new URL("../../VERSION", import.meta.url), "utf8")).trim().replace(/^v/, "");
const temporary = await mkdtemp(join(tmpdir(), "infinite-canvas-desktop-"));
try {
    const require = createRequire(import.meta.url);
    const cliRequire = createRequire(require.resolve("@basketikun/infinite-canvas/package.json"));
    let pnpmBin;
    try {
        const pnpm = await import(pathToFileURL(join(dirname(cliRequire.resolve("pnpm/package.json")), "native-binary.mjs")).href);
        pnpmBin = pnpm.resolveInstalledBinary();
    } catch {
        pnpmBin = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
    }
    await cp(new URL("main.mjs", import.meta.url), join(temporary, "main.mjs"));
    await cp(new URL("assets/icon.png", import.meta.url), join(temporary, "icon.png")).catch(() => {});
    await writeFile(join(temporary, "package.json"), JSON.stringify({ name: "infinite-canvas", productName: pkg.productName, author: pkg.author, version, type: "module", main: "main.mjs" }));
    const outDir = process.env.DESKTOP_OUT_DIR || fileURLToPath(new URL("dist/", import.meta.url));
    await packager({
        dir: temporary, out: outDir, name: pkg.productName, appVersion: version,
        appBundleId: "com.infinitecanvas.desktop", electronVersion: pkg.devDependencies.electron,
        icon: fileURLToPath(new URL("assets/icon.ico", import.meta.url)),
        asar: false, prune: false, overwrite: true,
        afterCopy: [async ({ buildPath }) => {
            const cliSrc = fileURLToPath(new URL("../cli/", import.meta.url));
            const cliDest = join(buildPath, "cli");
            const cliPkg = JSON.parse(await readFile(join(cliSrc, "package.json"), "utf8"));
            delete cliPkg.devDependencies;
            cliPkg.version = version;
            await cp(join(cliSrc, "dist"), join(cliDest, "dist"), { recursive: true });
            for (const extra of ["agent-instructions.md", "README.md"]) {
                await cp(join(cliSrc, extra), join(cliDest, extra)).catch(() => {});
            }
            await writeFile(join(cliDest, "package.json"), JSON.stringify(cliPkg, null, 2));
            const args = ["install", "--prod", "--ignore-scripts", "--ignore-workspace", "--prefer-offline", "--config.node-linker=hoisted"];
            if (process.platform === "win32" && /\.(?:cmd|bat)$/i.test(pnpmBin)) {
                const command = `${/\s/.test(pnpmBin) ? `""${pnpmBin}" ${args.join(" ")}"` : `${pnpmBin} ${args.join(" ")}`}`;
                execFileSync(process.env.ComSpec ?? "cmd.exe", ["/d", "/s", "/c", command], { cwd: cliDest, stdio: "inherit" });
            } else {
                execFileSync(pnpmBin, args, { cwd: cliDest, stdio: "inherit" });
            }
        }],
    });
} finally {
    await rm(temporary, { recursive: true, force: true });
}
