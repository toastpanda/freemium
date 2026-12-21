declare module 'stockfish' {
  interface StockfishInstance {
    processCommand: (cmd: string) => void;
    terminate: () => void;
  }
  export default function createStockfish(
    flavor: string,
    onMessage: (line: string) => void,
  ): StockfishInstance;
}
