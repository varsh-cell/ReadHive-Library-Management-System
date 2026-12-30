const net = require("net");
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");

const ROOT_DIR = __dirname;
const BACKEND_DIR = path.join(ROOT_DIR, "Backend");
const FRONTEND_DIR = path.join(ROOT_DIR, "frontend");
const MYSQL_BIN_DIR = "C:\\xampp\\mysql\\bin";
const MYSQLD_PATH = path.join(MYSQL_BIN_DIR, "mysqld.exe");
const MYSQL_INI_PATH = path.join(MYSQL_BIN_DIR, "my.ini");
const MYSQLADMIN_PATH = path.join(MYSQL_BIN_DIR, "mysqladmin.exe");

const children = [];
let startedMysqlByScript = false;
let shuttingDown = false;

function canConnect(port, host) {
    return new Promise((resolve) => {
        const socket = new net.Socket();
        socket.setTimeout(800);
        socket.once("connect", () => {
            socket.destroy();
            resolve(true);
        });
        socket.once("timeout", () => {
            socket.destroy();
            resolve(false);
        });
        socket.once("error", () => {
            socket.destroy();
            resolve(false);
        });
        socket.connect(port, host);
    });
}

async function isPortOpen(port) {
    return (await canConnect(port, "127.0.0.1")) || (await canConnect(port, "::1"));
}

async function waitForPort(port, label, timeoutMs = 20000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        if (await isPortOpen(port)) return true;
        await new Promise((r) => setTimeout(r, 400));
    }
    throw new Error(`${label} did not start on port ${port} within ${timeoutMs / 1000}s`);
}

function prefixStream(stream, tag, writer) {
    if (!stream) return;
    let buffer = "";
    stream.on("data", (chunk) => {
        buffer += chunk.toString();
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";
        for (const line of lines) {
            if (line.trim()) writer.write(`[${tag}] ${line}\n`);
        }
    });
    stream.on("end", () => {
        if (buffer.trim()) writer.write(`[${tag}] ${buffer}\n`);
    });
}

function spawnService(tag, command, args, cwd) {
    const child = spawn(command, args, {
        cwd,
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
    });
    prefixStream(child.stdout, tag, process.stdout);
    prefixStream(child.stderr, tag, process.stderr);
    children.push({ tag, child });
    return child;
}

async function ensureDatabase() {
    if (await isPortOpen(3306)) {
        console.log("[Database] MySQL is already running on port 3306.");
        return;
    }

    if (!fs.existsSync(MYSQLD_PATH)) {
        throw new Error(`MySQL binary not found at ${MYSQLD_PATH}. Start MySQL in XAMPP manually.`);
    }

    console.log("[Database] Starting XAMPP MySQL on port 3306...");
    const args = fs.existsSync(MYSQL_INI_PATH)
        ? [`--defaults-file=${MYSQL_INI_PATH}`, "--standalone"]
        : ["--standalone"];
    const mysqlProc = spawnService("Database", MYSQLD_PATH, args, MYSQL_BIN_DIR);
    startedMysqlByScript = true;

    mysqlProc.on("exit", (code) => {
        if (!shuttingDown) {
            console.error(`[Database] MySQL exited unexpectedly (code ${code}).`);
        }
    });

    await waitForPort(3306, "MySQL", 20000);
    console.log("[Database] MySQL is ready on port 3306.");
}

async function ensureBackend() {
    if (await isPortOpen(5000)) {
        console.log("[Backend] Server is already running on port 5000.");
        return;
    }

    console.log("[Backend] Starting Node.js backend on port 5000...");
    const backendProc = spawnService("Backend", process.execPath, ["server.js"], BACKEND_DIR);
    backendProc.on("exit", (code) => {
        if (!shuttingDown) {
            console.error(`[Backend] Exited with code ${code}.`);
            shutdown(code || 1);
        }
    });

    await waitForPort(5000, "Backend", 15000);
    console.log("[Backend] API ready at http://localhost:5000");
}

async function ensureFrontend() {
    if (await isPortOpen(5173)) {
        console.log("[Frontend] Vite dev server is already running on http://localhost:5173");
        return;
    }

    console.log("[Frontend] Starting Vite dev server on http://localhost:5173...");
    const viteBin = path.join(FRONTEND_DIR, "node_modules", "vite", "bin", "vite.js");
    const frontendProc = spawnService("Frontend", process.execPath, [viteBin], FRONTEND_DIR);
    frontendProc.on("exit", (code) => {
        if (!shuttingDown) {
            console.error(`[Frontend] Exited with code ${code}.`);
            shutdown(code || 1);
        }
    });

    await waitForPort(5173, "Frontend", 15000);
    console.log("[Frontend] App ready at http://localhost:5173");
}

function shutdown(exitCode = 0) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log("\nShutting down services...");

    for (const { tag, child } of children) {
        if (tag === "Database") continue;
        if (!child.killed) {
            try {
                child.kill();
            } catch {
                // Ignore cleanup errors
            }
        }
    }

    if (startedMysqlByScript && fs.existsSync(MYSQLADMIN_PATH)) {
        const stopMysql = spawn(MYSQLADMIN_PATH, ["-u", "root", "shutdown"], {
            windowsHide: true,
            stdio: "ignore",
        });
        stopMysql.on("exit", () => process.exit(exitCode));
        setTimeout(() => process.exit(exitCode), 3000);
        return;
    }

    process.exit(exitCode);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

async function main() {
    try {
        await ensureDatabase();
        await ensureBackend();
        await ensureFrontend();
        console.log("\nAll services running: Database (3306) + Backend (5000) + Frontend (5173)");
        console.log("Open http://localhost:5173 in your browser. Press Ctrl+C to stop.\n");

        // Keep process alive when all services were already started externally
        if (children.length === 0) {
            setInterval(() => {}, 60000);
        }
    } catch (err) {
        console.error("Startup failed:", err.message || err);
        shutdown(1);
    }
}

main();
