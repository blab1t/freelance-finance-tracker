// Checks that a transaction hash is a confirmed stablecoin payment of at least PRICE to the shop wallet.
// Works in the browser and in Node 18+ (global fetch).
// ponytail: client-side check only. A buyer can reuse someone else's tx hash or read the file URL
// from the page source; a small server that records used hashes closes both holes.
const SHOP = {
  wallet: "0x91C2f81e43eCE07216fce3eA903d7547FC93118d",
  priceUsd: 12,
  chains: {
    ethereum: {
      name: "Ethereum",
      rpcs: ["https://ethereum-rpc.publicnode.com", "https://eth.llamarpc.com"],
      tokens: {
        "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": "USDC",
        "0xdac17f958d2ee523a2206206994597c13d831ec7": "USDT",
      },
    },
    base: {
      name: "Base",
      rpcs: ["https://base-rpc.publicnode.com", "https://mainnet.base.org"],
      tokens: { "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913": "USDC" },
    },
  },
};
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

async function rpc(urls, method, params) {
  let lastErr;
  for (const url of urls) {
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      const j = await r.json();
      if (j.error) throw new Error(j.error.message);
      return j.result;
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

// Returns {ok, amount, token, chain} or {ok:false, reason}.
async function verifyPayment(txHash, chainKey, shop = SHOP) {
  if (!/^0x[0-9a-fA-F]{64}$/.test(txHash || "")) return { ok: false, reason: "That doesn't look like a transaction hash (0x followed by 64 characters)." };
  const chain = shop.chains[chainKey];
  if (!chain) return { ok: false, reason: "Unknown network." };
  const receipt = await rpc(chain.rpcs, "eth_getTransactionReceipt", [txHash]);
  if (!receipt) return { ok: false, reason: `Transaction not found on ${chain.name} yet. Check the network, or wait a minute and retry.` };
  if (receipt.status !== "0x1") return { ok: false, reason: "That transaction failed on-chain." };
  const to = "0x" + shop.wallet.slice(2).toLowerCase().padStart(64, "0");
  let paid = 0n, token = null;
  for (const log of receipt.logs) {
    const sym = chain.tokens[log.address.toLowerCase()];
    if (sym && log.topics[0] === TRANSFER && log.topics[2]?.toLowerCase() === to) {
      paid += BigInt(log.data);
      token = sym;
    }
  }
  if (!token) return { ok: false, reason: `No USDC/USDT transfer to the shop wallet in that transaction.` };
  const need = BigInt(shop.priceUsd) * 1000000n; // both tokens use 6 decimals
  if (paid < need) return { ok: false, reason: `Received ${Number(paid) / 1e6} ${token}, price is ${shop.priceUsd}.` };
  return { ok: true, amount: Number(paid) / 1e6, token, chain: chain.name };
}

if (typeof module !== "undefined") module.exports = { verifyPayment, SHOP, rpc, TRANSFER };
