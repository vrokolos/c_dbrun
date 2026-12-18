#!/usr/bin/env node
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { DBRun, DbRunOptions } from "./dbrun";

type CliArgs = {
    file?: string;
    line: number;
    col: number;
    kind: number;
    format: string;
    connection?: string;
    name?: string;
    rowLimit?: number;
    config?: string;
    newwindow: boolean;
    listConnections: boolean;
    help: boolean;
};

type Config = {
    connection?: string;
    connections?: { [name: string]: string };
    default?: string;
    rowLimit?: number;
};

const NO_COLOR = process.env.NO_COLOR !== undefined || process.env.DBRUN_NO_COLOR !== undefined;
const C = {
    bold: NO_COLOR ? "" : "\x1b[1m",
    cyan: NO_COLOR ? "" : "\x1b[36m",
    green: NO_COLOR ? "" : "\x1b[32m",
    yellow: NO_COLOR ? "" : "\x1b[33m",
    reset: NO_COLOR ? "" : "\x1b[0m",
};

function colorizeStatus(text: string): string {
    if (NO_COLOR) return text;
    return text
        .replace(/^dbrun(?=[\s:])/, `${C.bold}${C.cyan}dbrun${C.reset}`)
        .replace(/rows: \[\d+\/\d+\]/, `${C.green}$&${C.reset}`)
        .replace(/time: \d+ ms/, `${C.yellow}$&${C.reset}`);
}

function printHelp(): void {
    const text = `dbrun - run SQL from the command line (Zed/terminal friendly)

Usage:
  dbrun [options] [file]

Options:
  -f, --file <path>         SQL file to run (default: positional arg or stdin)
  -l, --line <n>            1-based cursor line (default: 0 = whole file)
      --col <n>             1-based cursor column (default: 0)
  -k, --kind <0|1|2|3>      0=whole file, 1=current query, 2=describe word, 3=reload object (default: 1 when --line given, else 0)
      --format <fmt>        text | csv | insert (default: text)
  -c, --connection <str>    DB connection string
  -n, --name <name>         Named connection from config
      --row-limit <n>       Max rows to fetch (default: config or 10)
      --config <path>       Config file path (default: ~/.dbrun.json)
      --list-connections    List configured connection names and exit
      --newwindow           Alias for "return result only" (accepted for VS Code parity)
  -h, --help                Show this help

Connection resolution:
  --connection > DBRUN_CONNECTION env > --name/DBRUN_NAME > config.default > config.connection

Config file (~/.dbrun.json):
  {
    "connection": "user/pass@host:1521/db",
    "connections": {
      "dev": "user/pass@host:1521/dev",
      "pg": "postgres://user:pass@host:5432/db"
    },
    "default": "dev",
    "rowLimit": 10
  }

Examples:
  dbrun --kind 1 --line 12 --file query.sql
  dbrun -k 2 -l 12 --col 5 -f query.sql            # describe object under cursor
  dbrun -k 0 -f script.sql -c "user/pass@host/db"   # run whole file
  dbrun -k 1 -l $ZED_ROW -f $ZED_FILE --format csv  # Zed task
`;
    console.log(text);
}

function parseArgs(argv: string[]): CliArgs {
    const args: CliArgs = {
        line: 0,
        col: 0,
        kind: -1,
        format: "text",
        newwindow: false,
        listConnections: false,
        help: false,
    };

    const rest: string[] = [];
    for (let i = 2; i < argv.length; i++) {
        const a = argv[i];
        const next = () => {
            i++;
            if (i >= argv.length) {
                throw new Error(`Missing value for ${a}`);
            }
            return argv[i];
        };
        if (a === "--help" || a === "-h") { args.help = true; }
        else if (a === "--list-connections") { args.listConnections = true; }
        else if (a === "--newwindow") { args.newwindow = true; }
        else if (a === "--file" || a === "-f") { args.file = next(); }
        else if (a === "--line" || a === "-l") { args.line = parseInt(next(), 10); }
        else if (a === "--col") { args.col = parseInt(next(), 10); }
        else if (a === "--kind" || a === "-k") { args.kind = parseInt(next(), 10); }
        else if (a === "--format") { args.format = next(); }
        else if (a === "--connection" || a === "-c") { args.connection = next(); }
        else if (a === "--name" || a === "-n") { args.name = next(); }
        else if (a === "--row-limit") { args.rowLimit = parseInt(next(), 10); }
        else if (a === "--config") { args.config = next(); }
        else if (a === "--") { rest.push(...argv.slice(i + 1)); break; }
        else if (a.startsWith("-")) { throw new Error(`Unknown argument: ${a}`); }
        else { rest.push(a); }
    }

    if (!args.file && rest.length > 0) {
        args.file = rest[0];
    }

    if (args.kind === -1) {
        args.kind = args.line > 0 ? 1 : 0;
    }

    return args;
}

function loadConfig(configPath?: string): Config {
    const p = configPath
        || process.env.DBRUN_CONFIG
        || path.join(os.homedir(), ".dbrun.json");
    try {
        if (fs.existsSync(p)) {
            const raw = fs.readFileSync(p, "utf8");
            return JSON.parse(raw) as Config;
        }
    } catch (ex) {
        console.error(`dbrun: failed to read config ${p}: ${String(ex)}`);
    }
    return {};
}

function resolveConnection(args: CliArgs, config: Config): string {
    if (args.connection) { return args.connection; }
    if (process.env.DBRUN_CONNECTION) { return process.env.DBRUN_CONNECTION; }

    const name = args.name || process.env.DBRUN_NAME || config.default;
    const connections = config.connections || {};
    if (name && connections[name]) {
        return connections[name];
    }
    if (name && !connections[name]) {
        const names = Object.keys(connections);
        if (names.length > 0) {
            throw new Error(`Connection "${name}" not found. Available: ${names.join(", ")}`);
        }
    }
    if (config.connection) { return config.connection; }

    const names = Object.keys(connections);
    if (names.length > 0) {
        return connections[names[0]];
    }
    return "";
}

function detectEol(text: string): string {
    return text.includes("\r\n") ? "\r\n" : "\n";
}

async function readInput(file?: string): Promise<{ text: string; filePath?: string }> {
    if (file) {
        const filePath = path.resolve(file);
        return { text: fs.readFileSync(filePath, "utf8"), filePath };
    }

    if (process.stdin.isTTY) {
        throw new Error("No input file provided. Pass --file <path> or pipe SQL via stdin.");
    }

    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return { text: Buffer.concat(chunks).toString("utf8") };
}

async function main(): Promise<void> {
    const args = parseArgs(process.argv);

    if (args.help) {
        printHelp();
        return;
    }

    const config = loadConfig(args.config);

    if (args.listConnections) {
        const connections = config.connections || {};
        const names = Object.keys(connections);
        if (names.length === 0) {
            console.log("(no named connections in config)");
        } else {
            const def = config.default;
            for (const n of names) {
                const marker = n === def ? "*" : " ";
                console.log(`${marker} ${n} = ${connections[n]}`);
            }
        }
        return;
    }

    const connectionString = resolveConnection(args, config);
    if (!connectionString) {
        throw new Error("No connection string defined. Use --connection, DBRUN_CONNECTION, or ~/.dbrun.json.");
    }

    const rowLimit = args.rowLimit ?? (typeof config.rowLimit === "number" ? config.rowLimit : 10);
    const input = await readInput(args.file);
    const eol = detectEol(input.text);

    const db = new DBRun();
    db.extraLog = (data: any) => {
        // Route status/timing to stderr so stdout stays clean for result piping.
        console.error(colorizeStatus(String(data)));
    };

    const options = new DbRunOptions();
    options.fileText = input.text;
    options.connectionString = connectionString;
    options.rowLimit = rowLimit;
    // kind 3 (reload object) uses the special -99 sentinel expected by DBRun.FetchQuery.
    options.currentLine = args.kind === 3 ? -99 : args.line;
    options.currentCol = args.col;
    options.eol = eol;
    options.format = args.format;

    const output = await db.go(options);

    // For reload-object (kind 3), emit the fetched DDL. Also allow writing back with --file.
    if (args.kind === 3) {
        const ddlParts: string[] = [];
        for (const name of Object.keys(output.files)) {
            ddlParts.push(output.files[name].join(eol));
        }
        const ddl = ddlParts.join(eol + eol);
        if (args.file && ddl) {
            fs.writeFileSync(path.resolve(args.file), ddl, "utf8");
            console.error(`dbrun: wrote ${Object.keys(output.files).join(", ")} to ${args.file}`);
        } else if (ddl) {
            console.log(ddl);
        }
    }

    if (output.newParams.length > 0) {
        console.error(`dbrun: missing params (add to file): ${output.newParams.map(p => `--${p}=null`).join(" ")}`);
    }

    if (output.errorPosition) {
        const fileLabel = input.filePath ?? "<stdin>";
        console.error(`dbrun: error at ${fileLabel}:${output.errorPosition.line}:${output.errorPosition.col + 1}`);
    }

    // For describe-object (kind 2), show DDL files (if any) and any table output.
    if (args.kind === 2) {
        for (const name of Object.keys(output.files)) {
            console.error(`-- ${name}`);
            console.log(output.files[name].join(eol));
            console.log("");
        }
    }

    if (output.output !== "") {
        console.log(output.output);
    }

    // Exit non-zero when the DB reported an error and there was no data output.
    if (output.errorPosition && output.output === "" && Object.keys(output.files).length === 0) {
        process.exitCode = 1;
    }
}

main().catch((ex) => {
    console.error(`dbrun: ${ex instanceof Error ? ex.message : String(ex)}`);
    process.exit(1);
});
