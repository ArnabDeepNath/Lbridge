import type { HeadersFunction } from "react-router";
import { useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { FooterHelp } from "../lib/sales-channel";
import { privacyContactEmail, privacyPolicy } from "../lib/privacy-content";

export const loader = () => ({
  sections: privacyPolicy(privacyContactEmail()),
  support: { email: process.env.LBRIDGE_SUPPORT_EMAIL || "", url: process.env.LBRIDGE_SUPPORT_URL || "" },
});

export default function PrivacyPolicy() {
  const { sections, support } = useLoaderData<typeof loader>();
  return (
    <s-page heading="Privacy Policy">
      {sections.map((section, i) => (
        <s-section key={i} heading={section.heading}>
          <s-stack gap="small-200">
            {section.paragraphs.map((p, j) => (
              <s-paragraph key={j}>{section.bullets ? `• ${p}` : p}</s-paragraph>
            ))}
          </s-stack>
        </s-section>
      ))}
      <FooterHelp supportEmail={support.email} supportUrl={support.url} />
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
