import type { HeadersFunction } from "react-router";
import { useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { privacyContactEmail, privacyPolicy } from "../lib/privacy-content";

export const loader = () => ({ sections: privacyPolicy(privacyContactEmail()) });

export default function PrivacyPolicy() {
  const { sections } = useLoaderData<typeof loader>();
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
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
