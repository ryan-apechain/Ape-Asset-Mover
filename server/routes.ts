import type { Express } from "express";
import { createServer, type Server } from "http";

const RPC_URL = "https://apechain.gateway.tenderly.co/1FKqyAUjTtVnXYxEerhrfq";
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const CHUNK_SIZE = 10_000_000;

interface NFTResult {
  contractAddress: string;
  tokenId: string;
  name: string;
  collectionName: string;
  imageUrl: string;
  tokenType: string;
}

interface TransferLog {
  address: string;
  topics: string[];
  blockNumber: string;
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  app.get("/api/config", (_req, res) => {
    const projectId = process.env.WALLETCONNECT_PROJECT_ID || "";
    res.json({ walletConnectProjectId: projectId });
  });

  app.get("/api/nfts/:address", async (req, res) => {
    const { address } = req.params;

    if (!address || !/^0x[a-fA-F0-9]{40}$/.test(address)) {
      return res.status(400).json({ error: "Invalid address format" });
    }

    try {
      const paddedAddress = "0x" + address.slice(2).toLowerCase().padStart(64, "0");
      const latestBlock = await getLatestBlock();

      const [receivedLogs, sentLogs] = await Promise.all([
        getTransferLogs(latestBlock, { topic2: paddedAddress }),
        getTransferLogs(latestBlock, { topic1: paddedAddress }),
      ]);

      const received = receivedLogs.filter(l => l.topics.length === 4);
      const sent = sentLogs.filter(l => l.topics.length === 4);

      const ownership = new Map<string, TransferLog>();
      const allLogs = [...received.map(l => ({ ...l, dir: "in" as const })), ...sent.map(l => ({ ...l, dir: "out" as const }))];
      allLogs.sort((a, b) => parseInt(a.blockNumber, 16) - parseInt(b.blockNumber, 16));

      for (const log of allLogs) {
        const key = `${log.address.toLowerCase()}:${BigInt(log.topics[3]).toString()}`;
        if (log.dir === "in") {
          ownership.set(key, log);
        } else {
          ownership.delete(key);
        }
      }

      const contractNames = await batchGetNames([...ownership.values()].map(l => l.address));

      const results: NFTResult[] = [];
      for (const [, log] of ownership) {
        const tokenId = BigInt(log.topics[3]).toString();
        const contractAddr = log.address;
        const collectionName = contractNames.get(contractAddr.toLowerCase()) || "Unknown";
        results.push({
          contractAddress: contractAddr,
          tokenId,
          name: `${collectionName} #${tokenId}`,
          collectionName,
          imageUrl: "",
          tokenType: "ERC-721",
        });
      }

      const enriched = await enrichMetadata(results);
      res.json(enriched);
    } catch (error: any) {
      console.error("Error fetching NFTs:", error.message);
      res.status(500).json({ error: "Failed to fetch NFTs" });
    }
  });

  app.get("/api/nfts-fast/:address", async (req, res) => {
    const { address } = req.params;

    if (!address || !/^0x[a-fA-F0-9]{40}$/.test(address)) {
      return res.status(400).json({ error: "Invalid address format" });
    }

    try {
      const paddedAddress = "0x" + address.slice(2).toLowerCase().padStart(64, "0");
      const latestBlock = await getLatestBlock();

      const [receivedLogs, sentLogs] = await Promise.all([
        getTransferLogs(latestBlock, { topic2: paddedAddress }),
        getTransferLogs(latestBlock, { topic1: paddedAddress }),
      ]);

      const received = receivedLogs.filter(l => l.topics.length === 4);
      const sent = sentLogs.filter(l => l.topics.length === 4);

      const ownership = new Map<string, TransferLog>();
      const allLogs = [...received.map(l => ({ ...l, dir: "in" as const })), ...sent.map(l => ({ ...l, dir: "out" as const }))];
      allLogs.sort((a, b) => parseInt(a.blockNumber, 16) - parseInt(b.blockNumber, 16));

      for (const log of allLogs) {
        const key = `${log.address.toLowerCase()}:${BigInt(log.topics[3]).toString()}`;
        if (log.dir === "in") {
          ownership.set(key, log);
        } else {
          ownership.delete(key);
        }
      }

      const contractNames = await batchGetNames([...ownership.values()].map(l => l.address));

      const results: NFTResult[] = [];
      for (const [, log] of ownership) {
        const tokenId = BigInt(log.topics[3]).toString();
        const contractAddr = log.address;
        const collectionName = contractNames.get(contractAddr.toLowerCase()) || "Unknown";
        results.push({
          contractAddress: contractAddr,
          tokenId,
          name: `${collectionName} #${tokenId}`,
          collectionName,
          imageUrl: "",
          tokenType: "ERC-721",
        });
      }

      res.json(results);
    } catch (error: any) {
      console.error("Error fetching NFTs:", error.message);
      res.status(500).json({ error: "Failed to fetch NFTs" });
    }
  });

  app.post("/api/nfts-metadata", async (req, res) => {
    const { nfts } = req.body;
    if (!Array.isArray(nfts)) {
      return res.status(400).json({ error: "Invalid request body" });
    }
    const enriched = await enrichMetadata(nfts);
    res.json(enriched);
  });

  return httpServer;
}

async function getLatestBlock(): Promise<number> {
  const resp = await fetch(RPC_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }),
  });
  const data = await resp.json();
  return parseInt(data.result, 16);
}

async function getTransferLogs(
  latestBlock: number,
  filter: { topic1?: string; topic2?: string }
): Promise<TransferLog[]> {
  const topics: (string | null)[] = [TRANSFER_TOPIC, filter.topic1 || null, filter.topic2 || null, null];

  const chunks: { from: number; to: number }[] = [];
  let fromBlock = 0;
  while (fromBlock <= latestBlock) {
    const toBlock = Math.min(fromBlock + CHUNK_SIZE - 1, latestBlock);
    chunks.push({ from: fromBlock, to: toBlock });
    fromBlock = toBlock + 1;
  }

  const concurrency = 4;
  const allLogs: TransferLog[] = [];

  for (let i = 0; i < chunks.length; i += concurrency) {
    const batch = chunks.slice(i, i + concurrency);
    const results = await Promise.all(
      batch.map(chunk => fetchLogChunk(chunk.from, chunk.to, topics))
    );
    for (const logs of results) {
      allLogs.push(...logs);
    }
  }

  return allLogs;
}

async function fetchLogChunk(from: number, to: number, topics: (string | null)[], depth = 0): Promise<TransferLog[]> {
  try {
    const resp = await fetch(RPC_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "eth_getLogs",
        params: [{
          fromBlock: "0x" + from.toString(16),
          toBlock: "0x" + to.toString(16),
          topics,
        }],
      }),
    });
    const data = await resp.json();
    if (data.error) {
      if (depth < 3 && from < to) {
        const mid = Math.floor((from + to) / 2);
        const [a, b] = await Promise.all([
          fetchLogChunk(from, mid, topics, depth + 1),
          fetchLogChunk(mid + 1, to, topics, depth + 1),
        ]);
        return [...a, ...b];
      }
      return [];
    }
    return Array.isArray(data.result) ? data.result : [];
  } catch {
    return [];
  }
}

async function batchGetNames(addresses: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(addresses.map(a => a.toLowerCase()))];
  const names = new Map<string, string>();
  const nameSelector = "0x06fdde03";

  const batchSize = 20;
  for (let i = 0; i < unique.length; i += batchSize) {
    const batch = unique.slice(i, i + batchSize);
    const calls = batch.map((addr, idx) => ({
      jsonrpc: "2.0",
      id: i + idx,
      method: "eth_call",
      params: [{ to: addr, data: nameSelector }, "latest"],
    }));

    try {
      const resp = await fetch(RPC_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(calls),
      });
      const results = await resp.json();
      if (Array.isArray(results)) {
        for (const r of results) {
          if (r.result && r.result !== "0x") {
            const name = decodeAbiString(r.result);
            if (name) names.set(batch[r.id - i], name);
          }
        }
      }
    } catch {}
  }

  return names;
}

async function enrichMetadata(nfts: NFTResult[]): Promise<NFTResult[]> {
  const batchSize = 15;
  const results = [...nfts];

  for (let i = 0; i < results.length; i += batchSize) {
    const batch = results.slice(i, i + batchSize);
    const calls = batch.map((nft, idx) => {
      const tokenIdHex = BigInt(nft.tokenId).toString(16).padStart(64, "0");
      return {
        jsonrpc: "2.0",
        id: i + idx,
        method: "eth_call",
        params: [
          { to: nft.contractAddress, data: `0xc87b56dd${tokenIdHex}` },
          "latest",
        ],
      };
    });

    try {
      const rpcResponse = await fetch(RPC_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(calls),
      });
      const rpcResults = await rpcResponse.json();

      if (Array.isArray(rpcResults)) {
        const metadataPromises = rpcResults.map(async (rpcResult: any) => {
          if (!rpcResult.result || rpcResult.result === "0x") return;
          const nftIndex = rpcResult.id as number;
          if (nftIndex >= results.length) return;

          try {
            const uri = decodeAbiString(rpcResult.result);
            if (!uri) return;
            const metadata = await fetchMetadata(uri);
            if (!metadata) return;
            if (metadata.name) results[nftIndex].name = metadata.name;
            if (metadata.image) results[nftIndex].imageUrl = resolveIpfsUrl(metadata.image);
          } catch {}
        });
        await Promise.allSettled(metadataPromises);
      }
    } catch {}
  }

  return results;
}

function decodeAbiString(hex: string): string | null {
  try {
    if (!hex || hex === "0x") return null;
    const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
    if (clean.length < 128) return null;

    const offset = parseInt(clean.slice(0, 64), 16);
    const startOfLength = offset * 2;
    const length = parseInt(clean.slice(startOfLength, startOfLength + 64), 16);

    if (length === 0 || length > 100000) return null;

    const startOfData = startOfLength + 64;
    const dataHex = clean.slice(startOfData, startOfData + length * 2);
    if (dataHex.length < length * 2) return null;

    const bytes = [];
    for (let j = 0; j < dataHex.length; j += 2) {
      bytes.push(parseInt(dataHex.slice(j, j + 2), 16));
    }
    return new TextDecoder().decode(new Uint8Array(bytes));
  } catch {
    return null;
  }
}

async function fetchMetadata(uri: string): Promise<{ name?: string; image?: string } | null> {
  try {
    if (uri.startsWith("data:application/json;base64,")) {
      const base64 = uri.split(",")[1];
      const json = Buffer.from(base64, "base64").toString("utf-8");
      return JSON.parse(json);
    }
    if (uri.startsWith("data:application/json,")) {
      return JSON.parse(decodeURIComponent(uri.slice("data:application/json,".length)));
    }
    if (uri.startsWith("data:application/json;utf8,") || uri.startsWith("data:application/json;charset=utf-8,")) {
      return JSON.parse(uri.slice(uri.indexOf(",") + 1));
    }

    const fetchUrl = resolveIpfsUrl(uri);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(fetchUrl, {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      clearTimeout(timeout);
      if (!response.ok) return null;
      const ct = response.headers.get("content-type") || "";
      if (!ct.includes("json") && !ct.includes("text")) return null;
      return await response.json();
    } catch {
      clearTimeout(timeout);
      return null;
    }
  } catch {
    return null;
  }
}

function resolveIpfsUrl(url: string): string {
  if (!url) return "";
  if (url.startsWith("ipfs://")) return `https://ipfs.io/ipfs/${url.slice(7)}`;
  if (url.startsWith("ar://")) return `https://arweave.net/${url.slice(5)}`;
  return url;
}
