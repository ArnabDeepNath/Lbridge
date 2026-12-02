import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import db, { marketplaceSessions } from "../db.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { payload, session, topic, shop, appKind } = await authenticate.webhook(request);
  console.log(`Received ${topic} webhook for ${shop}`);

  const current = payload.current as string[];
  if (session) {
    const table = appKind === "marketplace" ? marketplaceSessions() : db.session;
    await table.updateMany({
      where: { id: session.id },
      data: { scope: current.toString() },
    });
  }
  return new Response();
};
