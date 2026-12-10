import { seedDetectiveScenarios } from "../src/lib/seedData";

async function main() {
  const loserUid = process.env.SEED_LOSER_UID || "demo-loser-uid";
  const finderUid = process.env.SEED_FINDER_UID || "demo-finder-uid";

  console.log(
    `Seeding Lost & Found Detective scenarios for loser=${loserUid}, finder=${finderUid}...`
  );
  const result = await seedDetectiveScenarios({ loserUid, finderUid });
  console.log("Seed complete:", JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
