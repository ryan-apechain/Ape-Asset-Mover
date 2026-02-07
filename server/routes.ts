import type { Express } from "express";
import { createServer, type Server } from "http";

const ALCHEMY_BASE = "https://apechain-mainnet.g.alchemy.com/nft/v3";
const ALCHEMY_RPC = "https://apechain-mainnet.g.alchemy.com/v2";

interface NFTResult {
  contractAddress: string;
  tokenId: string;
  name: string;
  collectionName: string;
  imageUrl: string;
  tokenType: string;
}

interface TokenResult {
  contractAddress: string;
  name: string;
  symbol: string;
  decimals: number;
  balance: string;
  formattedBalance: string;
  logoUrl: string;
  isNative?: boolean;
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

    const apiKey = process.env.ALCHEMY_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: "Alchemy API key not configured" });
    }

    try {
      const allNFTs: NFTResult[] = [];
      let pageKey: string | undefined;

      do {
        const params = new URLSearchParams({
          owner: address,
          withMetadata: "true",
          pageSize: "100",
          excludeFilters: "SPAM",
        });
        if (pageKey) params.set("pageKey", pageKey);

        const url = `${ALCHEMY_BASE}/${apiKey}/getNFTsForOwner?${params}`;
        const response = await fetch(url);

        if (!response.ok) {
          const text = await response.text();
          console.error("Alchemy API error:", response.status, text);
          return res.status(502).json({ error: "Failed to fetch NFTs from provider" });
        }

        const data = await response.json();
        pageKey = data.pageKey;

        if (Array.isArray(data.ownedNfts)) {
          for (const nft of data.ownedNfts) {
            const contractAddr = nft.contract?.address || nft.contractAddress || "";
            const tokenId = nft.tokenId || "";
            const collectionName = nft.contract?.name || nft.contract?.openSeaMetadata?.collectionName || "Unknown";
            const nftName = nft.name || nft.title || `${collectionName} #${tokenId}`;
            const imageUrl =
              nft.image?.cachedUrl ||
              nft.image?.thumbnailUrl ||
              nft.image?.pngUrl ||
              nft.image?.originalUrl ||
              nft.raw?.metadata?.image ||
              "";
            const tokenType = nft.contract?.tokenType || nft.tokenType || "ERC721";

            allNFTs.push({
              contractAddress: contractAddr,
              tokenId,
              name: nftName,
              collectionName,
              imageUrl: resolveIpfsUrl(imageUrl),
              tokenType,
            });
          }
        }
      } while (pageKey);

      res.json(allNFTs);
    } catch (error: any) {
      console.error("Error fetching NFTs:", error.message);
      res.status(500).json({ error: "Failed to fetch NFTs" });
    }
  });

  app.get("/api/tokens/:address", async (req, res) => {
    const { address } = req.params;

    if (!address || !/^0x[a-fA-F0-9]{40}$/.test(address)) {
      return res.status(400).json({ error: "Invalid address format" });
    }

    const apiKey = process.env.ALCHEMY_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: "Alchemy API key not configured" });
    }

    try {
      const [balancesResponse, nativeBalanceResponse] = await Promise.all([
        fetch(`${ALCHEMY_RPC}/${apiKey}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            jsonrpc: "2.0",
            method: "alchemy_getTokenBalances",
            params: [address, "erc20"],
            id: 1,
          }),
        }),
        fetch(`${ALCHEMY_RPC}/${apiKey}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            jsonrpc: "2.0",
            method: "eth_getBalance",
            params: [address, "latest"],
            id: 2,
          }),
        }),
      ]);

      if (!balancesResponse.ok) {
        const text = await balancesResponse.text();
        console.error("Alchemy token balances error:", balancesResponse.status, text);
        return res.status(502).json({ error: "Failed to fetch token balances" });
      }

      const balancesData = await balancesResponse.json();
      const tokenBalances = balancesData.result?.tokenBalances || [];

      let nativeToken: TokenResult | null = null;
      try {
        if (!nativeBalanceResponse.ok) {
          console.error("Native balance fetch failed:", nativeBalanceResponse.status);
        }
        const nativeData = await nativeBalanceResponse.json();
        const nativeHex = nativeData.result;
        if (nativeHex) {
          const rawBalance = BigInt(nativeHex);
          if (rawBalance > BigInt(0)) {
            const decimals = 18;
            const divisor = BigInt("1" + "0".repeat(decimals));
            const whole = rawBalance / divisor;
            const remainder = rawBalance % divisor;
            const remainderStr = remainder.toString().padStart(decimals, "0").slice(0, 6).replace(/0+$/, "");
            const formatted = remainderStr ? `${whole}.${remainderStr}` : whole.toString();

            nativeToken = {
              contractAddress: "0x0000000000000000000000000000000000000000",
              name: "ApeCoin",
              symbol: "APE",
              decimals: 18,
              balance: rawBalance.toString(),
              formattedBalance: formatted,
              logoUrl: "",
              isNative: true,
            };
          }
        }
      } catch (e) {
        console.error("Error fetching native balance:", e);
      }

      const ZERO_BALANCE = "0x0000000000000000000000000000000000000000000000000000000000000000";
      const nonZero = tokenBalances.filter(
        (t: any) => t.tokenBalance && t.tokenBalance !== "0x0" && t.tokenBalance !== ZERO_BALANCE && t.tokenBalance !== "0x"
      );

      const tokens: TokenResult[] = [];

      const batchSize = 10;
      for (let i = 0; i < nonZero.length; i += batchSize) {
        const batch = nonZero.slice(i, i + batchSize);

        const metadataPromises = batch.map(async (token: any) => {
          try {
            const metaResponse = await fetch(`${ALCHEMY_RPC}/${apiKey}`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                jsonrpc: "2.0",
                method: "alchemy_getTokenMetadata",
                params: [token.contractAddress],
                id: 1,
              }),
            });

            if (!metaResponse.ok) return null;

            const metaData = await metaResponse.json();
            const meta = metaData.result;
            if (!meta) return null;

            const decimals = meta.decimals || 18;
            const rawBalance = BigInt(token.tokenBalance);
            const divisor = BigInt("1" + "0".repeat(decimals));
            const whole = rawBalance / divisor;
            const remainder = rawBalance % divisor;
            const remainderStr = remainder.toString().padStart(decimals, "0").slice(0, 6).replace(/0+$/, "");
            const formatted = remainderStr ? `${whole}.${remainderStr}` : whole.toString();

            if (rawBalance === BigInt(0)) return null;

            return {
              contractAddress: token.contractAddress,
              name: meta.name || "Unknown Token",
              symbol: meta.symbol || "???",
              decimals,
              balance: rawBalance.toString(),
              formattedBalance: formatted,
              logoUrl: meta.logo || "",
            };
          } catch {
            return null;
          }
        });

        const results = await Promise.all(metadataPromises);
        for (const r of results) {
          if (r) tokens.push(r);
        }
      }

      tokens.sort((a, b) => {
        const aVal = BigInt(a.balance);
        const bVal = BigInt(b.balance);
        if (bVal > aVal) return 1;
        if (bVal < aVal) return -1;
        return 0;
      });

      const allTokens = nativeToken ? [nativeToken, ...tokens] : tokens;
      res.json(allTokens);
    } catch (error: any) {
      console.error("Error fetching tokens:", error.message);
      res.status(500).json({ error: "Failed to fetch tokens" });
    }
  });

  return httpServer;
}

function resolveIpfsUrl(url: string): string {
  if (!url) return "";
  if (url.startsWith("ipfs://")) return `https://ipfs.io/ipfs/${url.slice(7)}`;
  if (url.startsWith("ar://")) return `https://arweave.net/${url.slice(5)}`;
  return url;
}
