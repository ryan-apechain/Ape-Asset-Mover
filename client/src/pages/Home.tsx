import { useState, useMemo, useCallback } from 'react';
import { useAccount } from 'wagmi';
import { useQuery } from '@tanstack/react-query';
import { Search, RefreshCw, CheckSquare, Square, Image, Coins } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { CollectionGroup } from '@/components/CollectionGroup';
import { TokenCard } from '@/components/TokenCard';
import { TransferPanel } from '@/components/TransferPanel';
import { EmptyState } from '@/components/EmptyState';
import type { NFTItem, NFTCollection, TokenItem } from '@/types/nft';

function makeKey(contractAddress: string, tokenId: string) {
  return `${contractAddress}:${tokenId}`;
}

type AssetTab = 'nfts' | 'tokens';

export default function Home() {
  const { address, isConnected } = useAccount();
  const [activeTab, setActiveTab] = useState<AssetTab>('nfts');
  const [selectedTokens, setSelectedTokens] = useState<Set<string>>(new Set());
  const [selectedERC20s, setSelectedERC20s] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');

  const {
    data: nfts,
    isLoading: nftsLoading,
    isError: nftsError,
    error: nftsErrorObj,
    refetch: refetchNfts,
    isFetching: nftsFetching,
  } = useQuery<NFTItem[]>({
    queryKey: ['/api/nfts', address],
    enabled: isConnected && !!address,
    staleTime: 60000,
  });

  const {
    data: tokens,
    isLoading: tokensLoading,
    isError: tokensError,
    error: tokensErrorObj,
    refetch: refetchTokens,
    isFetching: tokensFetching,
  } = useQuery<TokenItem[]>({
    queryKey: ['/api/tokens', address],
    enabled: isConnected && !!address,
    staleTime: 60000,
  });

  const collections = useMemo(() => {
    if (!nfts) return [];
    const map = new Map<string, NFTCollection>();
    for (const nft of nfts) {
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
  }, [nfts]);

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

  const filteredTokens = useMemo(() => {
    if (!tokens) return [];
    if (!searchQuery.trim()) return tokens;
    const q = searchQuery.toLowerCase();
    return tokens.filter(
      t =>
        t.name.toLowerCase().includes(q) ||
        t.symbol.toLowerCase().includes(q) ||
        t.contractAddress.toLowerCase().includes(q)
    );
  }, [tokens, searchQuery]);

  const totalNFTs = nfts?.length || 0;
  const totalTokens = tokens?.length || 0;
  const selectedNFTCount = selectedTokens.size;
  const selectedERC20Count = selectedERC20s.size;

  const selectedNFTItems = useMemo(() => {
    if (!nfts) return [];
    return nfts.filter(nft => selectedTokens.has(makeKey(nft.contractAddress, nft.tokenId)));
  }, [nfts, selectedTokens]);

  const selectedTokenItems = useMemo(() => {
    if (!tokens) return [];
    return tokens.filter(t => selectedERC20s.has(t.contractAddress));
  }, [tokens, selectedERC20s]);

  const handleToggleNFT = useCallback((key: string) => {
    setSelectedTokens(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const handleToggleERC20 = useCallback((contractAddress: string) => {
    setSelectedERC20s(prev => {
      const next = new Set(prev);
      if (next.has(contractAddress)) next.delete(contractAddress);
      else next.add(contractAddress);
      return next;
    });
  }, []);

  const handleSelectAllInCollection = useCallback((contractAddress: string) => {
    const col = collections.find(c => c.contractAddress === contractAddress);
    if (!col) return;
    setSelectedTokens(prev => {
      const next = new Set(prev);
      for (const item of col.items) next.add(makeKey(item.contractAddress, item.tokenId));
      return next;
    });
  }, [collections]);

  const handleDeselectAllInCollection = useCallback((contractAddress: string) => {
    const col = collections.find(c => c.contractAddress === contractAddress);
    if (!col) return;
    setSelectedTokens(prev => {
      const next = new Set(prev);
      for (const item of col.items) next.delete(makeKey(item.contractAddress, item.tokenId));
      return next;
    });
  }, [collections]);

  const handleSelectAllNFTs = useCallback(() => {
    if (!nfts) return;
    setSelectedTokens(new Set(nfts.map(nft => makeKey(nft.contractAddress, nft.tokenId))));
  }, [nfts]);

  const handleDeselectAllNFTs = useCallback(() => {
    setSelectedTokens(new Set());
  }, []);

  const handleSelectAllTokens = useCallback(() => {
    if (!tokens) return;
    setSelectedERC20s(new Set(tokens.map(t => t.contractAddress)));
  }, [tokens]);

  const handleDeselectAllTokens = useCallback(() => {
    setSelectedERC20s(new Set());
  }, []);

  const handleTransferComplete = useCallback(() => {
    setSelectedTokens(new Set());
    setSelectedERC20s(new Set());
    refetchNfts();
    refetchTokens();
  }, [refetchNfts, refetchTokens]);

  const handleClearSelection = useCallback(() => {
    setSelectedTokens(new Set());
    setSelectedERC20s(new Set());
  }, []);

  const hasAnySelection = selectedNFTCount > 0 || selectedERC20Count > 0;

  const isLoading = activeTab === 'nfts' ? nftsLoading : tokensLoading;
  const isError = activeTab === 'nfts' ? nftsError : tokensError;
  const errorObj = activeTab === 'nfts' ? nftsErrorObj : tokensErrorObj;
  const isFetching = activeTab === 'nfts' ? nftsFetching : tokensFetching;
  const refetch = activeTab === 'nfts' ? refetchNfts : refetchTokens;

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
              YOUR ASSETS
            </h2>
            <p className="text-sm sm:text-base opacity-80 max-w-lg mb-6 leading-relaxed">
              Move your ApeChain NFTs and ERC20 tokens across wallets in bulk. Select individual assets
              or entire collections and send them to one or more ApeChain addresses.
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
              Select assets below and send them to one or more wallets
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="bg-white/20 text-white border-white/10 text-xs">
              {totalNFTs} NFT{totalNFTs !== 1 ? 's' : ''} / {totalTokens} Token{totalTokens !== 1 ? 's' : ''}
            </Badge>
            <Badge variant="secondary" className="bg-white/20 text-white border-white/10 text-xs font-mono">
              {address?.slice(0, 6)}...{address?.slice(-4)}
            </Badge>
          </div>
        </div>
      </div>

      <div className="mt-6 flex flex-col lg:flex-row gap-6">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1 mb-4 border-b border-border">
            <button
              onClick={() => setActiveTab('nfts')}
              className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-[1px] ${
                activeTab === 'nfts'
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground'
              }`}
              data-testid="tab-nfts"
            >
              <Image className="w-4 h-4" />
              NFTs
              {selectedNFTCount > 0 && (
                <Badge variant="default" className="text-[10px] ml-1">
                  {selectedNFTCount}
                </Badge>
              )}
            </button>
            <button
              onClick={() => setActiveTab('tokens')}
              className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-[1px] ${
                activeTab === 'tokens'
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground'
              }`}
              data-testid="tab-tokens"
            >
              <Coins className="w-4 h-4" />
              Tokens
              {selectedERC20Count > 0 && (
                <Badge variant="default" className="text-[10px] ml-1">
                  {selectedERC20Count}
                </Badge>
              )}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder={activeTab === 'nfts' ? 'Search NFTs by name, ID, or collection...' : 'Search tokens by name or symbol...'}
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="pl-9 text-sm"
                data-testid="input-search-assets"
              />
            </div>
            <div className="flex items-center gap-1">
              {activeTab === 'nfts' ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={selectedNFTCount === totalNFTs && totalNFTs > 0 ? handleDeselectAllNFTs : handleSelectAllNFTs}
                  disabled={nftsLoading || totalNFTs === 0}
                  data-testid="button-select-all"
                >
                  {selectedNFTCount === totalNFTs && totalNFTs > 0 ? (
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
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={selectedERC20Count === totalTokens && totalTokens > 0 ? handleDeselectAllTokens : handleSelectAllTokens}
                  disabled={tokensLoading || totalTokens === 0}
                  data-testid="button-select-all-tokens"
                >
                  {selectedERC20Count === totalTokens && totalTokens > 0 ? (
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
              )}
              <Button
                variant="outline"
                size="icon"
                onClick={() => refetch()}
                disabled={isFetching}
                data-testid="button-refresh"
              >
                <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />
              </Button>
            </div>
          </div>

          {isLoading && (
            <div className="space-y-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-16 w-full rounded-md" />
              ))}
            </div>
          )}

          {isError && (
            <EmptyState
              type="loading-error"
              message={errorObj instanceof Error ? errorObj.message : `Failed to load ${activeTab}`}
              onRetry={() => refetch()}
            />
          )}

          {activeTab === 'nfts' && (
            <>
              {!nftsLoading && !nftsError && nfts && nfts.length === 0 && (
                <EmptyState type="no-nfts" />
              )}

              {!nftsLoading && !nftsError && filteredCollections.length > 0 && (
                <div>
                  {filteredCollections.map(col => (
                    <CollectionGroup
                      key={col.contractAddress}
                      collection={col}
                      selectedTokens={selectedTokens}
                      onToggleToken={handleToggleNFT}
                      onSelectAll={handleSelectAllInCollection}
                      onDeselectAll={handleDeselectAllInCollection}
                    />
                  ))}
                </div>
              )}

              {!nftsLoading && !nftsError && nfts && nfts.length > 0 && filteredCollections.length === 0 && searchQuery && (
                <div className="text-center py-12">
                  <p className="text-sm text-muted-foreground">
                    No NFTs match "{searchQuery}"
                  </p>
                </div>
              )}
            </>
          )}

          {activeTab === 'tokens' && (
            <>
              {!tokensLoading && !tokensError && tokens && tokens.length === 0 && (
                <EmptyState type="no-tokens" />
              )}

              {!tokensLoading && !tokensError && filteredTokens.length > 0 && (
                <div className="space-y-2">
                  {filteredTokens.map(token => (
                    <TokenCard
                      key={token.contractAddress}
                      token={token}
                      isSelected={selectedERC20s.has(token.contractAddress)}
                      onToggle={() => handleToggleERC20(token.contractAddress)}
                    />
                  ))}
                </div>
              )}

              {!tokensLoading && !tokensError && tokens && tokens.length > 0 && filteredTokens.length === 0 && searchQuery && (
                <div className="text-center py-12">
                  <p className="text-sm text-muted-foreground">
                    No tokens match "{searchQuery}"
                  </p>
                </div>
              )}
            </>
          )}
        </div>

        {hasAnySelection && (
          <div className="lg:w-80 xl:w-96 shrink-0">
            <div className="sticky top-20">
              <TransferPanel
                selectedNFTs={selectedNFTItems}
                selectedTokens={selectedTokenItems}
                ownerAddress={address || ''}
                onTransferComplete={handleTransferComplete}
                onClearSelection={handleClearSelection}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
