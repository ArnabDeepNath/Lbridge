import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticateAdminOrLocal } from "../lib/guard.server";
import { privacyContactEmail } from "../lib/privacy-content";
import { lbridgeTerms } from "../lib/terms-content";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticateAdminOrLocal(request);
  return {
    sections: lbridgeTerms(privacyContactEmail()),
    publicUrl: process.env.LBRIDGE_TERMS_URL || `${new URL(request.url).origin}/terms`,
  };
};

export default function Terms() {
  const { sections, publicUrl } = useLoaderData<typeof loader>();
  return (
    <s-page heading="Terms and conditions">
      <s-section>
        <s-paragraph>
          <s-link href={publicUrl} target="_blank">Open the terms in a new window</s-link>
        </s-paragraph>
      </s-section>
      {sections.map((section, i) => (
        <s-section key={i} heading={section.heading}>
          <s-stack gap="small-200">
            {section.paragraphs.map((p, j) => (
              <s-paragraph key={j}>{section.bullets ? `• ${p}` : p}</s-paragraph>
            ))}
          </s-stack>
        </s-section>
      ))}
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
