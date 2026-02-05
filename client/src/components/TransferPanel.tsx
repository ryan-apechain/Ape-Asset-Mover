import { useState } from 'react';
import { Send, Loader2, AlertCircle, CheckCircle2, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { isAddress } from 'viem';
import { useWriteContract, usePublicClient } from 'wagmi';
import { erc721Abi } from '@/lib/erc721Abi';
import type { NFTItem, TransferStatus } from '@/types/nft';
import { useToast } from '@/hooks/use-toast';

interface TransferPanelProps {
  selectedNFTs: NFTItem[];
  ownerAddress: string;
  onTransferComplete: () => void;
  onClearSelection: () => void;
}

export function TransferPanel({ selectedNFTs, ownerAddress, onTransferComplete, onClearSelection }: TransferPanelProps) {
  const [recipientAddress, setRecipientAddress] = useState('');
  const [transferStatuses, setTransferStatuses] = useState<TransferStatus[]>([]);
  const [isTransferring, setIsTransferring] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const { toast } = useToast();
  const { writeContractAsync } = useWriteContract();
  const publicClient = usePublicClient();

  const isValidAddress = recipientAddress && isAddress(recipientAddress);
  const isSameAddress = isValidAddress && recipientAddress.toLowerCase() === ownerAddress.toLowerCase();

  const handleTransfer = async () => {
    if (!isValidAddress || isSameAddress || selectedNFTs.length === 0) return;

    setIsTransferring(true);
    const statuses: TransferStatus[] = selectedNFTs.map(nft => ({
      contractAddress: nft.contractAddress,
      tokenId: nft.tokenId,
      status: 'pending' as const,
    }));
    setTransferStatuses(statuses);

    let successCount = 0;
    let errorCount = 0;

    for (let i = 0; i < selectedNFTs.length; i++) {
      const nft = selectedNFTs[i];
      setCurrentIndex(i);

      setTransferStatuses(prev =>
        prev.map((s, idx) =>
          idx === i ? { ...s, status: 'transferring' } : s
        )
      );

      try {
        const hash = await writeContractAsync({
          address: nft.contractAddress as `0x${string}`,
          abi: erc721Abi,
          functionName: 'safeTransferFrom',
          args: [
            ownerAddress as `0x${string}`,
            recipientAddress as `0x${string}`,
            BigInt(nft.tokenId),
          ],
        });

        if (publicClient) {
          try {
            await publicClient.waitForTransactionReceipt({
              hash,
              confirmations: 1,
              timeout: 60_000,
            });
          } catch {}
        }

        setTransferStatuses(prev =>
          prev.map((s, idx) =>
            idx === i ? { ...s, status: 'success', txHash: hash } : s
          )
        );
        successCount++;
      } catch (err: any) {
        const errorMessage = err?.shortMessage || err?.message || 'Transfer failed';
        setTransferStatuses(prev =>
          prev.map((s, idx) =>
            idx === i ? { ...s, status: 'error', error: errorMessage } : s
          )
        );
        errorCount++;
      }
    }

    setIsTransferring(false);
    toast({
      title: 'Batch Transfer Complete',
      description: `${successCount} succeeded, ${errorCount} failed out of ${selectedNFTs.length} NFTs.`,
    });

    if (successCount > 0) {
      onTransferComplete();
    }
  };

  const completedCount = transferStatuses.filter(s => s.status === 'success').length;
  const failedCount = transferStatuses.filter(s => s.status === 'error').length;
  const progressPercent = transferStatuses.length > 0
    ? ((completedCount + failedCount) / transferStatuses.length) * 100
    : 0;

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
          <h3 className="text-sm font-bold">Transfer Details</h3>
          <Badge variant="secondary" className="text-[11px]">
            {selectedNFTs.length} NFT{selectedNFTs.length !== 1 ? 's' : ''} selected
          </Badge>
        </div>

        <div className="space-y-3">
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">
              Recipient Address
            </label>
            <Input
              placeholder="0x..."
              value={recipientAddress}
              onChange={e => setRecipientAddress(e.target.value)}
              disabled={isTransferring}
              className="font-mono text-sm"
              data-testid="input-recipient-address"
            />
            {recipientAddress && !isValidAddress && (
              <p className="text-xs text-destructive mt-1.5 flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                Invalid address format
              </p>
            )}
            {isSameAddress && (
              <p className="text-xs text-destructive mt-1.5 flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                Cannot send to your own address
              </p>
            )}
          </div>

          {selectedNFTs.length > 5 && (
            <p className="text-[11px] text-muted-foreground">
              You will need to confirm {selectedNFTs.length} transactions in your wallet, one for each NFT.
            </p>
          )}

          <div className="flex items-center gap-2 flex-wrap">
            <Button
              onClick={handleTransfer}
              disabled={!isValidAddress || isSameAddress || selectedNFTs.length === 0 || isTransferring}
              className="flex-1 min-w-[140px]"
              data-testid="button-send-nfts"
            >
              {isTransferring ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Sending {currentIndex + 1}/{selectedNFTs.length}
                </>
              ) : (
                <>
                  <Send className="w-4 h-4 mr-2" />
                  Send {selectedNFTs.length} NFT{selectedNFTs.length !== 1 ? 's' : ''}
                </>
              )}
            </Button>
            <Button
              variant="outline"
              onClick={onClearSelection}
              disabled={isTransferring}
              data-testid="button-clear-selection"
            >
              Clear
            </Button>
          </div>
        </div>
      </Card>

      {transferStatuses.length > 0 && (
        <Card className="p-4">
          <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
            <h3 className="text-sm font-bold">Transfer Progress</h3>
            <div className="flex items-center gap-2">
              {completedCount > 0 && (
                <Badge variant="default" className="text-[11px]">
                  {completedCount} done
                </Badge>
              )}
              {failedCount > 0 && (
                <Badge variant="destructive" className="text-[11px]">
                  {failedCount} failed
                </Badge>
              )}
            </div>
          </div>

          {isTransferring && (
            <div className="mb-3">
              <Progress value={progressPercent} className="h-1.5" />
              <p className="text-[11px] text-muted-foreground mt-1">
                {completedCount + failedCount} of {transferStatuses.length} completed
              </p>
            </div>
          )}

          <div className="space-y-1.5 max-h-60 overflow-y-auto">
            {transferStatuses.map((status, idx) => {
              const nft = selectedNFTs[idx];
              return (
                <div
                  key={`${status.contractAddress}-${status.tokenId}`}
                  className="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-md bg-muted/50 text-sm"
                >
                  <span className="text-xs font-medium truncate min-w-0">
                    {nft?.name || `#${status.tokenId}`}
                  </span>
                  <div className="shrink-0">
                    {status.status === 'pending' && (
                      <span className="text-[11px] text-muted-foreground">Queued</span>
                    )}
                    {status.status === 'transferring' && (
                      <div className="flex items-center gap-1">
                        <Loader2 className="w-3 h-3 animate-spin text-primary" />
                        <span className="text-[11px] text-primary">Sending</span>
                      </div>
                    )}
                    {status.status === 'success' && (
                      <div className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                        {status.txHash && (
                          <a
                            href={`https://apescan.io/tx/${status.txHash}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] text-primary font-medium"
                            data-testid={`link-tx-${status.tokenId}`}
                          >
                            View
                            <ArrowRight className="w-2.5 h-2.5 inline ml-0.5" />
                          </a>
                        )}
                      </div>
                    )}
                    {status.status === 'error' && (
                      <div className="flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 text-destructive" />
                        <span className="text-[11px] text-destructive truncate max-w-[120px]" title={status.error}>
                          {status.error?.includes('User rejected') ? 'Rejected' : 'Failed'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
