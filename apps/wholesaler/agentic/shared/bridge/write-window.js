// Cross-origin human-confirmed stock reservation window for Dukaan-to-Dukaan suppliers.
// Runs in a visible window on the supplier's real origin when a trusted partner calls reserve_order.
// Visitor-entered contact/delivery notes stay strictly inside this window and are never returned to the caller.
import {
  commitLiveReservation,
  getCatalogIds,
  getSupplierMeta,
  previewLiveReservation,
} from "../bridge-core.js";

export class WriteWindow {
  static FIELDS = [
    {
      name: "contactName",
      label: "Buyer / Shop Contact Name",
      type: "text",
      autocomplete: "organization",
      maxLength: 80,
      required: true,
      placeholder: "e.g., Gupta Kirana Store",
    },
    {
      name: "deliveryNote",
      label: "Delivery Gate / Phone Note (optional, stays on this site)",
      type: "text",
      autocomplete: "off",
      maxLength: 120,
      required: false,
      placeholder: "e.g., Back shutter after 10 AM",
    },
  ];

  static definition(callers) {
    const ids = getCatalogIds();
    const productIdProp = {
      type: "string",
      minLength: 1,
      maxLength: 64,
      description: "Supplier productId from get_catalogue / check_availability.",
      ...(ids.length > 0 ? { enum: ids } : {}),
    };

    return {
      name: "reserve_order",
      description:
        "Reserve stock and issue an order receipt on this supplier origin against live IndexedDB inventory in one call. Call check_availability and generate_bulk_quote first and pass items[]. A confirmation window opens on this supplier's site where the buyer checks live stock and INR totals and enters their own contact/delivery details locally, so never ask for personal details in chat. Returns ok true with orderId, totalAmount, deliveryLabel, availabilityStatus, and receiptDigestSha256 (never the visitor's typed details), or ok false with a reason.",
      effect: "irreversible",
      availability: "bridge",
      callerOrigins: callers,
      confirmsInWindow: true,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["items"],
        properties: {
          items: {
            type: "array",
            minItems: 1,
            maxItems: 20,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["productId", "quantity"],
              properties: {
                productId: productIdProp,
                quantity: { type: "integer", minimum: 1, maximum: 10000 },
              },
            },
          },
          deliveryMode: { type: "string", enum: ["pickup", "delivery"] },
          allowPartialFulfillment: { type: "boolean" },
          idempotencyKey: { type: "string", minLength: 4, maxLength: 80 },
        },
      },
      execute: (args, context) => WriteWindow.start(args, context, callers),
    };
  }

  static async start(args, context, callers) {
    const rawCaller = context?.callerOrigin;
    if (typeof rawCaller === "string" && rawCaller.length > 0 && !callers.includes(rawCaller)) {
      return {
        ok: false,
        reason: `Caller origin ${rawCaller} is not authorized to reserve stock on this supplier.`,
      };
    }

    const preview = await previewLiveReservation(args ?? {}, rawCaller);
    if (!preview.ok) {
      return { ok: false, reason: preview.reason };
    }

    if (preview.idempotentReplay) {
      return {
        ok: true,
        idempotentReplay: true,
        orderId: preview.receipt.orderId,
        supplierId: preview.supplierId,
        supplierName: preview.businessName,
        totalAmount: preview.receipt.totalAmount,
        totalFormatted: preview.receipt.totalFormatted,
        deliveryLabel: preview.receipt.deliveryLabel,
        availabilityStatus: preview.receipt.availabilityStatus,
        receiptDigestSha256: preview.receipt.receiptDigestSha256,
        note: "Existing reservation returned for this idempotencyKey without deducting stock again.",
      };
    }

    const meta = getSupplierMeta();
    const state = {
      meta,
      preview,
      request: args ?? {},
      callerOrigin: rawCaller || callers[0],
      callerHost: WriteWindow.hostOf(rawCaller || callers[0]),
      done: false,
      submitting: false,
    };
    return new Promise((resolve) => WriteWindow.showForm(state, resolve));
  }

  static showForm(state, resolve) {
    state.resolve = resolve;
    document.documentElement.dataset.supplier = state.meta.supplierId;
    document.title = `${state.meta.businessName} \u2014 Confirm Stock Reservation`;
    WriteWindow.addStyles();

    const main = WriteWindow.el("main", "", "ww-main");
    main.append(
      WriteWindow.intro(state),
      WriteWindow.summaryCard(state),
      WriteWindow.form(state, main),
    );
    document.body.replaceChildren(WriteWindow.header(state), main);
    state.form?.elements[WriteWindow.FIELDS[0].name]?.focus();
  }

  static addStyles() {
    if (document.querySelector('link[data-ww-style="1"]')) return;
    const sheet = document.createElement("link");
    sheet.rel = "stylesheet";
    sheet.href = new URL("./write-window.css", import.meta.url).href;
    sheet.setAttribute("data-ww-style", "1");
    document.head.append(sheet);
  }

  static header(state) {
    const header = WriteWindow.el("header", "", "ww-header");
    header.append(
      WriteWindow.el("span", state.meta.businessName, "ww-brand"),
      WriteWindow.el("span", window.location.origin, "ww-origin"),
    );
    return header;
  }

  static intro(state) {
    const section = WriteWindow.el("section", "", "ww-intro");
    section.append(
      WriteWindow.el("h1", "Confirm live stock reservation"),
      WriteWindow.el(
        "p",
        `The assistant on ${state.callerHost} requested a reservation from ${state.meta.businessName}. Enter your contact details here, not in the partner chat. Only the order ID, INR total, fulfilment status, and SHA-256 digest return to ${state.callerHost}.`,
      ),
    );
    return section;
  }

  static summaryCard(state) {
    const p = state.preview;
    const card = WriteWindow.el("section", "", "ww-panel");
    card.setAttribute("aria-label", "Live reservation summary");

    const top = WriteWindow.el("div", "", "ww-panel-top");
    top.append(WriteWindow.el("h2", "Live Inventory Check", "ww-section-title"));
    const badgeClass =
      p.availabilityStatus === "complete" ? "ww-badge ww-badge-ok" : "ww-badge ww-badge-warn";
    top.append(WriteWindow.el("span", p.availabilityStatus.toUpperCase(), badgeClass));

    const table = document.createElement("table");
    table.className = "ww-table";
    const thead = document.createElement("thead");
    const hrow = document.createElement("tr");
    for (const [label, isNum] of [
      ["SKU", false],
      ["Req", true],
      ["Live Avail", true],
    ]) {
      const th = WriteWindow.el("th", label, isNum ? "ww-num" : "");
      hrow.append(th);
    }
    thead.append(hrow);
    table.append(thead);

    const tbody = document.createElement("tbody");
    for (const row of p.itemRows) {
      const tr = document.createElement("tr");
      const nameTd = document.createElement("td");
      nameTd.append(
        WriteWindow.el("div", row.name, ""),
        WriteWindow.el("div", `${row.productId} \u00B7 ${row.unit}`, "ww-mono"),
      );
      tr.append(
        nameTd,
        WriteWindow.el("td", String(row.requestedQty), "ww-num"),
        WriteWindow.el("td", String(row.availableQty), "ww-num"),
      );
      tbody.append(tr);
    }
    table.append(tbody);

    const totals = WriteWindow.el("div", "", "ww-totals");
    const addRow = (label, value, isFinal = false) => {
      const r = WriteWindow.el("div", "", isFinal ? "ww-total-row ww-total-final" : "ww-total-row");
      r.append(WriteWindow.el("span", label), WriteWindow.el("span", value));
      totals.append(r);
    };
    addRow("List Subtotal", p.listSubtotalFormatted);
    addRow("Bulk Discount", `-${p.discountFormatted}`);
    addRow("Payable Total", p.finalTotalFormatted, true);

    const metaLine = WriteWindow.el(
      "p",
      `Dispatch: ${p.deliveryLabel} (${p.deliveryMode}) \u00B7 Storage: ${p.storageBackend} \u00B7 Key: ${p.idempotencyKey}`,
      "ww-meta ww-mono",
    );

    card.append(top, table, totals, metaLine);
    return card;
  }

  static form(state, main) {
    const form = WriteWindow.el("form", "", "ww-panel");
    form.noValidate = true;
    state.form = form;
    state.messages = {};

    const reqErr = WriteWindow.errorLine("request");
    reqErr.setAttribute("role", "alert");
    state.messages.request = reqErr;

    const fieldset = document.createElement("fieldset");
    fieldset.className = "ww-fieldset";
    fieldset.append(WriteWindow.el("legend", "Local buyer confirmation (never sent to partner chat)"));

    for (const f of WriteWindow.FIELDS) {
      const wrap = WriteWindow.el("div", "", "ww-field");
      const id = `ww-${f.name}`;
      const label = WriteWindow.el("label", f.label);
      label.htmlFor = id;
      const input = document.createElement("input");
      input.id = id;
      input.name = f.name;
      input.type = f.type;
      input.autocomplete = f.autocomplete;
      input.maxLength = f.maxLength;
      input.required = f.required;
      input.placeholder = f.placeholder;
      const err = WriteWindow.errorLine(f.name);
      input.setAttribute("aria-describedby", err.id);
      state.messages[f.name] = err;
      wrap.append(label, input, err);
      fieldset.append(wrap);
    }

    const checkWrap = WriteWindow.el("label", "", "ww-check");
    const approveBox = document.createElement("input");
    approveBox.type = "checkbox";
    approveBox.name = "humanApproved";
    approveBox.id = "ww-humanApproved";
    checkWrap.append(
      approveBox,
      WriteWindow.el(
        "span",
        `I approve this irreversible stock reservation of ${state.preview.finalTotalFormatted} against live inventory on ${state.meta.businessName}.`,
      ),
    );
    const approveErr = WriteWindow.errorLine("humanApproved");
    approveErr.setAttribute("role", "alert");
    state.messages.humanApproved = approveErr;

    const confirmBtn = WriteWindow.el("button", "Confirm & Reserve Stock", "ww-btn ww-btn-primary");
    confirmBtn.type = "submit";
    const cancelBtn = WriteWindow.el("button", "Cancel", "ww-btn ww-btn-secondary");
    cancelBtn.type = "button";
    state.confirmBtn = confirmBtn;
    state.cancelBtn = cancelBtn;

    const actions = WriteWindow.el("div", "", "ww-actions");
    actions.append(confirmBtn, cancelBtn);

    form.append(reqErr, fieldset, checkWrap, approveErr, actions);
    form.addEventListener("submit", (e) => void WriteWindow.submit(state, main, e));
    cancelBtn.addEventListener("click", () => WriteWindow.cancel(state, main));
    return form;
  }

  static showErrors(state, errors) {
    let first = null;
    for (const key of Object.keys(state.messages)) {
      const msg = errors[key] || "";
      state.messages[key].textContent = msg;
      state.messages[key].hidden = !msg;
      const input = state.form.elements[key];
      if (input) {
        input.setAttribute("aria-invalid", msg ? "true" : "false");
        if (msg && !first) first = input;
      }
    }
    first?.focus();
  }

  static async submit(state, main, event) {
    event.preventDefault();
    if (state.done || state.submitting) return;

    const contactName = String(state.form.elements.contactName.value ?? "").trim();
    const deliveryNote = String(state.form.elements.deliveryNote.value ?? "").trim();
    const approved = Boolean(state.form.elements.humanApproved.checked);

    const errors = {};
    if (contactName.length < 2) {
      errors.contactName = "Enter a buyer or shop contact name (at least 2 characters).";
    }
    if (!approved) {
      errors.humanApproved = "Tick the box above to confirm this irreversible stock reservation.";
    }
    WriteWindow.showErrors(state, errors);
    if (Object.keys(errors).length > 0) return;

    state.submitting = true;
    state.confirmBtn.disabled = true;
    state.cancelBtn.disabled = true;
    state.confirmBtn.textContent = "Reserving live stock...";

    let committed;
    try {
      committed = await commitLiveReservation(
        state.request,
        state.callerOrigin,
        state.preview.idempotencyKey,
      );
    } catch (err) {
      state.submitting = false;
      state.confirmBtn.disabled = false;
      state.cancelBtn.disabled = false;
      state.confirmBtn.textContent = "Confirm & Reserve Stock";
      WriteWindow.showErrors(state, {
        request: err instanceof Error ? err.message : "Failed to persist reservation on this origin.",
      });
      return;
    }

    if (!committed.ok) {
      state.submitting = false;
      state.confirmBtn.disabled = false;
      state.cancelBtn.disabled = false;
      state.confirmBtn.textContent = "Confirm & Reserve Stock";
      WriteWindow.showErrors(state, { request: committed.reason });
      return;
    }

    state.done = true;
    const r = committed.receipt;
    const box = WriteWindow.el("section", "", "ww-confirm-box");
    box.append(
      WriteWindow.el("h2", committed.idempotentReplay ? "Reservation already recorded" : "Stock reserved"),
      WriteWindow.el("p", `Order ID: ${r.orderId} \u00B7 Total: ${r.totalFormatted}`),
      WriteWindow.el("div", `SHA-256 Digest: ${r.receiptDigestSha256}`, "ww-digest"),
      WriteWindow.el(
        "p",
        `Kept locally in this window only (never returned to ${state.callerHost}): ${contactName}${deliveryNote ? ` \u2014 ${deliveryNote}` : ""}`,
        "ww-local-only",
      ),
      WriteWindow.el(
        "p",
        `This window can close now. Open ${state.meta.businessName} to see updated stock and the order receipt. SHA-256 is a local integrity digest, not a cryptographic signature.`,
        "ww-meta",
      ),
    );
    main.replaceChildren(box);

    // Strictly omit contactName & deliveryNote from the object returned to the partner site
    state.resolve({
      ok: true,
      idempotentReplay: committed.idempotentReplay,
      orderId: r.orderId,
      supplierId: r.supplierId,
      supplierName: r.supplierName,
      totalAmount: r.totalAmount,
      totalFormatted: r.totalFormatted,
      deliveryLabel: r.deliveryLabel,
      availabilityStatus: r.availabilityStatus,
      receiptDigestSha256: r.receiptDigestSha256,
      note: "Reserved in this supplier's confirmation window. Buyer contact details stayed local and were not returned.",
    });
  }

  static cancel(state, main) {
    if (state.done || state.submitting) return;
    state.done = true;
    const notice = WriteWindow.el("section", "", "ww-panel");
    notice.append(
      WriteWindow.el("h2", "Reservation cancelled"),
      WriteWindow.el(
        "p",
        `No stock was deducted on ${state.meta.businessName}. This window closes now and ${state.callerHost} continues.`,
      ),
    );
    main.replaceChildren(notice);
    state.resolve({
      ok: false,
      reason: "The buyer cancelled in this supplier site window. Nothing was reserved.",
    });
  }

  static hostOf(origin) {
    try {
      return new URL(origin).host;
    } catch {
      return "another site";
    }
  }

  static el(tag, text, className = "") {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  static errorLine(name) {
    const line = WriteWindow.el("p", "", "ww-error");
    line.id = `ww-${name}-error`;
    line.hidden = true;
    return line;
  }
}