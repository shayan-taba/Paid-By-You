/** Types for worker.js, for its test. */
export declare const MAX_BYTES: number;
declare const worker: {
  email(
    message: { rawSize: number; raw: ReadableStream; setReject: (reason: string) => void },
    env: { BOT_URL?: string; INBOUND_SECRET?: string },
  ): Promise<void>;
};
export default worker;
