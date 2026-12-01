import "dotenv/config";
import { createApp } from "./app";
import { scheduleOfferExpiry } from "./lib/offers";

const PORT = process.env.PORT ? Number(process.env.PORT) : 4000;

const app = createApp();
scheduleOfferExpiry();

app.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`API de AMYTRONICS corriendo en http://localhost:${PORT}`);
});
