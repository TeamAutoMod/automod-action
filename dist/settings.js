// Settings as code: the file lists, per module, the values the server should have. Fields the
// file leaves out stay as they are; `null` removes a field (JSON Merge Patch, RFC 7396).
const MODULE = /^[a-z][a-z0-9-]{0,40}$/;
export function isObject(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
export function parseSettingsFile(text) {
    let parsed;
    try {
        parsed = JSON.parse(text);
    }
    catch (error) {
        throw new Error(`The settings file is not valid JSON: ${error.message}`);
    }
    if (!isObject(parsed))
        throw new Error("The settings file must be a JSON object with one key per module.");
    const modules = new Map();
    for (const [key, value] of Object.entries(parsed)) {
        if (key === "$schema")
            continue;
        if (!MODULE.test(key))
            throw new Error(`"${key}" is not a module name.`);
        if (!isObject(value))
            throw new Error(`The settings of "${key}" must be an object.`);
        modules.set(key, value);
    }
    if (modules.size === 0)
        throw new Error("The settings file lists no modules.");
    return modules;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// The smallest merge patch that turns `current` into what `desired` asks for; undefined if none.
export function minimalPatch(current, desired) {
    const patch = {};
    for (const [key, want] of Object.entries(desired)) {
        const have = current[key];
        if (want === null) {
            if (have !== undefined && have !== null)
                patch[key] = null;
        }
        else if (isObject(want) && isObject(have)) {
            const inner = minimalPatch(have, want);
            if (inner)
                patch[key] = inner;
        }
        else if (!same(have, want)) {
            patch[key] = want;
        }
    }
    return Object.keys(patch).length ? patch : undefined;
}
// One line per changed leaf, for logs and the job summary.
export function changesOf(current, patch, prefix = "") {
    const out = [];
    for (const [key, to] of Object.entries(patch)) {
        const path = prefix ? `${prefix}.${key}` : key;
        const from = current[key];
        if (isObject(to) && isObject(from))
            out.push(...changesOf(from, to, path));
        else
            out.push({ path, from, to });
    }
    return out;
}
export function show(value) {
    if (value === undefined)
        return "(unset)";
    const text = JSON.stringify(value);
    return text.length > 80 ? `${text.slice(0, 77)}...` : text;
}
