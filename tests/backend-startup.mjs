// Import the actual production entry point with inert runtime boundaries.
import assert from "node:assert/strict";
let handler;
globalThis.Deno={env:{get:()=>""},serve:fn=>{handler=fn;}};
globalThis.fetch=()=>{throw Error("Network not permitted in smoke test");};
await import("../supabase/functions/learn2count-bank/index.ts");
assert.equal(typeof handler,"function");
const options=await handler(new Request("https://example.invalid",{method:"OPTIONS"}));
assert.equal(options.status,204);
const blocked=await handler(new Request("https://example.invalid",{method:"POST",headers:{origin:"https://example.invalid"},body:"{}"}));
assert.equal(blocked.status,403);
console.log("PASS production module graph initializes; OPTIONS and origin protection work without network");
