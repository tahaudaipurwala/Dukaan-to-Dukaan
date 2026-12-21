import { useEffect, useRef, useState } from "react";
import {
  SUPPLIER_DIRECTORY,
  approvePurchaseOrder,
  buildRestockPlan,
  checkPurchaseOrderApproval,
  compareSupplierQuotes,
  createInitialRetailerState,
  getStoreStateView,
  lookupPurchaseOrderStatus,
  recordSupplierQuote,
  updateInventoryStock,
  type RankingMode,
  type RetailerState,
} from "./retailerService";
import { registerRetailerPageAdapter } from "./agent/retailer-page-adapter";

export function App() {
  const [state, setState] = useState<RetailerState>(() => createInitialRetailerState());
  const [rankMode, setRankMode] = useState<RankingMode>("balanced");
  const [lastMessage, setLastMessage] = useState<string>("");
  const stateRef = useRef<RetailerState>(state);
  stateRef.current = state;

  useEffect(() => {
    return registerRetailerPageAdapter({
      skuIds: () => stateRef.current.inventory.map((s) => s.productId),
      getStoreState: () => getStoreStateView(stateRef.current),
      updateInventoryStock: (args) => {
        const res = updateInventoryStock(stateRef.current, args.items);
        if (!res.ok) return res;
        stateRef.current = res.nextState;
        setState(res.nextState);
        setLastMessage(`Updated ${res.updated.length} SKU stock count(s).`);
        return { ok: true, stateVersion: res.stateVersion, updated: res.updated };
      },
      computeRestockPlan: (args) => buildRestockPlan(stateRef.current, args?.productIds),
      recordSupplierQuote: (args) => {
        const res = recordSupplierQuote(stateRef.current, args);
        if (!res.ok) return res;
        stateRef.current = res.nextState;
        setState(res.nextState);
        setLastMessage(`Recorded ${res.quote.supplierName} quote ${res.quote.quoteId} (${res.quote.totalFormatted}).`);
        return { ok: true, stateVersion: res.stateVersion, quote: res.quote };
      },
      compareSupplierQuotes: (args) => compareSupplierQuotes(stateRef.current, args.mode, args.quoteIds),
      checkPurchaseOrderApproval: (args) => {
        const res = checkPurchaseOrderApproval(stateRef.current, args);
        if (!res.ok) return res;
        if (res.replayed) {
          return {
            ok: true,
            summary: {
              replayed: true,
              orderApprovalId: res.receipt.orderApprovalId,
              supplierName: res.receipt.supplierName,
              total: res.receipt.totalFormatted,
            },
          };
        }
        return {
          ok: true,
          summary: {
            quoteId: res.quote.quoteId,
            supplierName: res.quote.supplierName,
            total: res.quote.totalFormatted,
            deliveryMode: res.quote.deliveryMode,
            etaHours: res.quote.etaHours,
            supplierPageUrl: res.supplierPageUrl,
            note: "Records approval locally; final stock reservation completes on the supplier's page.",
          },
        };
      },
      approvePurchaseOrder: async (args) => {
        const res = await approvePurchaseOrder(stateRef.current, args);
        if (!res.ok) return res;
        if (!res.replayed) {
          stateRef.current = res.nextState;
          setState(res.nextState);
          setLastMessage(`Approved ${res.receipt.orderApprovalId} for ${res.receipt.supplierName}.`);
        }
        return {
          ok: true,
          replayed: res.replayed,
          stateVersion: res.stateVersion,
          receipt: res.receipt,
        };
      },
      getPurchaseOrderStatus: (args) => lookupPurchaseOrderStatus(stateRef.current, args),
    });
  }, []);

  const plan = buildRestockPlan(state);
  const ranking = compareSupplierQuotes(state, rankMode);
  const quotes = Object.values(state.quotesById);
  const approvals = Object.values(state.approvalsByOrderId);

  return (
    <main style={{ maxWidth: 1080, margin: "0 auto", padding: "1.5rem", fontFamily: "system-ui, sans-serif", lineHeight: 1.5 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "1rem", borderBottom: "1px solid #d1d5db", paddingBottom: "0.75rem" }}>
        <div>
          <h1 style={{ margin: 0 }}>{state.storeName}</h1>
          <p style={{ margin: "0.25rem 0 0", color: "#4b5563" }}>
            {state.location} · State v{state.stateVersion} · Demo only (no real payments)
          </p>
        </div>
        <nav style={{ display: "flex", gap: "1rem" }}>
          {SUPPLIER_DIRECTORY.map((s) => (
            <a key={s.id} href={s.pageUrl} target="_blank" rel="noreferrer">
              {s.name}
            </a>
          ))}
        </nav>
      </header>

      {lastMessage && (
        <p role="status" style={{ background: "#ecfdf5", border: "1px solid #a7f3d0", padding: "0.6rem 0.9rem", borderRadius: 6 }}>
          {lastMessage}
        </p>
      )}

      <section style={{ marginTop: "1.5rem" }}>
        <h2>Inventory &amp; Reorder Triggers</h2>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ textAlign: "left", borderBottom: "2px solid #e5e7eb" }}>
              <th style={{ padding: "0.5rem" }}>SKU</th>
              <th style={{ padding: "0.5rem" }}>Stock</th>
              <th style={{ padding: "0.5rem" }}>Threshold</th>
              <th style={{ padding: "0.5rem" }}>Suggested Reorder</th>
            </tr>
          </thead>
          <tbody>
            {state.inventory.map((sku) => {
              const line = plan.lines.find((l) => l.productId === sku.productId);
              return (
                <tr key={sku.productId} style={{ borderBottom: "1px solid #f3f4f6" }}>
                  <td style={{ padding: "0.5rem" }}>
                    <strong>{sku.name}</strong> <code style={{ color: "#6b7280" }}>({sku.productId})</code>
                  </td>
                  <td style={{ padding: "0.5rem" }}>{sku.stock} {sku.unit}</td>
                  <td style={{ padding: "0.5rem" }}>{sku.threshold}</td>
                  <td style={{ padding: "0.5rem" }}>{line ? `${line.reorderQty} ${sku.unit}` : "OK"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section style={{ marginTop: "1.5rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2>Recorded Supplier Quotes ({quotes.length})</h2>
          <label>
            Ranking mode:{" "}
            <select value={rankMode} onChange={(e) => setRankMode(e.target.value as RankingMode)}>
              <option value="balanced">Balanced (lowest complete total)</option>
              <option value="urgent">Urgent (fastest complete ETA)</option>
            </select>
          </label>
        </div>
        {ranking.ranked.length === 0 ? (
          <p style={{ color: "#6b7280" }}>No supplier quotes recorded yet. Ask the assistant to fetch quotes from Wholesaler Alpha and Beta.</p>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "2px solid #e5e7eb" }}>
                <th style={{ padding: "0.5rem" }}>Rank</th>
                <th style={{ padding: "0.5rem" }}>Supplier</th>
                <th style={{ padding: "0.5rem" }}>Quote ID</th>
                <th style={{ padding: "0.5rem" }}>Complete</th>
                <th style={{ padding: "0.5rem" }}>ETA</th>
                <th style={{ padding: "0.5rem" }}>Total</th>
              </tr>
            </thead>
            <tbody>
              {ranking.ranked.map((row) => (
                <tr key={row.quoteId} style={{ borderBottom: "1px solid #f3f4f6" }}>
                  <td style={{ padding: "0.5rem" }}>#{row.rank}</td>
                  <td style={{ padding: "0.5rem" }}>{row.supplierName}</td>
                  <td style={{ padding: "0.5rem" }}><code>{row.quoteId}</code></td>
                  <td style={{ padding: "0.5rem" }}>{row.complete ? "Yes" : "Partial"}</td>
                  <td style={{ padding: "0.5rem" }}>{row.etaHours}h</td>
                  <td style={{ padding: "0.5rem" }}><strong>{row.totalFormatted}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section style={{ marginTop: "1.5rem" }}>
        <h2>Local PO Approvals ({approvals.length})</h2>
        {approvals.length === 0 ? (
          <p style={{ color: "#6b7280" }}>No approved purchase orders in this tab yet.</p>
        ) : (
          <ul>
            {approvals.map((po) => (
              <li key={po.orderApprovalId}>
                <strong>{po.orderApprovalId}</strong> — {po.supplierName} ({po.totalFormatted}, SHA-256{" "}
                <code>{po.quoteDigestSha256.slice(0, 12)}…</code>) —{" "}
                <a href={po.supplierPageUrl} target="_blank" rel="noreferrer">Complete reservation on supplier page</a>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="assistant" style={{ marginTop: "2rem", borderTop: "1px solid #d1d5db", paddingTop: "1rem" }}>
        <h2>Procurement Assistant</h2>
        <p style={{ color: "#4b5563" }}>
          Messages and read page data are sent to the LLM provider you configure in settings. Partner supplier calls ask for consent before contact.
        </p>
        <p id="assistant-status" role="status" style={{ color: "#6b7280" }} />
        <div id="agent-app">
          <div data-ns-slot="header" />
          <div data-ns-slot="settings" />
          <div data-ns-slot="agents" />
          <div data-ns-slot="chat" />
        </div>
      </section>
    </main>
  );
}
