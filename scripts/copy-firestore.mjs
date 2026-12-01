// Copies the store's data from one place in Firestore to another, e.g. from the project's default database
// into Betak's own database, or into a business path inside CommerceOS. Documents already at the target are
// left alone, so running it twice is safe. Nothing is deleted at the source.
//
//   GOOGLE_CLOUD_PROJECT=<project> GOOGLE_ACCESS_TOKEN=$(gcloud auth print-access-token) \
//     node scripts/copy-firestore.mjs --from "(default)" --to betak
//   ... --from "(default)" --to "(default)" --to-prefix businesses/betak
//
// Add --dry-run to only count what would be copied.
import { firestore } from "../server/orders.mjs";

// Every collection the site writes.
const COLLECTIONS = ["orders", "counters", "checkouts", "messages", "products", "photos"];
const PAGE_SIZE = 300;
const BATCH = 20;

const args = process.argv.slice(2);
const option = (name, fallback = "") => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] ?? fallback : fallback;
};
const dryRun = args.includes("--dry-run");
const source = { database: option("from", "(default)"), prefix: option("from-prefix") };
const target = { database: option("to"), prefix: option("to-prefix") };

const project = process.env.GOOGLE_CLOUD_PROJECT;
const token = process.env.GOOGLE_ACCESS_TOKEN;
if (!project || !token || !target.database) {
  console.error("Set GOOGLE_CLOUD_PROJECT and GOOGLE_ACCESS_TOKEN, and give --to <database>.");
  process.exit(1);
}
if (source.database === target.database && source.prefix === target.prefix) {
  console.error("The source and the target are the same place.");
  process.exit(1);
}

const cloud = { getProject: async () => project, getToken: async () => token };
const from = firestore(cloud, source);
const to = firestore(cloud, target);
const where = ({ database, prefix }) => `${database}${prefix ? `/${prefix}` : ""}`;

// Every document of one collection at the source, page by page.
async function* documentsOf(collection) {
  let pageToken = "";
  do {
    const page = await from.call(`/${collection}?pageSize=${PAGE_SIZE}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`);
    yield* page?.documents ?? [];
    pageToken = page?.nextPageToken ?? "";
  } while (pageToken);
}

// Writes one document at the target unless one with the same id is already there.
async function copy(collection, document) {
  const id = document.name.split("/").pop();
  try {
    await to.call(`/${collection}/${encodeURIComponent(id)}?currentDocument.exists=false`, { method: "PATCH", body: { fields: document.fields ?? {} } });
    return "copied";
  } catch (error) {
    if (error.status === 400 || error.status === 409) return "existing";
    throw error;
  }
}

console.log(`${dryRun ? "Counting" : "Copying"} from ${where(source)} to ${where(target)} in project ${project}`);
for (const collection of COLLECTIONS) {
  const tally = { copied: 0, existing: 0 };
  let batch = [];
  const flush = async () => {
    for (const result of await Promise.all(batch.map((document) => copy(collection, document)))) tally[result]++;
    batch = [];
  };
  for await (const document of documentsOf(collection)) {
    if (dryRun) {
      tally.copied++;
      continue;
    }
    batch.push(document);
    if (batch.length >= BATCH) await flush();
  }
  await flush();
  console.log(`  ${collection}: ${tally.copied} ${dryRun ? "to copy" : "copied"}${tally.existing ? `, ${tally.existing} already there` : ""}`);
}
console.log(dryRun ? "Nothing was written." : "Done. The source was not changed.");
