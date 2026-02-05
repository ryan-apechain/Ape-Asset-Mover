import type { Express } from "express";
import { createServer, type Server } from "http";

const APESCAN_API_URL = "https://api.apescan.io/api";
const RPC_URL = "https://apechain.gateway.tenderly.co/1FKqyAUjTtVnXYxEerhrfq";

interface ApeScanTransfer {
  blockNumber: string;
  timeStamp: string;
  hash: string;
  from: string;
  contractAddress: string;
  to: string;
  tokenID: string;
  tokenName: string;
  tokenSymbol: string;
  tokenDecimal: string;
}

interface NFTResult {
  contractAddress: string;
  tokenId: string;
  name: string;
  collectionName: string;
  imageUrl: string;
  tokenType: string;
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
      const allTransfers: ApeScanTransfer[] = [];
      let page = 1;
      const pageSize = 10000;

      while (true) {
        const url = `${APESCAN_API_URL}?module=account&action=tokennfttx&address=${address}&startblock=0&endblock=99999999&page=${page}&offset=${pageSize}&sort=asc`;
        const response = await fetch(url);
        const data = await response.json();

        if (data.status !== "1" || !Array.isArray(data.result) || data.result.length === 0) {
          break;
        }

        allTransfers.push(...data.result);

        if (data.result.length < pageSize) break;
        page++;
        if (page > 10) break;
      }

      if (allTransfers.length === 0) {
        return res.json([]);
      }

      const nftOwnership = new Map<string, ApeScanTransfer>();
      const addrLower = address.toLowerCase();

      for (const tx of allTransfers) {
        const key = `${tx.contractAddress.toLowerCase()}:${tx.tokenID}`;
        if (tx.to.toLowerCase() === addrLower) {
          nftOwnership.set(key, tx);
        } else if (tx.from.toLowerCase() === addrLower) {
          nftOwnership.delete(key);
        }
      }

      const results: NFTResult[] = [];
      for (const [, tx] of nftOwnership) {
        results.push({
          contractAddress: tx.contractAddress,
          tokenId: tx.tokenID,
          name: `${tx.tokenName} #${tx.tokenID}`,
          collectionName: tx.tokenName || "Unknown",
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

  return httpServer;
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
          {
            to: nft.contractAddress,
            data: `0xc87b56dd${tokenIdHex}`,
          },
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

            if (metadata.name) {
              results[nftIndex].name = metadata.name;
            }
            if (metadata.image) {
              results[nftIndex].imageUrl = resolveIpfsUrl(metadata.image);
            }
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
      const jsonStr = uri.slice("data:application/json,".length);
      return JSON.parse(decodeURIComponent(jsonStr));
    }

    if (uri.startsWith("data:application/json;utf8,") || uri.startsWith("data:application/json;charset=utf-8,")) {
      const commaIdx = uri.indexOf(",");
      return JSON.parse(uri.slice(commaIdx + 1));
    }

    const fetchUrl = resolveIpfsUrl(uri);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(fetchUrl, {
        signal: controller.signal,
        headers: { "Accept": "application/json" },
      });
      clearTimeout(timeout);

      if (!response.ok) return null;

      const contentType = response.headers.get("content-type") || "";
      if (!contentType.includes("json") && !contentType.includes("text")) return null;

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
  if (url.startsWith("ipfs://")) {
    return `https://ipfs.io/ipfs/${url.slice(7)}`;
  }
  if (url.startsWith("ar://")) {
    return `https://arweave.net/${url.slice(5)}`;
  }
  return url;
}
