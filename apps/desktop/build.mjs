import { packager } from "@electron/packager";
import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const IA32_ELECTRON_VERSION = "43.10.1";

const { values } = parseArgs({
    options: {
        arch: { type: "string" },
        zip: { type: "boolean", default: false },
        out: { type: "string" },
    },
    strict: false,
});

const pkg = JSON.parse(await readFile(new URL("package.json", import.meta.url), "utf8"));
const version = (await readFile(new URL("../../VERSION", import.meta.url), "utf8")).trim().replace(/^v/, "");
const requestedArch = String(values.arch ?? process.env.DESKTOP_ARCH ?? process.arch).toLowerCase();
const normalizedArch = requestedArch === "x32" ? "ia32" : requestedArch;
const targetArchs = normalizedArch === "all" ? ["x64", "ia32"] : [normalizedArch];

for (const arch of targetArchs) {
    if (!["x64", "ia32", "arm64"].includes(arch)) {
        throw new Error(`Unsupported target architecture: ${arch}. Expected x64, ia32 (x32), arm64, or all.`);
    }
}

const outDir = resolve(String(values.out ?? process.env.DESKTOP_OUT_DIR ?? fileURLToPath(new URL("dist/", import.meta.url))));
await mkdir(outDir, { recursive: true });

async function resolvePnpmBinary() {
    try {
        const require = createRequire(import.meta.url);
        const cliRequire = createRequire(require.resolve("@basketikun/infinite-canvas/package.json"));
        const pnpm = await import(pathToFileURL(join(dirname(cliRequire.resolve("pnpm/package.json")), "native-binary.mjs")).href);
        return pnpm.resolveInstalledBinary();
    } catch {
        return process.platform === "win32" ? "pnpm.cmd" : "pnpm";
    }
}

function runPnpmInstall(cwd, pnpmBin) {
    const args = ["install", "--prod", "--ignore-scripts", "--ignore-workspace", "--prefer-offline", "--config.node-linker=hoisted"];
    const registry = process.env.NPM_CONFIG_REGISTRY || process.env.npm_config_registry;
    if (registry) args.push(`--registry=${registry}`);
    if (process.platform === "win32" && /\.(?:cmd|bat)$/i.test(pnpmBin)) {
        const command = `${/\s/.test(pnpmBin) ? `""${pnpmBin}" ${args.join(" ")}"` : `${pnpmBin} ${args.join(" ")}`}`;
        execFileSync(process.env.ComSpec ?? "cmd.exe", ["/d", "/s", "/c", command], { cwd, stdio: "inherit" });
    } else {
        execFileSync(pnpmBin, args, { cwd, stdio: "inherit" });
    }
}

function createUtf8Zip(sourceDir, folderName, zipPath) {
    const pythonCmd = process.platform === "win32" ? "python" : "python3";
    const script = [
        "import os, sys, zipfile",
        "source_dir, folder_name, zip_path = sys.argv[1], sys.argv[2], sys.argv[3]",
        "if os.path.exists(zip_path): os.remove(zip_path)",
        "with zipfile.ZipFile(zip_path, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:",
        "    for root, dirs, files in os.walk(source_dir):",
        "        dirs.sort()",
        "        files.sort()",
        "        for name in files:",
        "            full = os.path.join(root, name)",
        "            rel = os.path.relpath(full, source_dir).replace(os.sep, '/')",
        "            zf.write(full, f'{folder_name}/{rel}')",
    ].join("\n");
    execFileSync(pythonCmd, ["-c", script, sourceDir, folderName, zipPath], { stdio: "inherit" });
}

function electronVersionForArch(arch) {
    return arch === "ia32" ? IA32_ELECTRON_VERSION : pkg.devDependencies.electron;
}

function archLabel(arch) {
    return arch === "ia32" ? "x32" : arch;
}

const pnpmBin = await resolvePnpmBinary();
const temporary = await mkdtemp(join(tmpdir(), "infinite-canvas-desktop-"));

try {
    await cp(new URL("main.mjs", import.meta.url), join(temporary, "main.mjs"));
    await cp(new URL("assets/icon.png", import.meta.url), join(temporary, "icon.png")).catch(() => {});
    await writeFile(
        join(temporary, "package.json"),
        JSON.stringify({ name: "infinite-canvas", productName: pkg.productName, author: pkg.author, version, type: "module", main: "main.mjs" }),
    );

    const cliSrc = fileURLToPath(new URL("../cli/", import.meta.url));
    const cliPkg = JSON.parse(await readFile(join(cliSrc, "package.json"), "utf8"));
    delete cliPkg.devDependencies;
    cliPkg.version = version;

    for (const arch of targetArchs) {
        const electronVersion = electronVersionForArch(arch);
        const label = archLabel(arch);
        console.log(`\n==> Packaging ${pkg.productName} v${version} for win32-${arch} (${label}) with Electron ${electronVersion}`);
        const appPaths = await packager({
            dir: temporary,
            out: outDir,
            name: pkg.productName,
            platform: "win32",
            arch,
            appVersion: version,
            appBundleId: "com.infinitecanvas.desktop",
            electronVersion,
            icon: fileURLToPath(new URL("assets/icon.ico", import.meta.url)),
            asar: false,
            prune: false,
            overwrite: true,
            afterCopy: [async ({ buildPath }) => {
                const cliDest = join(buildPath, "cli");
                await cp(join(cliSrc, "dist"), join(cliDest, "dist"), { recursive: true });
                for (const extra of ["agent-instructions.md", "README.md"]) {
                    await cp(join(cliSrc, extra), join(cliDest, extra)).catch(() => {});
                }
                await writeFile(join(cliDest, "package.json"), JSON.stringify(cliPkg, null, 2));
                runPnpmInstall(cliDest, pnpmBin);
            }],
        });

        for (const builtDir of appPaths) {
            const exePath = join(builtDir, `${pkg.productName}.exe`);
            const cliEntry = join(builtDir, "resources", "app", "cli", "dist", "index.js");
            await stat(exePath);
            await stat(cliEntry);
            console.log(`==> Verified package: ${builtDir}`);

            if (values.zip) {
                const zipName = `${pkg.productName}-Portable-${version}-win-${label}.zip`;
                const zipPath = join(outDir, zipName);
                const folderName = `${pkg.productName}-win32-${label}`;
                console.log(`==> Creating Portable ZIP: ${zipPath}`);
                createUtf8Zip(builtDir, folderName, zipPath);
            }
        }
    }
} finally {
    await rm(temporary, { recursive: true, force: true });
}
