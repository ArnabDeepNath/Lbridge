// Required Sales Channel App Home compositions (Polaris web components).

import { Form, useNavigation } from "react-router";
import { when } from "./ui";

export interface SalesChannelView {
  connection: {
    status: "CONNECTING" | "CONNECTED" | "ERROR" | "DISCONNECTED";
    accountId: string;
    accountName: string;
    directoryUrl: string;
    lastError: string | null;
    connectedAt: string | Date | null;
  } | null;
  publishedCount: number;
  issueCount: number;
  defaultDirectoryUrl: string;
  /** Shopify bulk editor filtered to this channel's publication (5.7.4). */
  bulkEditorUrl: string;
  /** Terms for using LBridge; opens in a new window (5.7.7). */
  termsUrl: string;
  supportEmail: string;
  supportUrl: string;
}

export function SalesChannelSections({ data, actionError }: { data: SalesChannelView; actionError?: string }) {
  return (
    <>
      {actionError && <s-banner tone="critical" heading="LBridge action failed">{actionError}</s-banner>}
      <StatusBanner connection={data.connection} />
      <AccountConnection data={data} />
      <ProductPublishingSummary data={data} />
      <s-divider />
    </>
  );
}

export function StatusBanner({ connection }: { connection: SalesChannelView["connection"] }) {
  if (connection?.status === "CONNECTED") {
    return (
      <s-banner tone="success" heading="LBridge Directory is active">
        Your store is connected to LBridge Directory and approved for publishing.
      </s-banner>
    );
  }
  if (connection?.status === "ERROR") {
    return (
      <s-banner tone="critical" heading="LBridge needs attention">
        {connection.lastError || "The connection could not be completed. Reconnect to retry."}
      </s-banner>
    );
  }
  if (connection?.status === "CONNECTING") {
    return <s-banner tone="info" heading="Connection in progress">Shopify is preparing your channel and contextual product feeds.</s-banner>;
  }
  return null;
}

/** Polaris Account connection composition: the first onboarding step. */
export function AccountConnection({ data }: { data: SalesChannelView }) {
  const navigation = useNavigation();
  const busy = navigation.state !== "idle";
  const connection = data.connection;
  const connected = connection?.status === "CONNECTED" || connection?.status === "CONNECTING";

  return (
    <s-section heading="1. Connect your LBridge Directory account">
      <s-grid gridTemplateColumns="1fr auto" gap="base" alignItems="center">
        <s-grid-item>
          <s-stack gap="small-200">
            <s-heading>LBridge Directory</s-heading>
            <s-text color="subdued">
              {connected ? `Connected as ${connection!.accountName}` : "Not connected yet"}
            </s-text>
          </s-stack>
        </s-grid-item>
        <s-grid-item>
          {connected && (
            <Form method="post">
              <input type="hidden" name="intent" value="disconnect" />
              <s-button type="submit" variant="secondary" tone="critical" loading={busy}>Disconnect</s-button>
            </Form>
          )}
        </s-grid-item>
      </s-grid>

      {connection?.connectedAt && connected && (
        <s-text color="subdued">Connected {when(connection.connectedAt)}. Product feeds and Shopify Checkout attribution are enabled.</s-text>
      )}

      {!connected && (
        <s-box padding="base" background="subdued" borderRadius="base">
          <Form method="post">
            <input type="hidden" name="intent" value="connect" />
            <s-stack gap="base">
              <s-paragraph>
                Your LBridge Directory account is created from this Shopify store. There is no separate sign-up,
                password or API key. Click Connect to list the products you publish to LBridge on your directory page.
              </s-paragraph>
              <s-paragraph>
                Eligibility: LBridge Directory lists stores selling to the United States (USD) and India (INR). Each
                listed product needs an image of at least 800 × 800 pixels and a SKU on every variant. Listing on the
                directory is free; buyers pay through your own Shopify checkout.
              </s-paragraph>
              {data.termsUrl && (
                <s-paragraph>
                  By connecting, you agree to the <s-link href={data.termsUrl} target="_blank">LBridge terms and conditions</s-link>.
                </s-paragraph>
              )}
              <s-button-group>
                <s-button type="submit" variant="primary" loading={busy}>Connect</s-button>
              </s-button-group>
            </s-stack>
          </Form>
        </s-box>
      )}
    </s-section>
  );
}

export function ProductPublishingSummary({ data }: { data: SalesChannelView }) {
  const connected = data.connection?.status === "CONNECTED";
  return (
    <s-section heading="2. Product publishing">
      <s-box padding="base" border="base" borderRadius="base">
        <s-stack gap="base">
          <s-grid gridTemplateColumns="1fr 1fr" gap="base">
            <s-box padding="base" background="subdued" borderRadius="base">
              <s-text color="subdued">Products published to LBridge</s-text>
              <s-heading>{data.publishedCount.toLocaleString("en-IN")}</s-heading>
            </s-box>
            <s-box padding="base" background="subdued" borderRadius="base">
              <s-text color="subdued">Products requiring action</s-text>
              <s-heading>{data.issueCount.toLocaleString("en-IN")}</s-heading>
            </s-box>
          </s-grid>
          {data.issueCount > 0 && (
            <s-banner tone="warning" heading={`${data.issueCount} product(s) can't be listed yet`}>
              Open the product in Shopify to see what to fix under LBridge Directory. Usually it needs a larger image
              (at least 800 × 800 pixels) or a SKU on every variant.
            </s-banner>
          )}
          {data.issueCount === 0 && data.publishedCount > 0 && (
            <s-banner tone="success" heading="All published products are approved for LBridge Directory" />
          )}
          <s-paragraph>
            Publish products in Shopify Admin. Contextual feeds sync only the products and regional prices assigned to LBridge.
          </s-paragraph>
          <s-button-group>
            <s-button href={data.bulkEditorUrl} variant="primary">Manage product publishing</s-button>
            {connected && (
              <s-button href={data.connection!.directoryUrl} target="_blank">View on LBridge Directory</s-button>
            )}
          </s-button-group>
        </s-stack>
      </s-box>
    </s-section>
  );
}

/** Polaris Footer help composition, kept after the channel content on every state. */
export function FooterHelp({ supportEmail, supportUrl }: { supportEmail: string; supportUrl: string }) {
  return (
    <s-box padding="base" background="subdued" borderRadius="base">
      <s-stack direction="inline" gap="small-200" alignItems="center">
        <s-text>The LBridge app is free: no app fees or subscriptions. Need help?</s-text>
        {supportEmail && <s-link href={`mailto:${supportEmail}`}>Contact {supportEmail}</s-link>}
        {supportUrl && <s-link href={supportUrl} target="_blank">Read setup documentation</s-link>}
      </s-stack>
    </s-box>
  );
}
