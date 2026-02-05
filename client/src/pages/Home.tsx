import { useState, useMemo, useCallback, useEffect } from 'react';
import { useAccount } from 'wagmi';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, Loader2, RefreshCw, CheckSquare, Square } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { CollectionGroup } from '@/components/CollectionGroup';
import { TransferPanel } from '@/components/TransferPanel';
import { EmptyState } from '@/components/EmptyState';
import { apiRequest } from '@/lib/queryClient';
import type { NFTItem, NFTCollection } from '@/types/nft';

function makeKey(contractAddress: string, tokenId: string) {
  return `${contractAddress}:${tokenId}`;
}

export default function Home() {
  const { address, isConnected } = useAccount();
  const [selectedTokens, setSelectedTokens] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [enrichedNFTs, setEnrichedNFTs] = useState<Map<string, NFTItem>>(new Map());
  const [isEnriching, setIsEnriching] = useState(false);
  const qc = useQueryClient();

  const {
    data: nfts,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery<NFTItem[]>({
    queryKey: ['/api/nfts-fast', address],
    enabled: isConnected && !!address,
    staleTime: 60000,
  });

  useEffect(() => {
    if (!nfts || nfts.length === 0) return;
    setIsEnriching(true);

    const batchSize = 20;
    let cancelled = false;

    async function enrichBatch(batch: NFTItem[]) {
      try {
        const res = await apiRequest('POST', '/api/nfts-metadata', { nfts: batch });
        const enriched: NFTItem[] = await res.json();
        if (cancelled) return;
        setEnrichedNFTs(prev => {
          const next = new Map(prev);
          for (const nft of enriched) {
            next.set(makeKey(nft.contractAddress, nft.tokenId), nft);
          }
          return next;
        });
      } catch {}
    }

    async function enrichAll() {
      for (let i = 0; i < nfts!.length; i += batchSize) {
        if (cancelled) return;
        await enrichBatch(nfts!.slice(i, i + batchSize));
      }
      if (!cancelled) setIsEnriching(false);
    }

    enrichAll();
    return () => { cancelled = true; };
  }, [nfts]);

  const displayNFTs = useMemo(() => {
    if (!nfts) return undefined;
    return nfts.map(nft => {
      const key = makeKey(nft.contractAddress, nft.tokenId);
      return enrichedNFTs.get(key) || nft;
    });
  }, [nfts, enrichedNFTs]);

  const collections = useMemo(() => {
    if (!displayNFTs) return [];
    const map = new Map<string, NFTCollection>();
    for (const nft of displayNFTs) {
      const existing = map.get(nft.contractAddress);
      if (existing) {
        existing.items.push(nft);
      } else {
        map.set(nft.contractAddress, {
          contractAddress: nft.contractAddress,
          name: nft.collectionName,
          symbol: '',
          items: [nft],
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.items.length - a.items.length);
  }, [displayNFTs]);

  const filteredCollections = useMemo(() => {
    if (!searchQuery.trim()) return collections;
    const q = searchQuery.toLowerCase();
    return collections
      .map(col => ({
        ...col,
        items: col.items.filter(
          item =>
            item.name?.toLowerCase().includes(q) ||
            item.tokenId.includes(q) ||
            item.collectionName?.toLowerCase().includes(q) ||
            item.contractAddress.toLowerCase().includes(q)
        ),
      }))
      .filter(col => col.items.length > 0);
  }, [collections, searchQuery]);

  const totalNFTs = displayNFTs?.length || 0;
  const selectedCount = selectedTokens.size;

  const selectedNFTItems = useMemo(() => {
    if (!displayNFTs) return [];
    return displayNFTs.filter(nft => selectedTokens.has(makeKey(nft.contractAddress, nft.tokenId)));
  }, [displayNFTs, selectedTokens]);

  const handleToggleToken = useCallback((key: string) => {
    setSelectedTokens(prev => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }, []);

  const handleSelectAllInCollection = useCallback((contractAddress: string) => {
    const col = collections.find(c => c.contractAddress === contractAddress);
    if (!col) return;
    setSelectedTokens(prev => {
      const next = new Set(prev);
      for (const item of col.items) {
        next.add(makeKey(item.contractAddress, item.tokenId));
      }
      return next;
    });
  }, [collections]);

  const handleDeselectAllInCollection = useCallback((contractAddress: string) => {
    const col = collections.find(c => c.contractAddress === contractAddress);
    if (!col) return;
    setSelectedTokens(prev => {
      const next = new Set(prev);
      for (const item of col.items) {
        next.delete(makeKey(item.contractAddress, item.tokenId));
      }
      return next;
    });
  }, [collections]);

  const handleSelectAll = useCallback(() => {
    if (!displayNFTs) return;
    setSelectedTokens(new Set(displayNFTs.map(nft => makeKey(nft.contractAddress, nft.tokenId))));
  }, [displayNFTs]);

  const handleDeselectAll = useCallback(() => {
    setSelectedTokens(new Set());
  }, []);

  const handleRefresh = useCallback(() => {
    setEnrichedNFTs(new Map());
    refetch();
  }, [refetch]);

  const handleTransferComplete = useCallback(() => {
    setSelectedTokens(new Set());
    setEnrichedNFTs(new Map());
    refetch();
  }, [refetch]);

  if (!isConnected) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="apechain-gradient rounded-md mt-6 p-8 sm:p-12 text-white relative overflow-hidden">
          <div className="absolute inset-0 opacity-10" style={{ backgroundImage: 'radial-gradient(circle at 20% 50%, rgba(255,255,255,0.3) 0%, transparent 50%), radial-gradient(circle at 80% 20%, rgba(255,255,255,0.2) 0%, transparent 40%)' }} />
          <div className="relative z-10">
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight mb-3" style={{ lineHeight: 1 }}>
              BATCH TRANSFER
            </h1>
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight mb-4 opacity-80" style={{ lineHeight: 1 }}>
              YOUR NFTS
            </h2>
            <p className="text-sm sm:text-base opacity-80 max-w-lg mb-6 leading-relaxed">
              Move your ApeChain NFTs across wallets in bulk. Select individual tokens
              or entire collections and send them to any ApeChain address.
            </p>
          </div>
        </div>
        <EmptyState type="not-connected" />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-8">
      <div className="apechain-gradient rounded-md mt-6 p-6 sm:p-8 text-white relative overflow-hidden">
        <div className="absolute inset-0 opacity-10" style={{ backgroundImage: 'radial-gradient(circle at 20% 50%, rgba(255,255,255,0.3) 0%, transparent 50%), radial-gradient(circle at 80% 20%, rgba(255,255,255,0.2) 0%, transparent 40%)' }} />
        <div className="relative z-10 flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight" style={{ lineHeight: 1 }}>
              BATCH TRANSFER
            </h1>
            <p className="text-sm opacity-80 mt-2">
              Select NFTs below and send them to another wallet
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="bg-white/20 text-white border-white/10 text-xs">
              {totalNFTs} NFT{totalNFTs !== 1 ? 's' : ''}
            </Badge>
            <Badge variant="secondary" className="bg-white/20 text-white border-white/10 text-xs font-mono">
              {address?.slice(0, 6)}...{address?.slice(-4)}
            </Badge>
          </div>
        </div>
      </div>

      <div className="mt-6 flex flex-col lg:flex-row gap-6">
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search NFTs by name, ID, or collection..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="pl-9 text-sm"
                data-testid="input-search-nfts"
              />
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                onClick={selectedCount === totalNFTs && totalNFTs > 0 ? handleDeselectAll : handleSelectAll}
                disabled={isLoading || totalNFTs === 0}
                data-testid="button-select-all"
              >
                {selectedCount === totalNFTs && totalNFTs > 0 ? (
                  <>
                    <CheckSquare className="w-3.5 h-3.5 mr-1.5" />
                    Deselect All
                  </>
                ) : (
                  <>
                    <Square className="w-3.5 h-3.5 mr-1.5" />
                    Select All
                  </>
                )}
              </Button>
              <Button
                variant="outline"
                size="icon"
                onClick={handleRefresh}
                disabled={isFetching}
                data-testid="button-refresh-nfts"
              >
                <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />
              </Button>
            </div>
          </div>

          {isLoading && (
            <div className="space-y-6">
              {[1, 2].map(g => (
                <div key={g}>
                  <Skeleton className="h-5 w-40 mb-3" />
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div key={i} className="space-y-2">
                        <Skeleton className="aspect-square w-full rounded-md" />
                        <Skeleton className="h-3 w-2/3" />
                        <Skeleton className="h-4 w-1/2" />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {isError && (
            <EmptyState
              type="loading-error"
              message={error instanceof Error ? error.message : 'Failed to load NFTs'}
              onRetry={handleRefresh}
            />
          )}

          {!isLoading && !isError && displayNFTs && displayNFTs.length === 0 && (
            <EmptyState type="no-nfts" />
          )}

          {!isLoading && !isError && filteredCollections.length > 0 && (
            <div>
              {isEnriching && (
                <div className="flex items-center gap-2 mb-3 text-xs text-muted-foreground">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Loading NFT images...
                </div>
              )}
              {filteredCollections.map(col => (
                <CollectionGroup
                  key={col.contractAddress}
                  collection={col}
                  selectedTokens={selectedTokens}
                  onToggleToken={handleToggleToken}
                  onSelectAll={handleSelectAllInCollection}
                  onDeselectAll={handleDeselectAllInCollection}
                />
              ))}
            </div>
          )}

          {!isLoading && !isError && displayNFTs && displayNFTs.length > 0 && filteredCollections.length === 0 && searchQuery && (
            <div className="text-center py-12">
              <p className="text-sm text-muted-foreground">
                No NFTs match "{searchQuery}"
              </p>
            </div>
          )}
        </div>

        {selectedCount > 0 && (
          <div className="lg:w-80 xl:w-96 shrink-0">
            <div className="sticky top-20">
              <TransferPanel
                selectedNFTs={selectedNFTItems}
                ownerAddress={address || ''}
                onTransferComplete={handleTransferComplete}
                onClearSelection={handleDeselectAll}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
