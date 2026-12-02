import type { LoaderFunctionArgs } from "react-router";
import { redirect, Form, useLoaderData } from "react-router";

import { login } from "../../shopify.server";

import styles from "./styles.module.css";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);

  if (url.searchParams.get("shop")) {
    throw redirect(`/app?${url.searchParams.toString()}`);
  }

  if (!url.searchParams.get("login")) {
    throw redirect("/app");
  }

  return { showForm: Boolean(login) };
};

export default function App() {
  const { showForm } = useLoaderData<typeof loader>();

  return (
    <div className={styles.index}>
      <div className={styles.content}>
        <h1 className={styles.heading}>L-Beauty Order Bridge</h1>
        <p className={styles.text}>
          Multi-brand order splitting, fulfillment sync-back, and brand reconciliation for L-Beauty.
        </p>
        <p className={styles.text}>
          LBridge is free to install and use: no app fees or subscriptions. Brands selling on the L-Beauty marketplace pay L-Beauty its commission on those sales under their supplier agreement; directory sales through a brand’s own checkout carry no commission.
        </p>
        {showForm && (
          <Form className={styles.form} method="post" action="/auth/login">
            <label className={styles.label}>
              <span>Shop domain</span>
              <input className={styles.input} type="text" name="shop" />
              <span>e.g: nh0md3-b7.myshopify.com</span>
            </label>
            <button className={styles.button} type="submit">
              Connect store
            </button>
          </Form>
        )}
        <ul className={styles.list}>
          <li>
            <strong>Order Splitting</strong>. Automatically splits paid L-Beauty orders by brand and transfers each part to the corresponding brand Shopify store.
          </li>
          <li>
            <strong>Fulfillment & Tracking Sync</strong>. Syncs shipment tracking and cancellations from brand stores back to L-Beauty.
          </li>
          <li>
            <strong>Brand Reconciliation</strong>. For L-Beauty’s own finance team: sales, refunds and the amount L-Beauty owes each brand under its existing supplier agreement, with CSV export.
          </li>
        </ul>
      </div>
    </div>
  );
}