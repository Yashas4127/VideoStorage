const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const readline = require("node:readline");
const { spawn, execFile } = require("node:child_process");
const { promisify } = require("node:util");

const execFileAsync = promisify(execFile);
const ROOT = __dirname;

const children = new Set();
const containersStartedHere = new Set();

let shuttingDown = false;

// Infrastructure services
const services = [
    {
        name: "MongoDB",
        port: 27017,
        image: "mongo:7",
        candidates: ["mongo", "ourcloud-mongo"]
    },
    {
        name: "Redis",
        port: 6379,
        image: "redis:7-alpine",
        candidates: ["reverent_newton", "redis", "ourcloud-redis"]
    },
    {
        name: "Kafka",
        port: 9092,
        image: "apache/kafka:3.8.0",
        candidates: ["kafka", "ourcloud-kafka"]
    }
];

// Utility functions
function log(message) {
    console.log(`[OurCloud] ${message}`);
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// Check whether a port is open
function isPortOpen(port) {
    return new Promise(resolve => {
        const socket = net.createConnection({
            host: "127.0.0.1",
            port
        });

        function finish(open) {
            socket.destroy();
            resolve(open);
        }

        socket.setTimeout(800);

        socket.once("connect", () => finish(true));
        socket.once("timeout", () => finish(false));
        socket.once("error", () => finish(false));
    });
}

// Wait for a service to become available
async function waitForPort(port, name, timeoutMs = 90000) {
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
        if (shuttingDown) {
            throw new Error("Startup cancelled");
        }

        if (await isPortOpen(port)) {
            return;
        }

        await sleep(500);
    }

    throw new Error(`${name} failed to start on port ${port}`);
}

// Execute Docker commands
async function runDocker(args) {
    try {
        const { stdout } = await execFileAsync("docker", args, {
            cwd: ROOT,
            timeout: 30000
        });

        return stdout.trim();

    } catch (error) {
        throw new Error(
            `Docker error: ${(error.stderr || error.message).trim()}`
        );
    }
}

// Start Docker containers
async function ensureContainer(service) {

    if (await isPortOpen(service.port)) {
        log(`${service.name} is already running`);
        return;
    }

    const output = await runDocker([
        "ps", "-a", "--format", "{{.Names}}"
    ]);

    const containers = output.split(/\r?\n/).filter(Boolean);

    const existing = service.candidates.find(
        name => containers.includes(name)
    );

    if (existing) {

        const running = await runDocker([
            "inspect",
            "--format",
            "{{.State.Running}}",
            existing
        ]);

        if (running !== "true") {
            await runDocker(["start", existing]);
            containersStartedHere.add(existing);
        }

    } else {

        const name = `ourcloud-${service.name.toLowerCase()}`;

        await runDocker([
            "run", "-d",
            "--name", name,
            "-p", `${service.port}:${service.port}`,
            service.image
        ]);

        containersStartedHere.add(name);
    }

    await waitForPort(service.port, service.name);

    log(`${service.name} started successfully`);
}

// Start a Node.js application
function startProcess(
    name,
    directory,
    entrypoint,
    args = [],
    overrides = {}
) {

    if (shuttingDown) {
        throw new Error("Startup cancelled");
    }

    const child = spawn(process.execPath, [entrypoint, ...args], {
        cwd: directory,
        env: {
            ...process.env,
            ...overrides,
            KAFKAJS_NO_PARTITIONER_WARNING: "1"
        },
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true
    });

    child.name = name;

    children.add(child);

    // Application logs
    const stdout = readline.createInterface({
        input: child.stdout
    });

    stdout.on("line", line => {

        if (!line.trim()) return;

        // Hide repetitive maintenance logs
        if (
            name === "maintenance" &&
            /^\[maintenance\]\s+scrubbing\s+/i.test(line.trim())
        ) {
            return;
        }

        console.log(`[${name}] ${line}`);
    });

    // Preserve warnings and errors
    const stderr = readline.createInterface({
        input: child.stderr
    });

    stderr.on("line", line => {

        if (!line.trim()) return;

        console.error(`[${name}] ${line}`);
    });

    // Handle startup errors
    child.once("error", error => {

        console.error(
            `[OurCloud] ${name} failed: ${error.message}`
        );

        if (!shuttingDown) {
            void shutdown(1);
        }
    });

    // Handle unexpected termination
    child.once("exit", (code, signal) => {

        children.delete(child);

        if (!shuttingDown) {

            console.error(
                `[OurCloud] ${name} stopped unexpectedly`
            );

            if (signal) {
                console.error(`Signal: ${signal}`);
            }

            void shutdown(code || 1);
        }
    });

    return child;
}

// HTTP health check
async function waitForHttp(url, label, expectedStatus = 200) {

    const deadline = Date.now() + 60000;

    while (Date.now() < deadline) {

        if (shuttingDown) {
            throw new Error("Startup cancelled");
        }

        try {
            const response = await fetch(url, {
                signal: AbortSignal.timeout(2000)
            });

            const status = response.status;

            if (response.body) {
                await response.body.cancel();
            }

            if (status === expectedStatus) {
                return;
            }

        } catch {
            // Service is still starting
        }

        await sleep(500);
    }

    throw new Error(`${label} failed health check: ${url}`);
}

// Stop a Node.js process
async function stopChild(child) {

    if (child.exitCode !== null || child.signalCode !== null) {
        return;
    }

    const exited = new Promise(resolve => {
        child.once("exit", resolve);
    });

    child.kill();

    await Promise.race([
        exited,
        sleep(3000)
    ]);

    // Force termination if still running
    if (child.exitCode === null && child.signalCode === null) {

        child.kill("SIGKILL");

        await Promise.race([
            exited,
            sleep(2000)
        ]);
    }
}

// Shutdown all application services
async function shutdown(exitCode = 0) {

    if (shuttingDown) return;

    shuttingDown = true;

    console.log("");
    log("Stopping OurCloud services...");

    // Stop all child processes
    await Promise.all([...children].map(stopChild));

    // Stop only containers started by this launcher
    for (const container of containersStartedHere) {

        try {
            await runDocker(["stop", container]);

            log(`Stopped container: ${container}`);

        } catch (error) {
            console.error(error.message);
            exitCode = 1;
        }
    }

    log("Shutdown completed");

    process.exit(exitCode);
}

// Validate project files
function checkDependencies() {

    const required = [
        ["storage-node", "index.js"],
        ["gateway", "index.js"],
        ["processing-worker", "index.js"],
        ["maintenance", "index.js"]
    ];

    for (const [directory, file] of required) {

        const requiredFiles = [
            ".env",
            file,
            "node_modules"
        ];

        for (const item of requiredFiles) {

            if (!fs.existsSync(path.join(ROOT, directory, item))) {
                throw new Error(
                    `Missing ${directory}/${item}`
                );
            }
        }
    }

    const vitePath = path.join(
        ROOT,
        "dashboard",
        "node_modules",
        "vite",
        "bin",
        "vite.js"
    );

    if (!fs.existsSync(vitePath)) {
        throw new Error(
            "Dashboard dependencies missing. Run npm install in dashboard."
        );
    }

    const nodesPath = path.join(ROOT, "shared", "nodes.json");

    if (!fs.existsSync(nodesPath)) {
        throw new Error("Missing shared/nodes.json");
    }
}

// Main function
async function main() {

    console.log("");
    console.log("========================================");
    console.log("           OurCloud Launcher");
    console.log("========================================");
    console.log("");

    // STEP 1: Validate dependencies
    log("Checking dependencies...");

    checkDependencies();

    log("Dependencies verified");

    // STEP 2: Start infrastructure
    log("Starting infrastructure...");

    for (const service of services) {

        if (shuttingDown) return;

        await ensureContainer(service);
    }

    await sleep(5000);

    // STEP 3: Load storage configuration
    const nodes = JSON.parse(
        fs.readFileSync(
            path.join(ROOT, "shared", "nodes.json"),
            "utf8"
        )
    );

    const storageDir = path.join(ROOT, "storage-node");

    // STEP 4: Start storage nodes
    log("Starting storage nodes...");

    for (const node of nodes) {

        const port = new URL(node.url).port;

        startProcess(
            `storage-${node.id}`,
            storageDir,
            "--env-file=.env",
            ["index.js"],
            {
                NODE_ID: node.id,
                ZONE: node.zone,
                PORT: port,
                DATA_DIR: path.join(
                    storageDir,
                    "data",
                    node.id
                )
            }
        );
    }

    // Check storage node health
    for (const node of nodes) {

        await waitForHttp(
            `${node.url}/health`,
            `Storage node ${node.id}`
        );
    }

    log(`All ${nodes.length} storage nodes are healthy`);

    // STEP 5: Start API Gateway
    log("Starting API Gateway...");

    startProcess(
        "gateway",
        path.join(ROOT, "gateway"),
        "--env-file=.env",
        ["index.js"]
    );

    await waitForHttp(
        "http://127.0.0.1:3000/accounts/me",
        "Gateway",
        401
    );

    // STEP 6: Start processing worker
    log("Starting video processing worker...");

    startProcess(
        "processing-worker",
        path.join(ROOT, "processing-worker"),
        "--env-file=.env",
        ["index.js"]
    );

    // STEP 7: Start maintenance service
    log("Starting storage maintenance service...");

    startProcess(
        "maintenance",
        path.join(ROOT, "maintenance"),
        "--env-file=.env",
        ["index.js"]
    );

    // STEP 8: Start OurCloud dashboard
    log("Starting dashboard...");

    startProcess(
        "dashboard",
        path.join(ROOT, "dashboard"),
        "node_modules/vite/bin/vite.js",
        ["--host", "0.0.0.0"]
    );

    // STEP 9: Verify OurCloud dashboard
    await waitForHttp(
        "http://127.0.0.1:5173/",
        "Dashboard"
    );

    // Display application URLs
    console.log("");
    console.log("========================================");
    console.log("       OurCloud Startup Completed");
    console.log("========================================");
    console.log("");

    console.log("OurCloud   : http://127.0.0.1:5173");
    console.log("Gateway    : http://127.0.0.1:3000");

    console.log("");
    console.log("Press Ctrl+C to stop all services.");
    console.log("========================================");
}

// Handle Ctrl+C
process.on("SIGINT", () => void shutdown(0));

// Handle termination signal
process.on("SIGTERM", () => void shutdown(0));

// Start OurCloud
main().catch(error => {

    if (!shuttingDown) {

        console.error(
            `[OurCloud] Startup failed: ${error.message}`
        );

        void shutdown(1);
    }
});