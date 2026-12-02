import { seedDemoTemplates } from "../server/services/demo/storage";
import { defaultDemoMonth } from "../server/services/demo/month";

if (process.env.NODE_ENV && process.env.NODE_ENV !== "development") {
  throw new Error("Seed the fictional scenarios from a development environment.");
}
Object.assign(process.env, { NODE_ENV: "development", NICEJOBS_DEMO: "1" });
const month = defaultDemoMonth();
console.log(`Seeded ${seedDemoTemplates(month)} fictional scenarios for ${month} in server/.local/nicejobs-demo/rahul-v1.db`);
