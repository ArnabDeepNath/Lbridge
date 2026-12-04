import type { ReactNode } from "react";

interface PublicHelpFooterProps {
  supportEmail: string;
  supportUrl: string;
  children?: ReactNode;
}

/** Support and policy links available without signing in. */
export function PublicHelpFooter({ supportEmail, supportUrl, children }: PublicHelpFooterProps) {
  return (
    <footer style={{ marginTop: 40, paddingTop: 20, borderTop: "1px solid #dce2e5", color: "#5d6872", fontSize: 14 }}>
      {children}
      <p>
        Need help?{" "}
        {supportEmail ? (
          <a href={`mailto:${supportEmail}`} style={{ color: "inherit" }}>Contact {supportEmail}</a>
        ) : supportUrl ? (
          <a href={supportUrl} target="_blank" rel="noreferrer" style={{ color: "inherit" }}>Contact LBridge support</a>
        ) : (
          "Use the support contact on the LBridge app listing."
        )}
      </p>
      <p>
        <a href="/terms" style={{ color: "inherit" }}>Terms</a>
        {" · "}
        <a href="/privacy" style={{ color: "inherit" }}>Privacy</a>
        {supportUrl && (
          <>
            {" · "}
            <a href={supportUrl} target="_blank" rel="noreferrer" style={{ color: "inherit" }}>Setup and support</a>
          </>
        )}
      </p>
    </footer>
  );
}

export const publicSupport = () => ({
  email: process.env.LBRIDGE_SUPPORT_EMAIL || "",
  url: process.env.LBRIDGE_SUPPORT_URL || "",
});
