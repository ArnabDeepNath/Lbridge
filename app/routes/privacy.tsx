// Public privacy policy for the App Store listing: https://<app url>/privacy
// No login required.

import type { MetaFunction } from "react-router";
import { useLoaderData } from "react-router";
import { POLICY_UPDATED, privacyContactEmail, privacyPolicy } from "../lib/privacy-content";
import { PublicHelpFooter, publicSupport } from "../lib/public-help";

export const loader = () => ({ sections: privacyPolicy(privacyContactEmail()), support: publicSupport() });

export const meta: MetaFunction = () => [{ title: "LBridge Privacy Policy" }];

export default function PublicPrivacyPolicy() {
  const { sections, support } = useLoaderData<typeof loader>();
  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: "40px 20px", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif", lineHeight: 1.6, color: "#1a1a1a" }}>
      <h1 style={{ fontSize: 28, marginBottom: 4 }}>LBridge Privacy Policy</h1>
      <p style={{ color: "#616161", marginTop: 0 }}>Last updated {POLICY_UPDATED}</p>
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
