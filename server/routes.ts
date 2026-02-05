import type { Express } from "express";
import { createServer, type Server } from "http";

const ALCHEMY_BASE = "https://apechain-mainnet.g.alchemy.com/nft/v3";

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

  return httpServer;
}

function resolveIpfsUrl(url: string): string {
  if (!url) return "";
  if (url.startsWith("ipfs://")) return `https://ipfs.io/ipfs/${url.slice(7)}`;
  if (url.startsWith("ar://")) return `https://arweave.net/${url.slice(5)}`;
  return url;
}
