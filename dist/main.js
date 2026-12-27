import { randomUUID } from "node:crypto";
import { appendFile } from "node:fs/promises";
import { fileReader, run } from "./run.js";
// Entry point on the runner: inputs from INPUT_* variables, outputs and summary through the files
// GitHub names in GITHUB_OUTPUT and GITHUB_STEP_SUMMARY, annotations as workflow commands.
const input = (name) => process.env[`INPUT_${name.toUpperCase()}`] ?? "";
async function append(variable, text) {
    const path = process.env[variable];
    if (path)
        await appendFile(path, text);
}
const escape = (text) => text.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
process.exitCode = await run({
    input,
    output: async (name, value) => {
        const delimiter = `ghadelimiter_${randomUUID()}`;
        await append("GITHUB_OUTPUT", `${name}<<${delimiter}\n${value}\n${delimiter}\n`);
    },
    summary: (markdown) => append("GITHUB_STEP_SUMMARY", markdown),
    info: (line) => console.log(line),
    error: (line) => console.log(`::error::${escape(line)}`),
    mask: (secret) => console.log(`::add-mask::${secret}`),
    readFile: fileReader,
});
