import { readFile, writeFile } from "node:fs/promises";
const file = "apps/wholesaler/src/agent/bridge-core-entry.ts";
let text = await readFile(file, "utf8");

let changes = 0;

// 1. Import toRetailerInput after the existing imports
if (!text.includes("toRetailerInput")) {
  const importRe = /(import type \{ SupplierProfileId, SupplierSku \} from '@dukaan\/commerce-domain';)/;
  if (importRe.test(text)) {
    text = text.replace(importRe, "$1\nimport { toRetailerInput } from './retailer-input.js';");
    changes++;
    console.log("  + added import");
  } else {
    console.error("Cannot find import anchor 'import type { SupplierProfileId, SupplierSku }'");
    process.exit(1);
  }
}

// 2. previewBulkQuote — add retailerInput after "quote: result.value,"
if (!/retailerInput/.test(text)) {
  const bulkRe = /(quote: result\.value,)(\s*\n)/;
  if (bulkRe.test(text)) {
    text = text.replace(
      bulkRe,
      "$1\n      retailerInput: toRetailerInput(result.value, args.deliveryMode ?? 'delivery'),$2"
    );
    changes++;
    console.log("  + added retailerInput to previewBulkQuote");
  } else {
    console.error("Cannot find 'quote: result.value,' anchor");
    process.exit(1);
  }
}

// 3. previewCounterOffer — add retailerInput after "counterOfferResult: coRes.value,"
{
  const coRe = /(counterOfferResult: coRes\.value,)(\s*\n)/;
  if (coRe.test(text)) {
    text = text.replace(
      coRe,
      "retailerInput: toRetailerInput(coRes.value.updatedQuote, args.deliveryMode ?? 'delivery'),\n      $1$2"
    );
    changes++;
    console.log("  + added retailerInput to previewCounterOffer");
  } else {
    console.error("Cannot find 'counterOfferResult: coRes.value,' anchor");
    process.exit(1);
  }
}

if (changes === 0) {
  console.error("No changes made — retailerInput may already be present");
  process.exit(1);
}

await writeFile(file, text, "utf8");
console.log(`Patched ${file} (${changes} change${changes > 1 ? "s" : ""})`);
