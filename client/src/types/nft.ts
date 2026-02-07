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

export interface TokenItem {
  contractAddress: string;
  name: string;
  symbol: string;
  decimals: number;
  balance: string;
  formattedBalance: string;
  logoUrl: string;
  isNative?: boolean;
}

export interface Recipient {
  id: string;
  address: string;
}

export interface TokenAllocation {
  tokenAddress: string;
  amount: string;
}

export interface NFTAllocation {
  nftKey: string;
  recipientId: string;
}
