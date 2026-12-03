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
        <h1 className={styles.heading}>LBridge</h1>
        <p className={styles.text}>
          Publish products to LBridge Directory and receive L-Beauty marketplace orders in your Shopify store.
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
            <strong>LBridge Directory</strong>. List the products you choose; buyers check out on your own Shopify checkout.
          </li>
          <li>
            <strong>L-Beauty orders</strong>. Paid L-Beauty marketplace orders for your products arrive in your Shopify Orders list, ready to fulfil.
          </li>
          <li>
            <strong>Tracking sync</strong>. Tracking, cancellations and refunds are shared with L-Beauty automatically.
          </li>
        </ul>
      </div>
    </div>
  );
}