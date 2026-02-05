export interface NFTItem {
  contractAddress: string;
  tokenId: string;
  name: string;
  collectionName: string;
  imageUrl: string;
  tokenType: string;
}

export interface NFTCollection {
  contractAddress: string;
  name: string;
  symbol: string;
  items: NFTItem[];
}

export interface TransferStatus {
  contractAddress: string;
  tokenId: string;
  status: 'pending' | 'transferring' | 'success' | 'error';
  txHash?: string;
  error?: string;
}
