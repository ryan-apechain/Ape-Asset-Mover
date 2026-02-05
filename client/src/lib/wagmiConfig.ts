import { getDefaultConfig } from '@rainbow-me/rainbowkit';
import { defineChain } from 'viem';

export const apechain = defineChain({
  id: 33139,
  name: 'ApeChain',
  nativeCurrency: {
    decimals: 18,
    name: 'ApeCoin',
    symbol: 'APE',
  },
  rpcUrls: {
    default: {
      http: ['https://apechain.gateway.tenderly.co/1FKqyAUjTtVnXYxEerhrfq'],
    },
  },
  blockExplorers: {
    default: {
      name: 'ApeScan',
      url: 'https://apescan.io',
    },
  },
});

export function createWagmiConfig(projectId: string) {
  return getDefaultConfig({
    appName: 'ApeChain NFT Transfer',
    projectId,
    chains: [apechain],
  });
}
