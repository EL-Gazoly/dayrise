import { send } from "@vercel/queue";

/** Throwaway: checks that a delayed queue message is delivered on this project. */
export const dynamic = "force-dynamic";

export async function GET() {
  if (process.env.VERCEL_ENV !== "preview") return new Response(null, { status: 404 });
  const sentAt = Date.now();
  try {
    const { messageId } = await send("spike", { sentAt }, { delaySeconds: 90 });
    console.log("spike sent", sentAt, messageId);
    return Response.json({ sentAt, messageId });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
