/* Each owner-issued ticket allows one fixed Prej search and grants no household access. */
const C = require("../shopping-core.js");
const database = "https://xytmvukjbzejqznzmnvb.supabase.co";
const publishableKey = "sb_publishable_4P1QwyR4fASzDylmmI0j9g_fVURA-XH";

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).end();
  }
  const ticket = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.authorization || "")?.[1];
  if (!ticket) return res.status(403).end();
  if (!process.env.PREJ_API_KEY) return res.status(503).end();
  try {
    const claim = await fetch(database + "/rest/v1/rpc/l2c_shop_claim_discovery", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(6000),
      headers: {apikey: publishableKey, "Content-Type": "application/json"},
      body: JSON.stringify({p_ticket: ticket})
    });
    if (!claim.ok) return res.status(503).end();
    const query = await claim.json();
    if (!query) return res.status(403).end();
    const params = new URLSearchParams({q: query, limit: "100", grocery: "1", exclude_border_trade: "1"});
    const result = await fetch("https://api.prej.app/v1/products?" + params, {
      redirect: "error", signal: AbortSignal.timeout(15000),
      headers: {Authorization: "Bearer " + process.env.PREJ_API_KEY, Accept: "application/json"}
    });
    if (!result.ok) return res.status(result.status === 429 ? 429 : 502).end();
    const data = await result.json();
    if (!Array.isArray(data.products)) return res.status(502).end();
    return res.status(200).json({query, total: data.total, rows: data.products.flatMap(C.fromPrej)});
  } catch {
    return res.status(503).end();
  }
};
