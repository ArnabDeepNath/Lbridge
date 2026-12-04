// Public terms and conditions: https://<app url>/terms. No login required.

import type { MetaFunction } from "react-router";
import { useLoaderData } from "react-router";
import { privacyContactEmail } from "../lib/privacy-content";
import { PublicHelpFooter, publicSupport } from "../lib/public-help";
import { TERMS_UPDATED, lbridgeTerms } from "../lib/terms-content";

export const loader = () => ({ sections: lbridgeTerms(privacyContactEmail()), support: publicSupport() });

export const meta: MetaFunction = () => [{ title: "LBridge Terms and Conditions" }];

export default function PublicTerms() {
  const { sections, support } = useLoaderData<typeof loader>();
  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: "40px 20px", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif", lineHeight: 1.6, color: "#1a1a1a" }}>
      <h1 style={{ fontSize: 28, marginBottom: 4 }}>LBridge Terms and Conditions</h1>
      <p style={{ color: "#616161", marginTop: 0 }}>Last updated {TERMS_UPDATED}</p>
      {sections.map((section, i) => (
        <section key={i}>
          {section.heading && <h2 style={{ fontSize: 18, marginTop: 28 }}>{section.heading}</h2>}
          {section.bullets ? (
            <ul>{section.paragraphs.map((p, j) => <li key={j}>{p}</li>)}</ul>
          ) : (
            section.paragraphs.map((p, j) => <p key={j}>{p}</p>)
          )}
        </section>
      ))}
      <PublicHelpFooter supportEmail={support.email} supportUrl={support.url} />
    </main>
  );
}
