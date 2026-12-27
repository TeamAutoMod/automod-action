import { randomUUID } from "node:crypto";
// A small client without dependencies: the action ships as plain compiled files.
export class ApiError extends Error {
    status;
    code;
    constructor(status, code, message) {
        super(message);
        this.status = status;
        this.code = code;
    }
}
const RETRIES = 3;
export class Client {
    options;
    fetch;
    sleep;
    constructor(options) {
        this.options = options;
        this.fetch = options.fetch ?? fetch;
        this.sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    }
    async call(method, path, body, headers = {}) {
        const all = { authorization: `Bearer ${this.options.token}`, accept: "application/json", "user-agent": "automod-github-action/1", ...headers };
        if (body !== undefined)
            all["content-type"] ??= "application/json";
        // POSTs carry an idempotency key, so a retry never runs twice.
        if (method === "POST")
            all["idempotency-key"] = randomUUID();
        for (let attempt = 0;; attempt++) {
            const res = await this.fetch(`${this.options.baseUrl.replace(/\/$/, "")}${path}`, { method, headers: all, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
            const text = await res.text();
            const data = text ? JSON.parse(text) : null;
            if (res.ok)
                return { status: res.status, data: data, etag: res.headers.get("etag") };
            const problem = (data ?? {});
            const code = problem.code ?? "error";
            const retryable = (res.status === 429 && code !== "quota_exceeded") || res.status >= 500;
            if (retryable && attempt < RETRIES) {
                const after = Number(res.headers.get("retry-after"));
                await this.sleep(Math.min(Number.isFinite(after) && after > 0 ? after * 1000 : 1000 * 2 ** attempt, 30_000));
                continue;
            }
            const details = (problem.errors ?? []).map((e) => `${e.path}: ${e.message}`).join("; ");
            throw new ApiError(res.status, code, [`${res.status} ${problem.title ?? "Error"}`, problem.detail, details].filter(Boolean).join(". "));
        }
    }
}
