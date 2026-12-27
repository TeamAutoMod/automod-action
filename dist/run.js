import { readFile } from "node:fs/promises";
import { ApiError, Client } from "./api.js";
import { changesOf, isObject, minimalPatch, parseSettingsFile, show } from "./settings.js";
const bool = (value) => ["true", "yes", "1"].includes(value.trim().toLowerCase());
function json(name, text) {
    try {
        return JSON.parse(text);
    }
    catch {
        throw new Error(`The input ${name} is not valid JSON.`);
    }
}
export async function run(io) {
    const token = io.input("token").trim();
    if (!token) {
        io.error("The input token is required: pass an API key from a secret, e.g. token: ${{ secrets.AUTOMOD_API_KEY }}.");
        return 1;
    }
    io.mask(token);
    const client = new Client({ token, baseUrl: io.input("api-url") || "https://api.automod.xyz", fetch: io.fetch, sleep: io.sleep });
    const command = io.input("command") || "apply-settings";
    try {
        const me = (await client.call("GET", "/v1/me")).data;
        await io.output("guild-id", me.guild_id);
        const base = `/v1/guilds/${me.guild_id}`;
        switch (command) {
            case "apply-settings":
                return await applySettings(io, client, base);
            case "send-message":
                return await sendMessage(io, client, base);
            case "run-automation":
                return await runAutomation(io, client, base);
            case "check":
                io.info(`The key works for server ${me.guild_id}.`);
                return 0;
            default:
                io.error(`Unknown command "${command}". Use apply-settings, send-message, run-automation or check.`);
                return 1;
        }
    }
    catch (error) {
        io.error(error instanceof ApiError || error instanceof Error ? error.message : String(error));
        return 1;
    }
}
async function applySettings(io, client, base) {
    const file = io.input("file") || "automod.json";
    const dryRun = bool(io.input("dry-run"));
    const modules = parseSettingsFile(await io.readFile(file));
    const rows = [];
    const changed = [];
    let failed = 0;
    for (const [module, desired] of modules) {
        try {
            const current = await client.call("GET", `${base}/config/${module}`);
            const patch = minimalPatch(current.data, desired);
            if (!patch) {
                io.info(`${module}: up to date`);
                continue;
            }
            changed.push(module);
            const changes = changesOf(current.data, patch);
            for (const c of changes) {
                io.info(`${module}.${c.path}: ${show(c.from)} -> ${show(c.to)}`);
                rows.push(`| ${module} | \`${c.path}\` | \`${show(c.from)}\` | \`${show(c.to)}\` |`);
            }
            if (!dryRun) {
                // If-Match: a change made in the dashboard since the read fails instead of being overwritten.
                await client.call("PATCH", `${base}/config/${module}`, patch, { "content-type": "application/merge-patch+json", ...(current.etag ? { "if-match": current.etag } : {}) });
            }
        }
        catch (error) {
            failed++;
            io.error(`${module}: ${error.message}`);
            rows.push(`| ${module} | | failed | ${error.message.replaceAll("|", "\\|")} |`);
        }
    }
    await io.output("changed", changed.join(","));
    const head = dryRun ? "AutoMod settings: planned changes" : "AutoMod settings: applied";
    const body = rows.length ? `| Module | Field | Before | After |\n|---|---|---|---|\n${rows.join("\n")}` : "Everything is up to date.";
    await io.summary(`### ${head}\n\n${body}\n`);
    return failed ? 1 : 0;
}
async function sendMessage(io, client, base) {
    const channel = io.input("channel-id").trim();
    const text = io.input("message");
    if (!channel || !text) {
        io.error("send-message needs channel-id and message.");
        return 1;
    }
    // Plain text, or a message copied as JSON from the Message Studio.
    const parsed = text.trim().startsWith("{") ? json("message", text) : null;
    const message = isObject(parsed) ? parsed : { mode: "embeds", content: text };
    const sent = await client.call("POST", `${base}/messages`, { channel_id: channel, message });
    await io.output("message-url", sent.data.url);
    io.info(`Sent: ${sent.data.url}`);
    return 0;
}
async function runAutomation(io, client, base) {
    const id = io.input("automation-id").trim();
    if (!id) {
        io.error("run-automation needs automation-id.");
        return 1;
    }
    const raw = io.input("body");
    const body = raw ? json("body", raw) : {};
    if (!isObject(body)) {
        io.error("The input body must be a JSON object.");
        return 1;
    }
    const result = await client.call("POST", `${base}/automations/${encodeURIComponent(id)}/runs`, { body });
    await io.output("status", result.data.status);
    io.info(`Automation finished: ${result.data.status}`);
    return result.data.status === "success" ? 0 : 1;
}
export const fileReader = (path) => readFile(path, "utf8");
