import { handleCallback } from "@vercel/queue";

export const POST = handleCallback(async (message: { sentAt: number }) => {
  console.log("spike received after seconds", Math.round((Date.now() - message.sentAt) / 1000));
});
